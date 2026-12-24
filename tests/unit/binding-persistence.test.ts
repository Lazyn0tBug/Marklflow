import {describe, expect, it, vi} from 'vitest';
import {
  createBindingCoordinator,
  hasUnsyncedDraft,
  hydrateRestoredBindings,
  reconcileDocumentBinding,
  type RestoredNativeBinding,
} from '../../src/application/workspace/bindingPersistence';
import {
  DocumentFileContexts,
  syncStatus,
  type ContextPersistenceEvent,
  type FileReference,
} from '../../src/application/workspace/documentFileContext';

const file = (overrides: Partial<FileReference> = {}): FileReference => ({
  reference: 'ref-1',
  handle: 'key-1',
  displayName: 'notes.md',
  sourceFormat: 'markdown',
  ...overrides,
});

const restored = (overrides: Partial<RestoredNativeBinding> = {}): RestoredNativeBinding => ({
  documentId: 'doc-1',
  key: 'key-1',
  name: 'notes.md',
  size: 42,
  reference: 'ref-1',
  sourceFormat: 'markdown',
  lastSyncedRevision: 3,
  targetPresent: true,
  ...overrides,
});

describe('DocumentFileContexts 订阅与持久化回调', () => {
  it('open / saveAs / bindTo / markWritten / markPulled 触发持久化与版本递增；restore / 临时状态不回写账本', () => {
    const contexts = new DocumentFileContexts();
    const persistEvents: ContextPersistenceEvent[] = [];
    const notifications = vi.fn();
    contexts.onPersist((event) => persistEvents.push(event));
    contexts.subscribe(notifications);

    // 恢复水合只通知视图刷新，不回写账本
    const restoredOutcome = contexts.restore('doc-r', file({reference: 'ref-r'}), 2, true);
    expect(restoredOutcome.kind).toBe('bound');
    expect(contexts.version()).toBe(1);
    expect(notifications).toHaveBeenCalledTimes(1);
    expect(persistEvents).toEqual([]);

    // 建立绑定与推进同步基线都会触发持久化事件
    contexts.open('doc-1', file(), 1);
    contexts.markWritten('doc-1', 2);
    contexts.markPulled('doc-1', 3);
    contexts.saveAs('doc-2', file({reference: 'ref-2', handle: 'key-2'}), 1, true);
    contexts.bindTo('doc-3', file({reference: 'ref-3', handle: 'key-3'}), 4, true);

    expect(persistEvents.map((event) => `${event.kind}:${event.context.documentId}`)).toEqual([
      'bound:doc-1',
      'synced:doc-1',
      'synced:doc-1',
      'bound:doc-2',
      'bound:doc-3',
    ]);

    // 失败、目标缺失与关闭释放只更新视图版本，不触发持久化写入
    const before = persistEvents.length;
    contexts.markFailed('doc-1');
    contexts.markTargetPresent('doc-1', false);
    contexts.release('doc-1');
    expect(persistEvents).toHaveLength(before);
    expect(contexts.version()).toBeGreaterThan(1);
  });
});

describe('hasUnsyncedDraft 重启后本地未同步草稿保护', () => {
  it('重启后即使会话 dirty=false，只要修订落后或超前于 lastSyncedRevision 仍判为未同步', () => {
    const contexts = new DocumentFileContexts();
    contexts.restore('doc-1', file(), 3, true);
    const context = contexts.read('doc-1')!;

    expect(hasUnsyncedDraft(context, 3, false)).toBe(false);
    expect(hasUnsyncedDraft(context, 3, true)).toBe(true);
    // IndexedDB 已落盘到 rev=5 但退出前未写回磁盘（lastSyncedRevision 仍为 3）
    expect(hasUnsyncedDraft(context, 5, false)).toBe(true);

    contexts.restore('doc-null', file({reference: 'ref-null', handle: 'key-null'}), null, true);
    expect(hasUnsyncedDraft(contexts.read('doc-null')!, 1, false)).toBe(true);
  });
});

describe('hydrateRestoredBindings 水合与幂等性', () => {
  it('批量水合原生恢复条目、保持幂等并正确反映 targetPresent=false 为 target-missing', () => {
    const contexts = new DocumentFileContexts();
    const first = hydrateRestoredBindings(contexts, [
      restored({documentId: 'doc-1', targetPresent: true, lastSyncedRevision: 3}),
      restored({
        documentId: 'doc-2',
        key: 'key-2',
        reference: 'ref-2',
        name: 'gone.md',
        targetPresent: false,
        lastSyncedRevision: 2,
      }),
    ]);
    expect(first).toEqual(['doc-1', 'doc-2']);
    expect(syncStatus(contexts.read('doc-1'), 3)).toBe('synced');
    expect(syncStatus(contexts.read('doc-2'), 2)).toBe('target-missing');

    // 重复调用幂等，不覆盖已有上下文
    expect(
      hydrateRestoredBindings(contexts, [restored({documentId: 'doc-1', key: 'key-new'})]),
    ).toEqual([]);
    expect(contexts.read('doc-1')?.file.handle).toBe('key-1');
  });
});

describe('reconcileDocumentBinding 启动/重开/聚焦统一对账', () => {
  it('干净文档检测到外部变更 ⇒ 拉入外部版', async () => {
    const contexts = new DocumentFileContexts();
    contexts.restore('doc-1', file(), 3, true);
    const reloadDocument = vi.fn(async () => ({kind: 'reloaded'}));

    const outcome = await reconcileDocumentBinding({
      documentId: 'doc-1',
      revision: 3,
      sessionDirty: false,
      draftModeReference: undefined,
      contexts,
      detect: async () => 'changed',
      reloadDocument,
    });

    expect(outcome).toBe('reloaded');
    expect(reloadDocument).toHaveBeenCalledExactlyOnceWith('doc-1');
  });

  it('重启后 IndexedDB 有未写回改动（dirty=false 但 revision≠lastSyncedRevision）⇒ 保留草稿不覆盖', async () => {
    const contexts = new DocumentFileContexts();
    contexts.restore('doc-1', file(), 3, true);
    const reloadDocument = vi.fn(async () => ({kind: 'reloaded'}));

    const outcome = await reconcileDocumentBinding({
      documentId: 'doc-1',
      revision: 4,
      sessionDirty: false,
      draftModeReference: undefined,
      contexts,
      detect: async () => 'changed',
      reloadDocument,
    });

    expect(outcome).toBe('kept');
    expect(reloadDocument).not.toHaveBeenCalled();
  });

  it('磁盘文件被删除 ⇒ 标记 targetPresent=false 并返回 missing；恢复存在后刷新回 true', async () => {
    const contexts = new DocumentFileContexts();
    contexts.restore('doc-1', file(), 3, true);

    const missing = await reconcileDocumentBinding({
      documentId: 'doc-1',
      revision: 3,
      sessionDirty: false,
      draftModeReference: undefined,
      contexts,
      detect: async () => 'missing',
      reloadDocument: async () => ({kind: 'reloaded'}),
    });
    expect(missing).toBe('missing');
    expect(contexts.read('doc-1')?.file.targetPresent).toBe(false);
    expect(syncStatus(contexts.read('doc-1'), 3)).toBe('target-missing');

    const recovered = await reconcileDocumentBinding({
      documentId: 'doc-1',
      revision: 3,
      sessionDirty: false,
      draftModeReference: undefined,
      contexts,
      detect: async () => 'ready',
      reloadDocument: async () => ({kind: 'reloaded'}),
    });
    expect(recovered).toBe('none');
    expect(contexts.read('doc-1')?.file.targetPresent).toBe(true);
    expect(syncStatus(contexts.read('doc-1'), 3)).toBe('synced');
  });

  it('草稿模式冻结期间跳过对账与 detect', async () => {
    const contexts = new DocumentFileContexts();
    contexts.restore('doc-1', file({reference: 'ref-frozen'}), 3, true);
    const detect = vi.fn(async () => 'changed' as const);

    const outcome = await reconcileDocumentBinding({
      documentId: 'doc-1',
      revision: 3,
      sessionDirty: false,
      draftModeReference: 'ref-frozen',
      contexts,
      detect,
      reloadDocument: async () => ({kind: 'reloaded'}),
    });

    expect(outcome).toBe('none');
    expect(detect).not.toHaveBeenCalled();
  });
});

describe('createBindingCoordinator 生命周期编排', () => {
  it('启动恢复仅执行一次（pruneMissing=true），关闭后从侧栏重开按单文档恢复（pruneMissing=false）', async () => {
    const contexts = new DocumentFileContexts();
    const restore = vi.fn(async (ids: readonly string[]) =>
      ids.includes('doc-1') ? [restored({documentId: 'doc-1', lastSyncedRevision: 3})] : [],
    );
    const refreshed: Array<{id: string; active: boolean}> = [];
    const notices: string[] = [];
    const coordinator = createBindingCoordinator({
      isDesktop: () => true,
      contexts,
      store: {
        persist: vi.fn(async () => undefined),
        remove: vi.fn(async () => undefined),
        restore,
      },
      openDocumentIds: () => ['doc-1'],
      activeDocumentId: () => 'doc-1',
      readSession: (id) => (id === 'doc-1' ? {revision: 3, dirty: false} : undefined),
      draftModeReference: () => undefined,
      detect: async () => 'ready',
      reloadDocument: async () => ({kind: 'reloaded'}),
      flushPendingAutoSync: vi.fn(async () => undefined),
      refreshPreview: (id, active) => refreshed.push({id, active}),
      onNotice: (outcome) => notices.push(outcome),
      onError: vi.fn(),
    });

    await coordinator.restoreStartup(['doc-1', 'doc-2']);
    await coordinator.restoreStartup(['doc-1', 'doc-2']);
    expect(restore).toHaveBeenCalledTimes(1);
    expect(restore).toHaveBeenCalledWith(['doc-1', 'doc-2'], true);
    expect(refreshed).toEqual([{id: 'doc-1', active: true}]);

    // 模拟 closeTab 释放内存上下文后，从侧栏重新打开 doc-1
    contexts.release('doc-1');
    await coordinator.ensureDocument('doc-1');
    expect(restore).toHaveBeenCalledTimes(2);
    expect(restore).toHaveBeenLastCalledWith(['doc-1'], false);
    expect(contexts.read('doc-1')?.file.handle).toBe('key-1');
    expect(notices).toEqual([]);
  });

  it('聚焦巡检先冲刷自动同步并去重 kept/missing 提示，拉入后重置去重', async () => {
    const contexts = new DocumentFileContexts();
    contexts.restore('doc-1', file(), 3, true);
    let target: 'changed' | 'missing' | 'ready' = 'missing';
    const flushPendingAutoSync = vi.fn(async () => undefined);
    const notices: string[] = [];
    const coordinator = createBindingCoordinator({
      isDesktop: () => true,
      contexts,
      store: {
        persist: vi.fn(async () => undefined),
        remove: vi.fn(async () => undefined),
        restore: vi.fn(async () => []),
      },
      openDocumentIds: () => ['doc-1'],
      activeDocumentId: () => 'doc-1',
      readSession: () => ({revision: 3, dirty: false}),
      draftModeReference: () => undefined,
      detect: async () => target,
      reloadDocument: async () => ({kind: 'reloaded'}),
      flushPendingAutoSync,
      refreshPreview: vi.fn(),
      onNotice: (outcome) => notices.push(outcome),
      onError: vi.fn(),
    });

    await coordinator.auditAllOpen();
    await coordinator.auditAllOpen();
    expect(flushPendingAutoSync).toHaveBeenCalledTimes(2);
    expect(notices).toEqual(['missing']);

    target = 'changed';
    await coordinator.auditAllOpen();
    expect(notices).toEqual(['missing', 'reloaded']);

    target = 'missing';
    await coordinator.auditAllOpen();
    expect(notices).toEqual(['missing', 'reloaded', 'missing']);
  });
});

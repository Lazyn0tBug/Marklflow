import type {SourceFormat} from '@marklflow/engine/model';

import {auditBinding} from './bindingAudit';
import type {DocumentFileContext, DocumentFileContexts} from './documentFileContext';
import type {TargetStatus} from './targetStatus';

/**
 * 本地文件关联持久化与启动/聚焦对账（纯应用层端口与规则）。
 *
 * 职责：
 * 1. 定义与原生账本交互的窄端口（仅传递不透明句柄/引用与修订号，不涉及路径与摘要）；
 * 2. 水合启动或重开侧栏文档时恢复出的本地文件关联；
 * 3. 统一启动恢复、侧栏重开与聚焦回归的对账规则——特别区分「IndexedDB 已落盘但尚未写回磁盘」的本地改动，
 *    避免重启后被外部文件无提示覆盖。
 */

/** 原生侧恢复出的一条本地文件关联（不含路径与摘要）。 */
export interface RestoredNativeBinding {
  readonly documentId: string;
  readonly key: string;
  readonly name: string;
  readonly size: number;
  readonly reference: string;
  readonly sourceFormat: SourceFormat;
  readonly lastSyncedRevision: number | null;
  readonly targetPresent: boolean;
}

/** 持久化一条关联的请求载荷（路径与摘要由原生侧从授权句柄读取）。 */
export interface PersistBindingRequest {
  readonly key: string;
  readonly documentId: string;
  readonly sourceFormat: SourceFormat;
  readonly lastSyncedRevision: number | null;
}

/** 原生绑定账本端口（桌面端经 Tauri 落盘，Web 端为空实现）。 */
export interface NativeBindingStorePort {
  persist(request: PersistBindingRequest): Promise<void>;
  remove(documentId: string): Promise<void>;
  restore(
    documentIds: readonly string[],
    pruneMissing: boolean,
  ): Promise<readonly RestoredNativeBinding[]>;
}

/**
 * 判断这份绑定文档是否存在尚未写回磁盘的本地改动。
 *
 * 启动后 `sessions.read(id).dirty` 为 `false`（草稿已落 IndexedDB），
 * 但若上次关闭前未完成写回，`doc.revision !== context.sync.lastSyncedRevision` 仍为真；
 * 两者任一成立都必须视为有本地未同步草稿，禁止自动拉入覆盖。
 */
export function hasUnsyncedDraft(
  context: DocumentFileContext,
  revision: number,
  sessionDirty: boolean,
): boolean {
  return (
    sessionDirty ||
    context.sync.lastSyncedRevision === null ||
    context.sync.lastSyncedRevision !== revision
  );
}

/**
 * 把原生账本恢复出的关联批量水合进 `DocumentFileContexts`。
 *
 * 幂等：已在上下文中的文档跳过；不触发回写账本；返回本次新水合成功的文档 id 列表。
 */
export function hydrateRestoredBindings(
  contexts: DocumentFileContexts,
  restored: readonly RestoredNativeBinding[],
): readonly string[] {
  const hydrated: string[] = [];
  for (const item of restored) {
    if (contexts.read(item.documentId) !== undefined) continue;
    const outcome = contexts.restore(
      item.documentId,
      {
        reference: item.reference,
        handle: item.key,
        displayName: item.name,
        sourceFormat: item.sourceFormat,
      },
      item.lastSyncedRevision,
      item.targetPresent,
    );
    if (outcome.kind === 'bound') hydrated.push(item.documentId);
  }
  return hydrated;
}

export type ReconcileOutcome = 'none' | 'reloaded' | 'kept' | 'missing';

export interface ReconcileBindingInput {
  readonly documentId: string;
  readonly revision: number;
  readonly sessionDirty: boolean;
  readonly draftModeReference: string | undefined;
  readonly contexts: DocumentFileContexts;
  readonly detect: (handle: string) => Promise<TargetStatus>;
  readonly reloadDocument: (documentId: string) => Promise<{readonly kind: string}>;
}

/**
 * 对单个已绑定且在会话中的文档执行一次磁盘状态对账（启动恢复、侧栏重开、窗口聚焦共用）。
 */
export async function reconcileDocumentBinding(
  input: ReconcileBindingInput,
): Promise<ReconcileOutcome> {
  const {documentId, revision, sessionDirty, draftModeReference, contexts} = input;
  const context = contexts.read(documentId);
  if (context === undefined) return 'none';
  if (draftModeReference !== undefined && draftModeReference === context.file.reference) {
    return 'none';
  }
  let target: TargetStatus;
  try {
    target = await input.detect(context.file.handle);
  } catch {
    return 'none';
  }
  if (target === 'missing') {
    contexts.markTargetPresent(documentId, false);
  } else if (target === 'ready' || target === 'changed') {
    contexts.markTargetPresent(documentId, true);
  }
  const action = auditBinding({
    documentId,
    target,
    dirty: hasUnsyncedDraft(context, revision, sessionDirty),
  });
  if (action === 'none') return 'none';
  if (action === 'reload') {
    const outcome = await input.reloadDocument(documentId);
    return outcome.kind === 'reloaded' ? 'reloaded' : 'none';
  }
  return action === 'keep' ? 'kept' : 'missing';
}

export interface BindingCoordinatorDeps {
  readonly isDesktop: () => boolean;
  readonly contexts: DocumentFileContexts;
  readonly store: NativeBindingStorePort;
  readonly openDocumentIds: () => readonly string[];
  readonly activeDocumentId: () => string | undefined;
  readonly readSession: (
    documentId: string,
  ) => {readonly revision: number; readonly dirty: boolean} | undefined;
  readonly draftModeReference: (documentId: string) => string | undefined;
  readonly detect: (handle: string) => Promise<TargetStatus>;
  readonly reloadDocument: (documentId: string) => Promise<{readonly kind: string}>;
  readonly flushPendingAutoSync: () => Promise<void>;
  readonly refreshPreview: (documentId: string, active: boolean) => void;
  readonly onNotice: (outcome: 'reloaded' | 'kept' | 'missing') => void;
  readonly onError: (error: unknown) => void;
}

export interface BindingCoordinator {
  persistContext(context: DocumentFileContext): Promise<void>;
  restoreStartup(documentIds: readonly string[]): Promise<void>;
  ensureDocument(documentId: string): Promise<void>;
  auditDocument(documentId: string): Promise<void>;
  auditAllOpen(): Promise<void>;
}

/**
 * 本地文件关联协调器（纯应用层协作对象）：
 * 统一收口绑定落盘、启动一次性恢复与孤立项清理、侧栏重开恢复、窗口聚焦巡检与提示去重。
 */
export function createBindingCoordinator(deps: BindingCoordinatorDeps): BindingCoordinator {
  let startupRestored = false;
  const reported = new Set<string>();

  const persistContext = async (context: DocumentFileContext): Promise<void> => {
    if (!deps.isDesktop()) return;
    try {
      await deps.store.persist({
        key: context.file.handle,
        documentId: context.documentId,
        sourceFormat: context.file.sourceFormat,
        lastSyncedRevision: context.sync.lastSyncedRevision,
      });
    } catch (error) {
      deps.onError(error);
    }
  };

  const auditDocument = async (documentId: string): Promise<void> => {
    if (!deps.isDesktop()) return;
    const session = deps.readSession(documentId);
    if (!session) return;
    const outcome = await reconcileDocumentBinding({
      documentId,
      revision: session.revision,
      sessionDirty: session.dirty,
      draftModeReference: deps.draftModeReference(documentId),
      contexts: deps.contexts,
      detect: deps.detect,
      reloadDocument: deps.reloadDocument,
    });
    if (outcome === 'reloaded') {
      reported.delete(documentId);
      deps.onNotice('reloaded');
    } else if ((outcome === 'kept' || outcome === 'missing') && !reported.has(documentId)) {
      reported.add(documentId);
      deps.onNotice(outcome);
    }
  };

  const restore = async (documentIds: readonly string[], pruneMissing: boolean): Promise<void> => {
    if (!deps.isDesktop()) return;
    let restored: readonly RestoredNativeBinding[];
    try {
      restored = await deps.store.restore(documentIds, pruneMissing);
    } catch (error) {
      deps.onError(error);
      return;
    }
    const hydrated = hydrateRestoredBindings(deps.contexts, restored);
    for (const id of hydrated) {
      if (!deps.readSession(id)) continue;
      deps.refreshPreview(id, deps.activeDocumentId() === id);
      await auditDocument(id);
    }
  };

  const restoreStartup = async (documentIds: readonly string[]): Promise<void> => {
    if (startupRestored || !deps.isDesktop()) return;
    startupRestored = true;
    await restore(documentIds, true);
  };

  const ensureDocument = async (documentId: string): Promise<void> => {
    if (!deps.isDesktop()) return;
    if (deps.contexts.read(documentId) === undefined) {
      await restore([documentId], false);
    } else {
      await auditDocument(documentId);
    }
  };

  const auditAllOpen = async (): Promise<void> => {
    await deps.flushPendingAutoSync();
    if (!deps.isDesktop()) return;
    for (const id of [...deps.openDocumentIds()]) {
      await auditDocument(id);
    }
  };

  return {persistContext, restoreStartup, ensureDocument, auditDocument, auditAllOpen};
}

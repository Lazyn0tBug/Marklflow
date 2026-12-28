import {describe, expect, it, vi} from 'vitest';
import {createWriteBackCommands} from '../../src/application/commands/writeBackCommands';
import type {CommandResults} from '../../src/application/commands/ports';
import type {DocumentRecord} from '@marklflow/engine/model';

import {createFlowEntry, type FlowDialogRequest} from '../../src/application/flows/flowEntry';
import {createFlowRunner} from '../../src/application/flows/flowRunner';
import {SAVE_AS_TEXTS, SYNC_FEEDBACK_TEXTS} from '../../src/application/messages';

/**
 * **写回族的命令**（工作台模型 §13.5、§15；U14a）⇒⇒ 不起 App ⇒⇒ 端口都是假的、命令盒是真的 ⇒⇒⇒④
 */

const doc = (id: string, markdown = '# ' + id) =>
  ({id, markdown, meta: {title: id}, revision: 1}) as unknown as DocumentRecord;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return {promise, resolve};
}

function setup(options: {bound?: boolean; supportsDiskWriteBack?: boolean} = {}) {
  let writeBackCapable = options.supportsDiskWriteBack ?? true;
  const docs = new Map<string, DocumentRecord>([
    ['A', doc('A')],
    ['B', doc('B')],
  ]);
  const order: string[] = [];
  const sessions = {
    activeDocumentId: 'A' as string | undefined,
    get documentIds() {
      return [...docs.keys()];
    },
    read: (id: string) => ({document: docs.get(id)!}),
  };
  const notices: {tone: string; message: string}[] = [];
  const failures: unknown[] = [];
  const results: CommandResults = {
    notice: (notice) => notices.push(notice),
    actionError: () => {},
    importResults: () => {},
    failure: (report) => {
      failures.push(report);
    },
  };
  let writeGate: ReturnType<typeof deferred<void>> | undefined;
  let saveAsGate: ReturnType<typeof deferred<void>> | undefined;
  const syncer = {
    save: vi.fn(async ({document}: {document: DocumentRecord}) => {
      order.push('write-start:' + document.id);
      if (writeGate) await writeGate.promise;
      order.push('write-end:' + document.id);
      return {documentId: document.id, revision: 2, writeBack: {kind: 'written' as const}};
    }),
  };
  const saver = {
    saveAs: vi.fn(async ({document}: {document: DocumentRecord}) => {
      order.push('save-as:' + document.id);
      if (saveAsGate) await saveAsGate.promise;
      order.push('save-as-end:' + document.id);
      return {kind: 'saved' as const, document: doc(document.id + '-copy')};
    }),
  };
  const saveTo = {
    saveTo: vi.fn(async () => ({kind: 'saved' as const, revision: 2})),
  };
  const drafts = {
    queue: vi.fn(),
    flush: vi.fn(async (d: DocumentRecord) => {
      order.push('flush:' + d.id);
    }),
    drop: vi.fn((id: string) => order.push('drop:' + id)),
  };
  const opened: string[] = [];
  const runner = createFlowRunner<FlowDialogRequest, boolean>({ask: async () => true});
  const commands = createWriteBackCommands({
    sessions: sessions as never,
    supportsDiskWriteBack: () => writeBackCapable,
    drafts: drafts as never,
    contexts: {
      read: (id: string) =>
        options.bound === false ? undefined : {file: {sourceFormat: 'markdown'}, id},
    } as never,
    sourceBytes: {bytesFor: async () => new Uint8Array([1])} as never,
    services: {syncer, saver, saveTo} as never,
    runFlow: createFlowEntry(runner, {alert: async () => true}),
    results,
    openIntoWorkbench: (d) => opened.push(d.id),
    // **草稿模式收尾** ✓：这些用例不在草稿模式里 ✓ ⇒⇒ 空实现即可 ✓。
    exitDraftSandbox: async () => {},
  });
  return {
    commands,
    sessions,
    docs,
    order,
    notices,
    failures,
    syncer,
    saver,
    saveTo,
    drafts,
    opened,
    holdWrite: () => (writeGate = deferred<void>()),
    releaseWrite: () => writeGate?.resolve(),
    holdSaveAs: () => (saveAsGate = deferred<void>()),
    releaseSaveAs: () => saveAsGate?.resolve(),
    setSupportsDiskWriteBack: (value: boolean) => {
      writeBackCapable = value;
    },
  };
}

describe('写回', () => {
  it('INV-SAVE-1 有同步目标 ⇒⇒ 撤掉去抖那一次、写回、给"刚才那一次"的反馈', async () => {
    const t = setup();
    await t.commands.writeBack();
    expect(t.order).toEqual(['drop:A', 'write-start:A', 'write-end:A']);
    expect(t.notices).toEqual([{tone: expect.any(String), message: SYNC_FEEDBACK_TEXTS.written}]);
  });
  it('没有同步目标 ⇒⇒ 这一次是"写到新目标"', async () => {
    const t = setup({bound: false});
    await t.commands.writeBack();
    expect(t.syncer.save).not.toHaveBeenCalled();
    expect(t.saveTo.saveTo).toHaveBeenCalledTimes(1);
  });
  it('INV-SAVE-2 写回失败 ⇒⇒ 经结果端口上报"保存失败"', async () => {
    const t = setup();
    t.syncer.save.mockResolvedValueOnce({
      documentId: 'A',
      revision: 1,
      writeBack: {kind: 'failed', error: new Error('disk')},
    } as never);
    await t.commands.writeBack();
    expect(t.failures).toEqual([expect.objectContaining({category: 'save-failed'})]);
  });
});

describe('另存为（M5-11：切换之前写回已经结束）', () => {
  it('写回在飞时按另存为 ⇒⇒ 进盒子 ⇒⇒ 写回结束之后才落盘、另存、切过去', async () => {
    const t = setup();
    t.holdWrite();
    const writing = t.commands.writeBack();
    await Promise.resolve();
    const saving = t.commands.saveAs();
    await new Promise((r) => setTimeout(r, 0));
    expect(t.order).toEqual(['drop:A', 'write-start:A']);
    t.releaseWrite();
    await Promise.all([writing, saving]);
    expect(t.order).toEqual([
      'drop:A',
      'write-start:A',
      'write-end:A',
      'flush:A',
      'save-as:A',
      'save-as-end:A',
    ]);
    expect(t.opened).toEqual(['A-copy']);
    expect(t.notices.at(-1)).toEqual({tone: 'success', message: SAVE_AS_TEXTS.saved});
  });
});

describe('入口按下时取目标、开始时重读（INV-WB-20）', () => {
  it('在盒子里等的时候切了文档 ⇒⇒ 仍另存按下时那一份', async () => {
    const t = setup();
    t.holdWrite();
    const first = t.commands.writeBack();
    await Promise.resolve();
    const second = t.commands.saveAs();
    t.sessions.activeDocumentId = 'B';
    t.releaseWrite();
    await Promise.all([first, second]);
    expect(t.saver.saveAs.mock.calls.map(([request]) => request.document.id)).toEqual(['A']);
  });
  it('INV-SAVE-4 同名同目标合并 ⇒⇒ 写回在飞时再按写回 ⇒⇒ 只写一次（原来就如此）', async () => {
    const t = setup();
    t.holdWrite();
    const first = t.commands.writeBack();
    await Promise.resolve();
    const second = t.commands.writeBack();
    t.releaseWrite();
    await Promise.all([first, second]);
    expect(t.syncer.save).toHaveBeenCalledTimes(1);
  });
  it('在盒子里等的时候那一份关了 ⇒⇒ 什么也不做', async () => {
    const t = setup();
    t.holdWrite();
    const first = t.commands.writeBack();
    await Promise.resolve();
    t.sessions.activeDocumentId = 'B';
    const second = t.commands.saveAs();
    t.docs.delete('B');
    t.releaseWrite();
    await Promise.all([first, second]);
    expect(t.saver.saveAs).not.toHaveBeenCalled();
  });
  it('INV-SAVE-3 开始时读的是那一份当下的内容 ⇒⇒ 不是按下时的', async () => {
    const t = setup();
    t.holdWrite();
    const first = t.commands.writeBack();
    await Promise.resolve();
    const second = t.commands.saveAs();
    t.docs.set('A', doc('A', '# A edited'));
    t.releaseWrite();
    await Promise.all([first, second]);
    const request = t.saver.saveAs.mock.calls[0]![0];
    expect(request.document.markdown).toBe('# A edited');
  });
  /**
   * **写回自己进盒子等的那一路** ⇒⇒ 另存为在飞时按写回 ⇒⇒ 写回进盒子 ⇒⇒⇒④
   *
   * **为什么单列一条** ⇒⇒ 上面几条里写回都是**第一个**跑的 ⇒⇒ 立刻开跑、不进盒子 ⇒⇒
   * ⇒⇒ **⇒⇒ 「在盒子里等的时候切了文档」只发生在另存为身上** ⇒⇒ 写回那一路没人钉 ⇒⇒⇒④
   */
  it('写回在盒子里等的时候切了文档 ⇒⇒ 仍写按下时那一份', async () => {
    const t = setup();
    // **另存为占着盒子** ⇒⇒ 写回只能等 ⇒⇒⇒④
    t.holdSaveAs();
    const saving = t.commands.saveAs();
    await new Promise((r) => setTimeout(r, 0));
    const writing = t.commands.writeBack();
    await new Promise((r) => setTimeout(r, 0));
    // **在盒子里等的时候切了文档** ⇒⇒⇒④
    t.sessions.activeDocumentId = 'B';
    t.releaseSaveAs();
    await Promise.all([saving, writing]);
    // **写下的是按下时那一份** ⇒⇒ 不是开始时当下的那一份 ⇒⇒⇒④
    expect(t.syncer.save.mock.calls.map(([request]) => request.document.id)).toEqual(['A']);
  });
});

describe('Ctrl+S', () => {
  it('具备写回能力时 ⇒⇒ 与写回按钮同一个动作', async () => {
    const t = setup({supportsDiskWriteBack: true});
    await t.commands.shortcutSave();
    expect(t.syncer.save).toHaveBeenCalledTimes(1);
    expect(t.drafts.flush).not.toHaveBeenCalled();
  });
  it('不具备写回能力时 ⇒⇒ 立即落盘、不写回', async () => {
    const t = setup({supportsDiskWriteBack: false});
    await t.commands.shortcutSave();
    expect(t.drafts.flush).toHaveBeenCalledTimes(1);
    expect(t.syncer.save).not.toHaveBeenCalled();
  });
  it('INV-WB-20 按下时动态读取宿主写回能力，能力就绪前后自动切换分支', async () => {
    const t = setup({supportsDiskWriteBack: false});
    await t.commands.shortcutSave();
    expect(t.drafts.flush).toHaveBeenCalledTimes(1);
    expect(t.syncer.save).not.toHaveBeenCalled();

    t.setSupportsDiskWriteBack(true);
    await t.commands.shortcutSave();
    expect(t.syncer.save).toHaveBeenCalledTimes(1);
    expect(t.drafts.flush).toHaveBeenCalledTimes(1);
  });
});

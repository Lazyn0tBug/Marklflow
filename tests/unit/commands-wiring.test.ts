import {describe, expect, it, vi} from 'vitest';
import {createCommands} from '../../src/application/commands/commands';
import {createFlowEntry, type FlowDialogRequest} from '../../src/application/flows/flowEntry';
import {createFlowRunner} from '../../src/application/flows/flowRunner';
import type {DocumentRecord} from '@marklflow/engine/model';

/**
 * **族与族之间的接线**（工作台模型 §15.4、§15.7；U14a–U14c）⇒⇒ 不起 App ⇒⇒⇒④
 *
 * **它要回答什么** ⇒⇒ 三族共用的那几个步骤 ⇒⇒ 装的时候接对了吗 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 这三族各自都有单测** ⇒⇒ **⇒⇒ 但"谁把谁给谁"只有这里能验** ⇒⇒⇒④
 *
 * **为什么单独一条** ⇒⇒ 三条接线里错一条 ⇒⇒ 只在端到端才红 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 而它们正是 U14b、U14c 搬丢的那部分** ⇒⇒⇒④
 */

const doc = (id: string) =>
  ({id, markdown: '# ' + id, meta: {title: id}, revision: 1}) as unknown as DocumentRecord;

function setup(options: {bound?: boolean; confirm?: boolean; onlyA?: boolean} = {}) {
  const order: string[] = [];
  const docs = new Map<string, DocumentRecord>(
    options.onlyA
      ? [['A', doc('A')]]
      : [
          ['A', doc('A')],
          ['B', doc('B')],
        ],
  );
  const sessions = {
    activeDocumentId: 'A' as string | undefined,
    get documentIds() {
      return [...docs.keys()];
    },
    read: (id: string) => ({document: docs.get(id)!, dirty: false}),
    open: (d: DocumentRecord) => {
      order.push('open:' + d.id);
      docs.set(d.id, d);
    },
    close: (id: string) => {
      order.push('close:' + id);
      docs.delete(id);
      if (sessions.activeDocumentId === id) sessions.activeDocumentId = [...docs.keys()][0];
    },
    openedDocuments: () => [...docs.values()],
    markSaved: vi.fn(),
  };
  const library = [doc('A'), doc('B')];
  const workbench = {
    getState: () => ({library}),
    dispatch: (action: {type: string; id?: string}) => {
      order.push('dispatch:' + action.type);
      if (action.type === 'library.removed') {
        const index = library.findIndex((value) => value.id === action.id);
        if (index >= 0) library.splice(index, 1);
      }
    },
  };
  const runner = createFlowRunner<FlowDialogRequest, boolean>({
    ask: async () => options.confirm ?? true,
  });
  const commands = createCommands({
    sessions: sessions as never,
    workbench: workbench as never,
    supportsDiskWriteBack: () => true,
    supportsTrash: () => false,
    drafts: {
      queue: vi.fn(),
      flush: vi.fn(async (d: DocumentRecord) => {
        order.push('flush:' + d.id);
      }),
      drop: vi.fn((id: string) => order.push('drop:' + id)),
    } as never,
    contexts: {
      /**
       * **未同步** ⇒⇒ 关掉那一步会问、会写回 ⇒⇒⇒④
       *
       * **为什么** ⇒⇒ `syncStatus` 看的是"基线等不等于当前修订" ⇒⇒⇒④
       */
      read: () =>
        options.bound
          ? {
              file: {handle: 'h', sourceFormat: 'markdown', targetPresent: true},
              sync: {lastSyncedRevision: null, failure: null},
            }
          : undefined,
      release: vi.fn(),
      documentFor: () => undefined,
      bindTo: vi.fn(),
    } as never,
    sourceBytes: {bytesFor: async () => new Uint8Array([1])} as never,
    services: {
      syncer: {
        save: vi.fn(async ({document}: {document: DocumentRecord}) => {
          order.push('write-back:' + document.id);
          return {documentId: document.id, revision: 2, writeBack: {kind: 'written' as const}};
        }),
      },
      saver: {
        saveAs: vi.fn(async ({document}: {document: DocumentRecord}) => {
          order.push('save-as:' + document.id);
          return {kind: 'saved' as const, document: doc(document.id + '-copy')};
        }),
      },
      saveTo: {
        saveTo: vi.fn(async () => ({kind: 'saved' as const, revision: 2})),
      },
    } as never,
    runFlow: createFlowEntry(runner, {alert: async () => true}),
    results: {
      notice: () => {},
      actionError: () => {},
      importResults: () => {},
      failure: () => {},
    },
    view: {capturePosition: () => order.push('capture')},
    preview: {forget: () => {}, clear: () => {}},
    library: {
      save: async (d) => {
        order.push('save:' + d.id);
      },
      create: (title) => doc(title),
      remove: async (id) => {
        order.push('remove:' + id);
      },
    },
    releaseNativeFile: async () => {},
    // **草稿模式收尾** ✓：这些用例不在草稿模式里 ✓ ⇒⇒ 空实现即可 ✓。
    exitDraftSandbox: async () => {},
    flows: {state: () => ({current: undefined, waiting: undefined})},
    imports: {web: undefined, native: undefined},
  });
  return {commands, order, sessions, library, docs};
}

describe('族与族之间的接线', () => {
  it('另存为成功 ⇒⇒ 切到新打开的那一份 ⇒⇒ 走的是打开族那一步', async () => {
    const t = setup({bound: true});
    await t.commands.saveAs();
    // **保存本身发生了** ⇒⇒⇒④
    expect(t.order).toContain('save-as:A');
    // **⇒⇒ 而且新那一份被打开了** ⇒⇒ 打开族那一步 ⇒⇒⇒④
    expect(t.order).toContain('capture');
    expect(t.sessions.documentIds).toContain('A-copy');
  });

  it('关闭标签页 ⇒⇒ 写回用的是写回族那一步 ⇒⇒ 不是另写一遍', async () => {
    const t = setup({bound: true});
    await t.commands.closeTab('A');
    // **写回发生了** ⇒⇒ 那是写回族的步骤 ⇒⇒⇒④
    expect(t.order).toContain('write-back:A');
  });

  it('删掉当前那一份 ⇒⇒ 切到下一个 ⇒⇒ 走的是打开族那一步 ⇒⇒', async () => {
    const t = setup({bound: true, onlyA: true});
    await t.commands.deleteDocument('A');
    expect(t.order).toContain('remove:A');
    // **⇒⇒ 切到库里的下一个** ⇒⇒ 打开族那一步 ⇒⇒⇒④
    expect(t.order).toContain('open:B');
  });
});

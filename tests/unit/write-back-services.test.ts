import {describe, expect, it, vi} from 'vitest';
import {
  createWriteBackServices,
  type WriteBackPorts,
} from '../../src/application/workspace/writeBackServices';
import type {DocumentRecord} from '../../src/core/model/document';

/**
 * **写回族的装配**（工作台模型 §13.4；U14a 顺手更正的那一处）⇒⇒ 不起 App ⇒⇒ 端口都是假的 ⇒⇒ ⇒④
 *
 * **它要回答什么** ⇒⇒ **选新目标时读的是哪一份文档** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 装配只建一次** ⇒⇒ 端口闭包里若是首帧那个值 ⇒⇒ 永远是空的 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 而那份空的 ⇒⇒ 「跨目录问一句」那一条永远走不到** ⇒⇒ 桌面端另存为不问就换目录 ⇒⇒ ⇒④
 */

const doc = (id: string) =>
  ({id, markdown: '# ' + id, meta: {title: id}, revision: 1}) as unknown as DocumentRecord;

function setup(options: {sameDirectory?: boolean; confirm?: boolean} = {}) {
  /** **当下的文档** ⇒⇒ 这一份会变 ⇒⇒ 装配只建一次 ⇒⇒ ⇒④ */
  let activeId: string | undefined = 'A';
  const asked: string[] = [];
  const confirmed: string[] = [];
  const written: string[] = [];
  const released: string[] = [];
  const contexts = new Map<string, {file: {handle: string; sourceFormat: string}}>([
    ['A', {file: {handle: 'handle-A', sourceFormat: 'markdown'}}],
    ['B', {file: {handle: 'handle-B', sourceFormat: 'markdown'}}],
  ]);
  const diskPorts = {
    sync: {
      detect: vi.fn(async () => ({kind: 'unchanged' as const})),
      targetPresent: vi.fn(async () => true),
      write: vi.fn(async () => {}),
      read: vi.fn(async () => new Uint8Array()),
    },
    saveAs: {
      selectTarget: vi.fn(async () => ({
        reference: 'ref-new',
        handle: 'handle-new',
        displayName: '新.md',
        sourceFormat: 'markdown' as const,
      })),
      write: vi.fn(async (_handle: string, _bytes: Uint8Array) => {
        written.push(_handle);
      }),
      releaseHandle: vi.fn(async (handle: string) => {
        released.push(handle);
      }),
      targetPresent: vi.fn(async () => true),
    },
    sameDirectory: vi.fn(async (first: string) => {
      asked.push(first);
      return options.sameDirectory ?? false;
    }),
  };
  const ports: WriteBackPorts = {
    contexts: {
      read: (id: string) => contexts.get(id),
      // **那个文件是不是已经开着** ⇒⇒ 没人开着新选的那个 ⇒⇒ ⇒④
      documentFor: () => undefined,
      // **写成功之后绑定** ⇒⇒ 这一份绑上那个文件 ⇒⇒ ⇒④
      bindTo: () => {},
    } as never,
    diskPorts: () => diskPorts as never,
    decide: vi.fn(async () => 'overwrite' as const),
    askGate: vi.fn(async () => true),
    confirmCrossDirectory: vi.fn(async () => {
      confirmed.push(activeId ?? '');
      return options.confirm ?? true;
    }),
    applyPulled: () => 0,
    sourceBytes: {bytesFor: async () => new Uint8Array([1])} as never,
    createDocument: (title) => doc(title),
    saveDocument: async () => {},
    // **当下的文档** ⇒⇒ **调用时读** ⇒⇒ 不是装配那一刻的快照 ⇒⇒ ⇒④
    currentDocumentId: () => activeId,
    suggestName: (title) => title + '.md',
  };
  const services = createWriteBackServices(ports);
  return {
    services,
    asked,
    confirmed,
    written,
    released,
    diskPorts,
    /** **切到另一份** ⇒⇒ 装配不动、端口读到的变了 ⇒⇒ ⇒④ */
    switchTo: (id: string | undefined) => (activeId = id),
  };
}

describe('写回族的装配', () => {
  it('选新目标时读的是当下的文档 ⇒⇒ 不是装配那一刻的 ⇒⇒', async () => {
    const t = setup();
    // **装配之后切了文档** ⇒⇒ ⇒④
    t.switchTo('B');
    await t.services.saveTo.saveTo({
      document: doc('A'),
      bytes: new Uint8Array([1]),
      suggestedName: 'A.md',
    });
    // **问的是 B 那一份的源文件** ⇒⇒ ⇒④
    expect(t.asked).toEqual(['handle-B']);
  });

  it('INV-SAVE-9 跨目录 ⇒⇒ 问一句 ⇒⇒ 用户说是就写 ⇒⇒', async () => {
    const t = setup({sameDirectory: false, confirm: true});
    await t.services.saveTo.saveTo({
      document: doc('A'),
      bytes: new Uint8Array([1]),
      suggestedName: 'A.md',
    });
    expect(t.confirmed).toEqual(['A']);
    expect(t.written).toEqual(['handle-new']);
  });

  it('跨目录 ⇒⇒ 用户说不是 ⇒⇒ 不写、放掉那一次的句柄 ⇒⇒', async () => {
    const t = setup({sameDirectory: false, confirm: false});
    const result = await t.services.saveTo.saveTo({
      document: doc('A'),
      bytes: new Uint8Array([1]),
      suggestedName: 'A.md',
    });
    expect(result.kind).toBe('cancelled');
    expect(t.written).toEqual([]);
    expect(t.released).toEqual(['handle-new']);
  });

  it('同目录 ⇒⇒ 不问 ⇒⇒ 直接写 ⇒⇒', async () => {
    const t = setup({sameDirectory: true});
    await t.services.saveTo.saveTo({
      document: doc('A'),
      bytes: new Uint8Array([1]),
      suggestedName: 'A.md',
    });
    expect(t.confirmed).toEqual([]);
    expect(t.written).toEqual(['handle-new']);
  });

  it('当下没有绑定 ⇒⇒ 谈不上跨目录 ⇒⇒ 不问 ⇒⇒', async () => {
    const t = setup();
    t.switchTo(undefined);
    await t.services.saveTo.saveTo({
      document: doc('A'),
      bytes: new Uint8Array([1]),
      suggestedName: 'A.md',
    });
    expect(t.asked).toEqual([]);
    expect(t.confirmed).toEqual([]);
    expect(t.written).toEqual(['handle-new']);
  });
});

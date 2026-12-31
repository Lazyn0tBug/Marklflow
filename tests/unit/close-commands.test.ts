import {describe, expect, it, vi} from 'vitest';
import {createCloseCommands} from '../../src/application/commands/closeCommands';
import type {CommandResults} from '../../src/application/commands/ports';
import {createFlowEntry, type FlowDialogRequest} from '../../src/application/flows/flowEntry';
import {createFlowRunner} from '../../src/application/flows/flowRunner';
import type {DocumentRecord} from '@marklflow/engine/model';

/**
 * **冻结源头那一步换成直通** ⇒⇒ 它有自己的单测（schema 校验）⇒⇒ 这里只看命令的先后 ⇒⇒
 */
vi.mock('../../src/application/workspace/sourceSave', () => ({
  saveSource: async (
    _sessions: unknown,
    doc: DocumentRecord,
    save: (d: DocumentRecord) => Promise<void>,
  ) => {
    await save(doc);
  },
}));

/**
 * **关闭、删除、落盘的命令**（工作台模型 §13.1、§13.5、§15；U14c）⇒⇒ 不起 App ⇒⇒ 端口是假的、命令盒是真的 ⇒⇒⇒④
 */

const doc = (id: string) =>
  ({id, markdown: '# ' + id, meta: {title: id}, revision: 3}) as unknown as DocumentRecord;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return {promise, resolve};
}

function setup(
  options: {
    answer?: boolean;
    bound?: boolean;
    saveFails?: boolean;
    /** 删除命令的能力位：支持回收站（桌面端为真）。 */
    trash?: boolean;
    /** 问的时候替用户把回收站勾上（模拟勾选回调进来了）。 */
    checkTrash?: boolean;
  } = {},
) {
  const open = new Map<string, DocumentRecord>([
    ['A', doc('A')],
    ['B', doc('B')],
  ]);
  const library = [doc('A'), doc('B'), doc('C')];
  const order: string[] = [];
  const sessions = {
    activeDocumentId: 'A' as string | undefined,
    get documentIds() {
      return [...open.keys()];
    },
    read: (id: string) => ({document: open.get(id)!, dirty: false}),
    close: (id: string) => {
      order.push('close:' + id);
      open.delete(id);
      if (sessions.activeDocumentId === id) sessions.activeDocumentId = [...open.keys()][0];
    },
    openedDocuments: () => [...open.values()],
    markSaved: vi.fn(),
  };
  let removed: {toTrash?: boolean} | undefined;
  const dispatched: {type: string}[] = [];
  const workbench = {
    getState: () => ({library}),
    dispatch: (action: {type: string; id?: string}) => {
      dispatched.push(action);
      if (action.type === 'library.removed') {
        const index = library.findIndex((value) => value.id === action.id);
        if (index >= 0) library.splice(index, 1);
      }
    },
  };
  const failures: {category: string; message?: string}[] = [];
  const errors: string[] = [];
  const results: CommandResults = {
    notice: () => {},
    actionError: (message) => errors.push(message),
    importResults: () => {},
    failure: (report) => {
      failures.push(report);
    },
  };
  let askGate: ReturnType<typeof deferred<void>> | undefined;
  const asked: string[] = [];
  const askedRequests: FlowDialogRequest[] = [];
  const runner = createFlowRunner<FlowDialogRequest, boolean>({
    ask: async (request) => {
      asked.push(request.title);
      askedRequests.push(request);
      if (options.checkTrash) request.checkbox?.onChange?.(true);
      if (askGate) await askGate.promise;
      return options.answer ?? true;
    },
  });
  const drafts = {
    queue: vi.fn(),
    flush: vi.fn(),
    drop: vi.fn((id: string) => order.push('drop:' + id)),
  };
  const selected: string[] = [];
  const commands = createCloseCommands({
    sessions: sessions as never,
    workbench: workbench as never,
    drafts: drafts as never,
    contexts: {
      read: () => (options.bound ? {file: {handle: 'h', sourceFormat: 'markdown'}} : undefined),
      release: vi.fn(),
    } as never,
    runFlow: createFlowEntry(runner, {alert: async () => true}),
    results,
    view: {capturePosition: () => order.push('capture')},
    preview: {forget: (id) => order.push('forget:' + id), clear: () => order.push('clear')},
    library: {
      save: async (d) => {
        if (options.saveFails) throw new Error('quota');
        order.push('save:' + d.id);
      },
      create: (title) => doc(title),
      remove: async (id, removedOptions) => {
        order.push('remove:' + id);
        removed = removedOptions;
      },
    },
    supportsTrash: () => options.trash ?? false,
    releaseNativeFile: async () => {},
    removeNativeBinding: async (id) => {
      order.push('remove-binding:' + id);
    },
    removeDirectoryGrant: async (id) => {
      order.push('remove-grant:' + id);
    },
    writeBackDocument: vi.fn(async (d: DocumentRecord) => {
      order.push('write-back:' + d.id);
      return undefined;
    }),
    selectDocument: (id) => selected.push(id),
  });
  return {
    commands,
    sessions,
    open,
    library,
    order,
    dispatched,
    failures,
    errors,
    asked,
    askedRequests,
    removedOptions: () => removed,
    drafts,
    selected,
    holdAsk: () => (askGate = deferred<void>()),
    releaseAsk: () => askGate?.resolve(),
  };
}

describe('落盘', () => {
  it('存住 ⇒⇒ 库里那一条跟上去 ⇒⇒ 返回 true', async () => {
    const t = setup();
    expect(await t.commands.persist(doc('A'))).toBe(true);
    expect(t.order).toEqual(['save:A']);
    expect(t.dispatched).toEqual([expect.objectContaining({type: 'library.stored'})]);
  });
  it('没存住 ⇒⇒ 上报"草稿没存住"、说是哪一份第几版 ⇒⇒ 返回 false', async () => {
    const t = setup({saveFails: true});
    expect(await t.commands.persist(doc('A'))).toBe(false);
    expect(t.failures).toEqual([
      expect.objectContaining({
        category: 'storage-write-failed',
        message: expect.stringContaining('A，Rev 3'),
      }),
    ]);
    expect(t.dispatched).toEqual([]);
  });
});

describe('关闭标签页', () => {
  it('先撤掉去抖那一次、落盘，再记位置、移出工作台', async () => {
    const t = setup();
    await t.commands.closeTab('A');
    expect(t.order).toEqual(['drop:A', 'save:A', 'capture', 'close:A', 'forget:A']);
    expect(t.dispatched.map((action) => action.type)).toEqual(['library.stored', 'mode.dropped']);
  });
  it('关的不是当前那一份 ⇒⇒ 不记位置', async () => {
    const t = setup();
    await t.commands.closeTab('B');
    expect(t.order).not.toContain('capture');
    expect(t.order).toContain('close:B');
  });
  it('最后一份也关了 ⇒⇒ 预览清空', async () => {
    const t = setup();
    await t.commands.closeTab('A');
    await t.commands.closeTab('B');
    expect(t.order.at(-1)).toBe('clear');
  });
  it('在盒子里等的时候那个标签页已经关了 ⇒⇒ 什么也不做（前提开始时重判）', async () => {
    const t = setup({answer: false});
    t.holdAsk();
    // **删除占着命令盒**（停在确认框上）⇒⇒ 关闭只能进盒子等
    const deleting = t.commands.deleteDocument('C');
    await Promise.resolve();
    const closing = t.commands.closeTab('B');
    t.open.delete('B');
    t.releaseAsk();
    await Promise.all([deleting, closing]);
    expect(t.order).toEqual([]);
    // **不是撞上异常才没动** ⇒⇒ 是前提不成立、正常退出 ⇒⇒
    expect(t.failures).toEqual([]);
  });
});

describe('删除文档', () => {
  it('问一句、答应了 ⇒⇒ 撤掉去抖、删存储、移出工作台、删持久化绑定与目录授权、库里去掉', async () => {
    const t = setup();
    t.sessions.activeDocumentId = 'B';
    await t.commands.deleteDocument('A');
    expect(t.asked).toHaveLength(1);
    expect(t.order).toEqual([
      'drop:A',
      'remove:A',
      'close:A',
      'forget:A',
      'remove-binding:A',
      'remove-grant:A',
    ]);
    expect(t.dispatched.map((action) => action.type)).toEqual(['mode.dropped', 'library.removed']);
    expect(t.errors).toEqual(['']);
  });
  it('不答应 ⇒⇒ 什么也不动', async () => {
    const t = setup({answer: false});
    await t.commands.deleteDocument('A');
    expect(t.order).toEqual([]);
  });
  it('删掉的正是最后开着的那一份 ⇒⇒ 切到列表里的下一个', async () => {
    const t = setup();
    t.open.delete('B');
    await t.commands.deleteDocument('A');
    expect(t.selected).toHaveLength(1);
  });
  it('已经不在库里 ⇒⇒ 不问、不动', async () => {
    const t = setup();
    await t.commands.deleteDocument('X');
    expect(t.asked).toEqual([]);
    expect(t.order).toEqual([]);
  });

  // **回收站是勾出来的选择** ✓：勾不了的也给选项 ✓（灰掉加原因 ✓ UI 语义不缺失 ✓）；
  // **桌面端恒可勾** ✓：绑定的事实归原生侧账本管 ✓ 前端上下文的有无不再是灰掉的依据 ✓
  // （关掉标签页放掉的只是上下文 ⇒⇒ 那样的文档同样能回收 ✓）。
  it('勾选的原因按能力给：web 灰掉、桌面可勾', async () => {
    const web = setup({bound: true});
    await web.commands.deleteDocument('A');
    expect(web.askedRequests[0]?.checkbox?.label).toBe('同时移入系统回收站');
    expect(web.askedRequests[0]?.checkbox?.disabledReason).toBe('仅桌面端支持移入回收站');

    const desktop = setup({trash: true});
    await desktop.commands.deleteDocument('A');
    expect(desktop.askedRequests[0]?.checkbox?.disabledReason).toBeUndefined();
  });

  it('勾了回收站 ⇒⇒ 删除带着回收站语义走', async () => {
    const t = setup({trash: true, checkTrash: true});
    await t.commands.deleteDocument('A');
    expect(t.removedOptions()).toEqual({toTrash: true});
  });

  it('没勾回收站 ⇒⇒ 删除不带附加语义', async () => {
    const t = setup({trash: true, bound: true});
    await t.commands.deleteDocument('A');
    expect(t.removedOptions()).toBeUndefined();
  });

  it('web 端勾不了 ⇒⇒ 即便替身勾了也不带回收站语义（灰掉的选项不该有答案）', async () => {
    const t = setup({bound: true, checkTrash: true});
    await t.commands.deleteDocument('A');
    expect(t.removedOptions()).toBeUndefined();
  });
});

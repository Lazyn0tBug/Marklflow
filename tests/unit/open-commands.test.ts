import {describe, expect, it, vi} from 'vitest';
import {
  createOpenCommands,
  importBusy,
  type ImportRun,
  type NativeImportFile,
} from '../../src/application/commands/openCommands';
import type {CommandResults} from '../../src/application/commands/ports';
import {createFlowEntry, type FlowDialogRequest} from '../../src/application/flows/flowEntry';
import {createFlowRunner} from '../../src/application/flows/flowRunner';
import type {DocumentRecord} from '@marklflow/engine/model';

import type {ImportFile, ImportResult} from '../../src/application/workspace/sourceImport';

/**
 * **打开与导入的命令**（工作台模型 §12.4、§15；U14b）⇒⇒ 不起 App ⇒⇒ 端口是假的、命令盒是真的 ⇒⇒⇒④
 */

const doc = (id: string) =>
  ({id, markdown: '# ' + id, meta: {title: id}}) as unknown as DocumentRecord;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return {promise, resolve};
}

function setup(options: {library?: DocumentRecord[]; native?: boolean} = {}) {
  const open = new Map<string, DocumentRecord>();
  const order: string[] = [];
  const sessions = {
    activeDocumentId: undefined as string | undefined,
    get documentIds() {
      return [...open.keys()];
    },
    read: (id: string) => ({document: open.get(id)!}),
    open: vi.fn((d: DocumentRecord) => {
      order.push('open:' + d.id);
      open.set(d.id, d);
      sessions.activeDocumentId = d.id;
    }),
  };
  const dispatched: unknown[] = [];
  const workbench = {
    getState: () => ({library: options.library ?? []}),
    dispatch: (action: unknown) => dispatched.push(action),
  };
  const importBatches: unknown[] = [];
  const failures: unknown[] = [];
  const errors: string[] = [];
  const results: CommandResults = {
    notice: () => {},
    actionError: (message) => errors.push(message),
    importResults: (items) => importBatches.push(items),
    failure: (report) => {
      failures.push(report);
    },
  };
  let webGate: ReturnType<typeof deferred<void>> | undefined;
  const web: ImportRun<ImportFile> = {
    busy: false,
    run: vi.fn(async (): Promise<ImportResult> => {
      order.push('import-start');
      if (webGate) await webGate.promise;
      order.push('import-end');
      return {status: 'completed', items: [{name: 'a.md', status: 'opened', message: '已打开'}]};
    }),
  };
  const native: ImportRun<NativeImportFile> = {
    busy: false,
    run: vi.fn(async (): Promise<ImportResult> => ({
      status: 'completed',
      items: [{name: 'b.md', status: 'focused', message: '已聚焦', documentId: 'B'}],
    })),
  };
  const released: string[] = [];
  const selectedHook: string[] = [];
  let created = 0;
  const runner = createFlowRunner<FlowDialogRequest, boolean>({ask: async () => true});
  const commands = createOpenCommands({
    sessions: sessions as never,
    workbench: workbench as never,
    flows: runner,
    runFlow: createFlowEntry(runner, {alert: async () => true}),
    results,
    view: {capturePosition: () => order.push('capture')},
    library: {
      save: async (d) => {
        order.push('save:' + d.id);
      },
      create: (title) => doc('new:' + title + (created++ ? '#' + created : '')),
      remove: async () => {},
    },
    imports: {web, native: options.native === false ? undefined : native},
    releaseNativeFile: async (key) => {
      released.push(key);
    },
    onDocumentSelected: (id) => {
      selectedHook.push(id);
    },
  });
  return {
    commands,
    sessions,
    open,
    order,
    dispatched,
    importBatches,
    failures,
    errors,
    web,
    native,
    released,
    selectedHook,
    runner,
    holdImport: () => (webGate = deferred<void>()),
    releaseImport: () => webGate?.resolve(),
  };
}

describe('切到某文档、打开进工作台：第一步都是记下位置（视图端口）', () => {
  it('切到某文档 ⇒⇒ 先记位置、再打开那一份；仅从未在会话中重开时触发绑定恢复回调', () => {
    const t = setup({library: [doc('A')]});
    t.commands.selectDocument('A');
    expect(t.order).toEqual(['capture', 'open:A']);
    expect(t.selectedHook).toEqual(['A']);
    // 已在会话中切换标签页不再重复触发重开恢复
    t.commands.selectDocument('A');
    expect(t.selectedHook).toEqual(['A']);
  });
  it('库里也没有 ⇒⇒ 只记位置、什么也不开', () => {
    const t = setup();
    t.commands.selectDocument('X');
    expect(t.order).toEqual(['capture']);
  });
  it('打开进工作台 ⇒⇒ 记位置、开会话、库里登记、模式设为流式', () => {
    const t = setup();
    t.commands.openIntoWorkbench(doc('A'));
    expect(t.order).toEqual(['capture', 'open:A']);
    expect(t.dispatched).toEqual([
      {type: 'library.opened', doc: expect.objectContaining({id: 'A'})},
      {type: 'mode.set', id: 'A', mode: 'flow'},
    ]);
  });
});

describe('打开', () => {
  it('已在库里 ⇒⇒ 切过去、不再存', async () => {
    const t = setup({library: [doc('A')]});
    const result = await t.commands.openDocument(doc('A'));
    expect(result.status).toBe('focused');
    expect(t.order).not.toContain('save:A');
  });
  it('新的 ⇒⇒ 先存下来、再打开进工作台', async () => {
    const t = setup();
    const result = await t.commands.openDocument(doc('A'));
    expect(result.status).toBe('opened');
    expect(t.order).toEqual(['save:A', 'capture', 'open:A']);
  });
  it('已开满 32 个 ⇒⇒ 抛错、不存', async () => {
    const t = setup();
    for (let i = 0; i < 32; i++) t.open.set('D' + i, doc('D' + i));
    await expect(t.commands.openDocument(doc('A'))).rejects.toThrow('32');
    expect(t.order).toEqual([]);
  });
});

describe('新建', () => {
  it('建一份空文档、走"打开"', async () => {
    const t = setup();
    await t.commands.createDocument();
    expect(t.order).toEqual([
      'save:new:新建 Markdown 文档',
      'capture',
      'open:new:新建 Markdown 文档',
    ]);
    expect(t.errors).toEqual(['']);
  });
  it('导入在跑 ⇒⇒ 不新建（调用时读命令盒，INV-WB-20）', async () => {
    const t = setup();
    t.holdImport();
    const importing = t.commands.importFiles([{name: 'a.md', size: 1}]);
    await Promise.resolve();
    expect(importBusy(t.runner.state())).toBe(true);
    await t.commands.createDocument();
    t.releaseImport();
    await importing;
    expect(t.order.filter((step) => step.startsWith('save:'))).toEqual([]);
  });
  it('连按两次 ⇒⇒ 各算各的、不被合并', async () => {
    const t = setup();
    await Promise.all([t.commands.createDocument(), t.commands.createDocument()]);
    expect(t.order.filter((step) => step.startsWith('save:'))).toHaveLength(2);
  });
});

describe('导入与打开（本机）', () => {
  it('网页导入 ⇒⇒ 先清结果、完成后给逐项结果（两段式）', async () => {
    const t = setup();
    await t.commands.importFiles([{name: 'a.md', size: 1}]);
    expect(t.importBatches).toEqual([[], [{name: 'a.md', status: 'opened', message: '已打开'}]]);
  });
  it('导入抛错 ⇒⇒ 结果里一条失败、上报"导入被拒"', async () => {
    const t = setup();
    vi.mocked(t.web.run).mockRejectedValueOnce(new Error('bad'));
    await t.commands.importFiles([{name: 'a.md', size: 1}]);
    expect(t.importBatches.at(-1)).toEqual([
      {name: '导入', status: 'failed', message: 'Error: bad'},
    ]);
    expect(t.failures).toEqual([expect.objectContaining({category: 'import-rejected'})]);
  });
  // 2026-12-16 审计 ✓：失败项只在结果列表上 ⇒⇒ 每项补一条日志 ⇒⇒ 成功项与 focused 不报 ✓。
  it('逐项失败 ⇒⇒ 每个失败项各报一条，成功项不报', async () => {
    const t = setup();
    vi.mocked(t.web.run).mockResolvedValueOnce({
      status: 'completed',
      items: [
        {name: 'ok.md', status: 'opened', message: '已打开'},
        {name: 'x.md', status: 'failed', message: '不是有效的 UTF-8 文本'},
        {name: 'y.md', status: 'failed', message: '超过大小上限'},
      ],
    });
    await t.commands.importFiles([{name: 'a.md', size: 1}]);
    expect(t.failures).toEqual([
      expect.objectContaining({
        category: 'import-rejected',
        source: 'x.md:不是有效的 UTF-8 文本',
      }),
      expect.objectContaining({category: 'import-rejected', source: 'y.md:超过大小上限'}),
    ]);
  });
  it('打开（本机）的失败项同样进日志', async () => {
    const t = setup();
    vi.mocked(t.native.run).mockResolvedValueOnce({
      status: 'completed',
      items: [{name: 'z.md', status: 'failed', message: '读取被拒'}],
    });
    await t.commands.openNative([{name: 'z.md', size: 1, key: 'k'}]);
    expect(t.failures).toEqual([
      expect.objectContaining({category: 'import-rejected', source: 'z.md:读取被拒'}),
    ]);
  });
  // 2026-12-16 审计遗留 ✓：忙拒收不再是无声丢文件 ⇒⇒ 列表一句 + 日志一条（三个面同一份说法 ✓）。
  it('导入器忙（流内）⇒⇒ 忙拒收有结果句、有日志', async () => {
    const t = setup();
    vi.mocked(t.web.run).mockResolvedValueOnce({status: 'busy'});
    await t.commands.importFiles([{name: 'a.md', size: 1}]);
    expect(t.importBatches.at(-1)).toEqual([
      {name: '导入', status: 'failed', message: '导入正在进行中，这批文件未被打开，请稍后再试'},
    ]);
    expect(t.failures).toEqual([
      expect.objectContaining({category: 'import-rejected', source: 'busy:a.md'}),
    ]);
  });
  it('打开（本机）预检就忙 ⇒⇒ 同样有结果句、有日志', async () => {
    const t = setup();
    (t.native as {busy: boolean}).busy = true;
    vi.mocked(t.native.run).mockResolvedValueOnce({status: 'busy'});
    await t.commands.openNative([
      {name: 'n1.md', size: 1, key: 'k1'},
      {name: 'n2.md', size: 1, key: 'k2'},
    ]);
    expect(t.importBatches.at(-1)).toEqual([
      {name: '打开', status: 'failed', message: '导入正在进行中，这批文件未被打开，请稍后再试'},
    ]);
    expect(t.failures).toEqual([
      expect.objectContaining({category: 'import-rejected', source: 'busy:n1.md,n2.md'}),
    ]);
  });
  it('预检忙但执行时恰好收工 ⇒⇒ 这批照常导入、切过去，不当忙丢掉', async () => {
    const t = setup({library: [doc('B')]});
    (t.native as {busy: boolean}).busy = true;
    vi.mocked(t.native.run).mockResolvedValueOnce({
      status: 'completed',
      items: [{name: 'b.md', status: 'focused', message: '已聚焦', documentId: 'B'}],
    });
    await t.commands.openNative([{name: 'b.md', size: 1, key: 'k'}]);
    expect(t.order).toEqual(['capture', 'open:B']);
    expect(t.failures).toEqual([]);
  });
  it('打开（本机）⇒⇒ 已聚焦、变了、不见了的那几份切过去', async () => {
    const t = setup({library: [doc('B')]});
    await t.commands.openNative([{name: 'b.md', size: 1, key: 'k'}]);
    expect(t.order).toEqual(['capture', 'open:B']);
  });
  it('没有本机导入器 ⇒⇒ 放掉每个凭据、不进盒子', async () => {
    const t = setup({native: false});
    await t.commands.openNative([
      {name: 'a.md', size: 1, key: 'k1'},
      {name: 'b.md', size: 1, key: 'k2'},
    ]);
    await Promise.resolve();
    expect(t.released).toEqual(['k1', 'k2']);
  });
});

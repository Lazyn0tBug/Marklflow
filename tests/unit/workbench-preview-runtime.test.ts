import {afterEach, beforeEach, describe, it, expect, vi} from 'vitest';
const state = vi.hoisted(() => ({
  starts: [] as {doc: string; kind: string}[],
  renders: [] as string[],
  hold: undefined as undefined | {source: string; finish: () => void},
}));
vi.mock('@/src/platform/web/markdownWorkerAdapter', () => ({
  MarkdownWorkerAdapter: class {
    id = 'fake-' + ++sequence;
    stopped = false;
    supportedKinds = ['preview.flow', 'preview.a4'] as const;
    cancellation = 'external' as const;
    run: {execution: ExecutionIdentity; send: (value: unknown) => void} | undefined;
    constructor(readonly generation = 1) {}
    start(
      request: TaskRequest,
      execution: ExecutionIdentity,
      send: (value: unknown) => void,
      resources: ExecutionResources,
    ) {
      this.run = {execution, send};
      resources.register('job', 'port', 0, () => {
        this.run = undefined;
      });
      state.starts.push({doc: request.document.id, kind: request.kind});
      queueMicrotask(() => {
        if (!this.stopped)
          runMarkdownWorkerTask({protocolVersion: 1, type: 'start', request, execution}, send);
      });
    }
    stop() {
      this.stopped = true;
      if (this.run)
        this.run.send({
          protocolVersion: 1,
          type: 'stop-ack',
          proof: 'terminated',
          execution: this.run.execution,
        });
    }
    dispose() {
      this.stop();
    }
  },
}));
vi.mock('../../engine/src/render/documentRenderer', () => ({
  renderDocument: vi.fn(async (source: string) => {
    state.renders.push(source);
    if (state.hold?.source === source) {
      const hold = state.hold;
      state.hold = undefined;
      await new Promise<void>((resolve) => {
        hold.finish = resolve;
      });
    }
    return {html: '<p>' + source + '</p>', diagnostics: []};
  }),
  assertArtifact: () => {},
}));
vi.mock('../../engine/src/render/documentPaginator', () => ({
  paginateDocument: vi.fn(async (doc: DocumentRecord) => ({
    html: '<div class="pagedjs_pages">' + doc.markdown + '</div>',
    css: '.pagedjs_page{}',
    total: 2,
  })),
}));
import type {
  TaskRequest,
  ExecutionIdentity,
  ExecutionResources,
} from '../../src/application/tasks/contracts';
import type {DocumentRecord} from '@marklflow/engine/model';

import {runMarkdownWorkerTask} from '../../src/application/tasks/markdownWorkerTask';
import {DocumentSessions} from '../../src/application/sessions/documentSessions';
import {
  derivePreviewView,
  type PreviewRuntime,
  type PreviewView,
} from '@/src/application/rendering';
import {createWorkbenchPreviewRuntime} from '@/src/platform/rendering';
import {request} from './task-fixtures';
let sequence = 0;
const flush = async () => {
  for (let i = 0; i < 150; i++) await Promise.resolve();
};
let runtime: PreviewRuntime | undefined;
function setup() {
  const sessions = new DocumentSessions();
  sessions.open({...request('a', 'A').document, markdown: '# A'});
  sessions.open({...request('b', 'B').document, markdown: '# B'});
  runtime = createWorkbenchPreviewRuntime(sessions);
  runtime.start();
  return {sessions, runtime};
}
beforeEach(() => {
  state.starts = [];
  state.renders = [];
  state.hold = undefined;
});
afterEach(() => runtime?.stop());
it('restores a complete active cache pointer without another compute or DOM generation', async () => {
  const {runtime} = setup();
  runtime.activate('A', 'preview.flow');
  await flush();
  const reference = runtime.view.referenceId;
  expect(runtime.view.state).toBe('ready');
  runtime.activate('B', 'preview.flow');
  await flush();
  const count = state.starts.length;
  runtime.activate('A', 'preview.flow');
  expect(runtime.view.referenceId).toBe(reference);
  expect(state.starts).toHaveLength(count);
  expect(state.renders).toHaveLength(2);
});
it('background completion writes cache without publishing into the active document', async () => {
  const {runtime} = setup();
  const hold = {source: '# A', finish: () => {}};
  state.hold = hold;
  runtime.activate('A', 'preview.flow');
  await flush();
  runtime.activate('B', 'preview.flow');
  await flush();
  const active = runtime.view;
  expect(active.documentId).toBe('B');
  expect(active.state).toBe('pending');
  await flush();
  expect(runtime.view).toBe(active);
  hold.finish();
  await flush();
  expect(runtime.view.documentId).toBe('B');
  expect(runtime.view.state).toBe('ready');
  const count = state.starts.length;
  runtime.activate('A', 'preview.flow');
  expect(runtime.view.state).toBe('ready');
  expect(state.starts).toHaveLength(count);
  expect(state.renders.filter((source) => source === '# A')).toHaveLength(2);
});
it('uses independent flow/A4 artifacts and invalidates changed source or render configuration', async () => {
  const {runtime, sessions} = setup();
  runtime.activate('A', 'preview.flow');
  await flush();
  const flow = runtime.view.referenceId;
  runtime.activate('A', 'preview.a4');
  await flush();
  expect(runtime.view.rendered?.total).toBe(2);
  runtime.activate('A', 'preview.flow');
  expect(runtime.view.referenceId).toBe(flow);
  const count = state.starts.length;
  const doc = sessions.read('A').document;
  sessions.update({...doc, revision: doc.revision + 1, options: {...doc.options, mathMode: 'svg'}});
  runtime.activate('A', 'preview.flow');
  await flush();
  expect(state.starts).toHaveLength(count + 1);
  expect(runtime.view.referenceId).not.toBe(flow);
  const next = sessions.read('A').document;
  sessions.update({...next, revision: next.revision + 1, markdown: '# changed'});
  runtime.activate('A', 'preview.flow');
  await flush();
  expect(runtime.view.rendered?.html).toContain('changed');
});
it('drops closed-document cache entries and disposes both role instances', async () => {
  const {runtime, sessions} = setup();
  runtime.activate('A', 'preview.flow');
  await flush();
  runtime.activate('B', 'preview.flow');
  await flush();
  sessions.close('A', true);
  runtime.forget('A');
  runtime.activate('B', 'preview.flow');
  expect(runtime.cache.stats().validEntries).toBe(1);
  const worker = runtime.worker!;
  runtime.stop();
  expect(worker.snapshot().roles.every((role) => role.stopped)).toBe(true);
  expect(runtime.running).toBe(false);
  expect(runtime.cache.stats().activeReferenceId).toBeUndefined();
});

it('activation failure is reported by the runtime itself', () => {
  const {runtime} = setup();
  const seen: PreviewView[] = [];
  runtime.subscribe(() => seen.push(runtime.view));
  /**
   * **激活一份不在会话里的文档** ⇒⇒ 底下抛错 ⇒⇒⇒④
   *
   * **为什么** ⇒⇒ 要一条真的抛错的路 ⇒⇒⇒④
   */
  runtime.activate('不在会话里', 'preview.flow');
  // **运行时自己报** ⇒⇒ 视图是它的 ⇒⇒⇒④（文档状态 D-e ✓）
  expect(runtime.view.state).toBe('error');
  expect(runtime.view.error).toContain('预览激活失败');
  // **订阅者看得见** ⇒⇒⇒④
  expect(seen.at(-1)?.state).toBe('error');
});

/**
 * **壳与引擎** ⇒⇒ 壳从第一帧就在 ⇒⇒ 引擎 `start()`／`stop()` ⇒⇒⇒④（工作台模型 §14.3）
 */
describe('预览运行时是个壳', () => {
  it('构造不起引擎 ⇒⇒ 订阅与视图首帧就有', () => {
    const sessions = new DocumentSessions();
    const shell = createWorkbenchPreviewRuntime(sessions);
    expect(shell.running).toBe(false);
    expect(shell.worker).toBeUndefined();
    expect(shell.view.state).toBe('pending');
    const off = shell.subscribe(() => {});
    off();
  });
  it('起、停、再起 ⇒⇒ 再起是新的一代引擎（StrictMode 挂两次）', async () => {
    const {runtime} = setup();
    const first = runtime.worker!;
    runtime.stop();
    expect(first.snapshot().disposed).toBe(true);
    runtime.start();
    const second = runtime.worker!;
    expect(second).not.toBe(first);
    expect(second.snapshot().disposed).toBe(false);
    runtime.activate('A', 'preview.flow');
    await flush();
    expect(runtime.view.state).toBe('ready');
  });
  it('没在跑 ⇒⇒ 激活与清空什么也不做、不抛错 ⇒⇒ 视图不被写', () => {
    const sessions = new DocumentSessions();
    sessions.open({...request('a', 'A').document, markdown: '# A'});
    const shell = createWorkbenchPreviewRuntime(sessions);
    const before = shell.view;
    const seen: PreviewView[] = [];
    shell.subscribe(() => seen.push(shell.view));
    expect(() => shell.activate('A', 'preview.flow')).not.toThrow();
    expect(() => shell.clear()).not.toThrow();
    expect(shell.view).toBe(before);
    expect(seen).toEqual([]);
  });
  it('停掉的那一代晚到的结算不改视图', async () => {
    const {runtime} = setup();
    const hold = {source: '# A', finish: () => {}};
    state.hold = hold;
    runtime.activate('A', 'preview.flow');
    await flush();
    const pending = runtime.view;
    expect(pending.state).toBe('pending');
    runtime.stop();
    runtime.start();
    hold.finish();
    await flush();
    expect(runtime.view).toBe(pending);
  });
});

describe('界面上那一份预览视图', () => {
  const target = {documentId: 'A', kind: 'preview.flow' as const};
  it('是运行时的那一份', () => {
    const view: PreviewView = {documentId: 'A', kind: 'preview.flow', state: 'ready'};
    expect(derivePreviewView(view, target)).toBe(view);
  });
  it('不是眼下这一份 ⇒⇒ 那是"还没轮到"', () => {
    const view: PreviewView = {documentId: 'B', kind: 'preview.flow', state: 'ready'};
    expect(derivePreviewView(view, target)).toEqual({
      documentId: 'A',
      kind: 'preview.flow',
      state: 'pending',
    });
  });
  it('引擎起不来 ⇒⇒ 说清它起不来', () => {
    const view: PreviewView = {documentId: 'A', kind: 'preview.flow', state: 'ready'};
    expect(derivePreviewView(view, target, '预览引擎未就绪，请保存文档后重新加载。')).toEqual({
      documentId: 'A',
      kind: 'preview.flow',
      state: 'error',
      error: '预览引擎未就绪，请保存文档后重新加载。',
    });
  });
  it('渲染配置已变更（如切换 mathMode）但尚未重算完成 ⇒⇒ 首帧同步进入 pending 且保留旧内容不闪白', () => {
    const view: PreviewView = {
      documentId: 'A',
      kind: 'preview.flow',
      state: 'ready',
      referenceId: 'ref-1',
      mdHash: 'h1',
      renderConfigVersion: 1,
    };
    const derived = derivePreviewView(view, {...target, configStale: true});
    expect(derived.state).toBe('pending');
    expect(derived.referenceId).toBe('ref-1');
    expect(derived.mdHash).toBe('h1');
  });
});

describe('渲染配置变更的同步失配判定（Phase 2b）', () => {
  it('切换 mathMode 后在 scheduleActivation 执行前即判为配置失配；纯正文改动保持防抖不误报', async () => {
    const {runtime, sessions} = setup();
    runtime.scheduleActivation('A', 'preview.flow');
    await flush();
    const initialDoc = sessions.read('A').document;
    const initialRef = runtime.view.referenceId;
    expect(runtime.view.state).toBe('ready');
    expect(runtime.view.renderConfigVersion).toBe(1);
    expect(runtime.isConfigCurrent(initialDoc)).toBe(true);

    // 纯正文改动：配置未变，防抖期间仍判为当前配置，避免每次击键闪 pending。
    const editedDoc = {...initialDoc, revision: initialDoc.revision + 1, markdown: '# A edited'};
    expect(runtime.isConfigCurrent(editedDoc)).toBe(true);

    // 切换 mathMode（mdHash 不变）：尚未调 scheduleActivation 前即同步失配，派生视图立转 pending。
    const svgDoc = {
      ...initialDoc,
      revision: initialDoc.revision + 1,
      options: {...initialDoc.options, mathMode: 'svg' as const},
    };
    sessions.update(svgDoc);
    expect(runtime.isConfigCurrent(svgDoc)).toBe(false);
    const derivedBeforeEffect = derivePreviewView(runtime.view, {
      documentId: 'A',
      kind: 'preview.flow',
      configStale: !runtime.isConfigCurrent(svgDoc),
    });
    expect(derivedBeforeEffect.state).toBe('pending');

    // 调度激活并完成后恢复 ready，且 referenceId 与 renderConfigVersion 同步失效推进。
    runtime.scheduleActivation('A', 'preview.flow');
    await flush();
    expect(runtime.view.state).toBe('ready');
    expect(runtime.view.referenceId).not.toBe(initialRef);
    expect(runtime.view.renderConfigVersion).toBe(2);
    expect(runtime.isConfigCurrent(svgDoc)).toBe(true);
  });
});

describe('分页溢出读数归预览运行时持有', () => {
  it('在分页就绪时记录并去重，切档或新产物到达时自动清零', async () => {
    const {runtime} = setup();
    const seen: (readonly number[] | undefined)[] = [];
    runtime.subscribe(() => seen.push(runtime.view.overflowPages));

    // 流式视图或未就绪时忽略溢出回报。
    runtime.activate('A', 'preview.flow');
    await flush();
    const beforeFlow = seen.length;
    runtime.reportOverflow([1]);
    expect(runtime.view.overflowPages).toBeUndefined();
    expect(seen.length).toBe(beforeFlow);

    // 切到分页就绪后可记录，重复上报同值不触发通知。
    runtime.activate('A', 'preview.a4');
    await flush();
    expect(runtime.view.state).toBe('ready');
    const beforeReport = seen.length;
    runtime.reportOverflow([1, 3]);
    expect(runtime.view.overflowPages).toEqual([1, 3]);
    expect(seen.length).toBe(beforeReport + 1);

    const snap = runtime.view;
    runtime.reportOverflow([1, 3]);
    expect(runtime.view).toBe(snap);
    expect(seen.length).toBe(beforeReport + 1);

    // 回报空数组清除溢出读数。
    runtime.reportOverflow([]);
    expect(runtime.view.overflowPages).toBeUndefined();
    expect(seen.length).toBe(beforeReport + 2);

    // 再次上报后切回流式：旧溢出不残留。
    runtime.reportOverflow([2]);
    expect(runtime.view.overflowPages).toEqual([2]);
    runtime.activate('A', 'preview.flow');
    expect(runtime.view.overflowPages).toBeUndefined();
  });
});

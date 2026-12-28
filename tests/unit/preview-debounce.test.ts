import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import {createNewDocument, parseMarkdownDocument, renderDocument} from '@marklflow/engine';
import {
  mathExpressions,
  mathExpressionsFromTree,
  parseMarkdownSyntax,
} from '@marklflow/engine/parse';
import {
  DEFAULT_PREVIEW_DEBOUNCE_MS,
  PreviewActivationScheduler,
  PreviewRuntime,
  type PreviewActivationTarget,
  type PreviewWorkerHandle,
} from '@/src/application/rendering';
import {DocumentSessions} from '@/src/application/sessions/documentSessions';
import type {
  ExecutionIdentity,
  ExecutionResources,
  TaskClock,
  TaskRequest,
} from '@/src/application/tasks/contracts';
import {runMarkdownWorkerTask} from '@/src/application/tasks/markdownWorkerTask';
import {Editor} from '@/src/components/editor/Editor';
import * as engineParseMarkdown from '../../engine/src/parse/markdown';

/**
 * 预览链路 V1（尾沿防抖 + IME 组合期零提交）与 V2（单次语法树解析复用）验收单测（§8B / §8H P1）。
 */

class FakeClock implements TaskClock {
  private currentMs = 0;
  private nextId = 1;
  private timers = new Map<number, {at: number; callback: () => void}>();

  now(): number {
    return this.currentMs;
  }

  schedule(delayMs: number, callback: () => void): () => void {
    const id = this.nextId++;
    this.timers.set(id, {at: this.currentMs + Math.max(0, delayMs), callback});
    return () => {
      this.timers.delete(id);
    };
  }

  advance(ms: number): void {
    const target = this.currentMs + ms;
    while (true) {
      let nextEntry: [number, {at: number; callback: () => void}] | undefined;
      for (const entry of this.timers.entries()) {
        if (entry[1].at <= target && (!nextEntry || entry[1].at < nextEntry[1].at)) {
          nextEntry = entry;
        }
      }
      if (!nextEntry) break;
      this.timers.delete(nextEntry[0]);
      this.currentMs = nextEntry[1].at;
      nextEntry[1].callback();
    }
    this.currentMs = target;
  }

  get activeTimerCount(): number {
    return this.timers.size;
  }
}

describe('V1 PreviewActivationScheduler：尾沿合并防抖与 IME 组合门控', () => {
  it('首次加载立即提交，连续正文编辑在 300ms 尾沿窗口合并为一次提交', () => {
    const clock = new FakeClock();
    const committed: PreviewActivationTarget[] = [];
    const scheduler = new PreviewActivationScheduler(clock, (target) => committed.push(target));

    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 1});
    expect(committed).toHaveLength(1);
    expect(committed[0]?.revision).toBe(1);

    // 连续三次正文编辑，间隔均小于 300ms
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 2});
    clock.advance(120);
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 3});
    clock.advance(150);
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 4});
    expect(committed).toHaveLength(1);
    expect(scheduler.hasPending).toBe(true);

    // 无关布局刷新带着同一 revision=4 重跑时，不重置已武装的 300ms 尾沿计时器
    clock.advance(200);
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 4});
    clock.advance(100);
    expect(committed).toHaveLength(2);
    expect(committed[1]?.revision).toBe(4);
    expect(scheduler.hasPending).toBe(false);
    expect(DEFAULT_PREVIEW_DEBOUNCE_MS).toBe(300);
  });

  it('IME 组合期间不提交正文渲染，组合结束后按最新修订经尾沿窗口提交', () => {
    const clock = new FakeClock();
    const committed: PreviewActivationTarget[] = [];
    const scheduler = new PreviewActivationScheduler(
      clock,
      (target) => committed.push(target),
      300,
    );

    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 1});
    expect(committed).toHaveLength(1);

    scheduler.setComposing(true);
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 2});
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 3});
    clock.advance(2000);
    expect(committed).toHaveLength(1);
    expect(scheduler.hasPending).toBe(true);

    scheduler.setComposing(false);
    clock.advance(299);
    expect(committed).toHaveLength(1);
    clock.advance(1);
    expect(committed).toHaveLength(2);
    expect(committed[1]?.revision).toBe(3);
  });

  it('切 Tab、切流式/A4 或改渲染配置时立即提交并取消旧计时器', () => {
    const clock = new FakeClock();
    const committed: PreviewActivationTarget[] = [];
    const scheduler = new PreviewActivationScheduler(
      clock,
      (target) => committed.push(target),
      300,
    );

    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 1});
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 2});
    expect(clock.activeTimerCount).toBe(1);

    // 切换 A4 模式：取消旧计时器并立即提交
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.a4', configVersion: 1, revision: 2});
    expect(clock.activeTimerCount).toBe(0);
    expect(committed.at(-1)?.kind).toBe('preview.a4');

    // 再次挂起正文编辑并开启 IME 组合，此时切 Tab 依然立即提交
    scheduler.setComposing(true);
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.a4', configVersion: 1, revision: 3});
    scheduler.schedule({documentId: 'doc-2', kind: 'preview.a4', configVersion: 1, revision: 1});
    expect(committed.at(-1)?.documentId).toBe('doc-2');

    // 渲染配置变更（如纸张/主题/公式模式变化）：取消待发计时器并立即提交
    scheduler.setComposing(false);
    scheduler.schedule({documentId: 'doc-2', kind: 'preview.a4', configVersion: 1, revision: 2});
    expect(clock.activeTimerCount).toBe(1);
    scheduler.schedule({documentId: 'doc-2', kind: 'preview.a4', configVersion: 2, revision: 3});
    expect(clock.activeTimerCount).toBe(0);
    expect(committed.at(-1)?.configVersion).toBe(2);
  });

  it('forget 与 reset 清理挂起计时器，不遗留悬空回调', () => {
    const clock = new FakeClock();
    const committed: PreviewActivationTarget[] = [];
    const scheduler = new PreviewActivationScheduler(
      clock,
      (target) => committed.push(target),
      300,
    );

    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 1});
    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 2});
    scheduler.forget('doc-1');
    clock.advance(500);
    expect(committed).toHaveLength(1);

    scheduler.schedule({documentId: 'doc-2', kind: 'preview.flow', configVersion: 1, revision: 1});
    scheduler.schedule({documentId: 'doc-2', kind: 'preview.flow', configVersion: 1, revision: 2});
    scheduler.reset();
    clock.advance(500);
    expect(committed).toHaveLength(2);
  });

  it('跨文档激活或 forget 活跃文档时主动复位 IME 组合标志，避免新文档编辑永久挂起', () => {
    const clock = new FakeClock();
    const committed: PreviewActivationTarget[] = [];
    const scheduler = new PreviewActivationScheduler(
      clock,
      (target) => committed.push(target),
      300,
    );

    scheduler.schedule({documentId: 'doc-1', kind: 'preview.flow', configVersion: 1, revision: 1});
    scheduler.setComposing(true);
    expect(scheduler.isComposing).toBe(true);

    // 未收到旧文档 compositionend 就切到 doc-2：激活 doc-2 并自动复位组合标志
    scheduler.schedule({documentId: 'doc-2', kind: 'preview.flow', configVersion: 1, revision: 1});
    expect(scheduler.isComposing).toBe(false);
    expect(committed.at(-1)?.documentId).toBe('doc-2');

    // 切文档后在 doc-2 的普通编辑必须按 300ms 尾沿窗口正常提交
    scheduler.schedule({documentId: 'doc-2', kind: 'preview.flow', configVersion: 1, revision: 2});
    clock.advance(300);
    expect(committed.at(-1)).toMatchObject({documentId: 'doc-2', revision: 2});

    // 关闭正在组合的活跃文档（forget）同样复位组合标志
    scheduler.setComposing(true);
    scheduler.forget('doc-2');
    expect(scheduler.isComposing).toBe(false);
  });

  it('Editor 在 IME 组合中途卸载或切换 sessionId 时主动回调 onComposition(false)', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const prevResizeObserver = globalThis.ResizeObserver;
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const calls: boolean[] = [];
    const onComposition = (active: boolean) => calls.push(active);

    try {
      act(() => {
        root.render(
          React.createElement(Editor, {
            sessionId: 'doc-1',
            value: 'hello',
            onChange: () => {},
            onComposition,
          }),
        );
      });
      const editorSurface = container.querySelector(
        '[role="textbox"][aria-label="Markdown 编辑器"]',
      )!;
      act(() => {
        editorSurface.dispatchEvent(new CompositionEvent('compositionstart', {bubbles: true}));
      });
      expect(calls).toEqual([true]);

      // 组合中途切换 sessionId 应主动释放组合态
      act(() => {
        root.render(
          React.createElement(Editor, {
            sessionId: 'doc-2',
            value: 'world',
            onChange: () => {},
            onComposition,
          }),
        );
      });
      expect(calls).toEqual([true, false]);

      // 再次进入组合态后直接卸载组件，也应释放组合态
      const nextEditorSurface = container.querySelector(
        '[role="textbox"][aria-label="Markdown 编辑器"]',
      )!;
      act(() => {
        nextEditorSurface.dispatchEvent(new CompositionEvent('compositionstart', {bubbles: true}));
      });
      expect(calls).toEqual([true, false, true]);

      act(() => {
        root.unmount();
      });
      expect(calls).toEqual([true, false, true, false]);
    } finally {
      container.remove();
      vi.unstubAllGlobals();
      if (prevResizeObserver === undefined) {
        delete (globalThis as {ResizeObserver?: unknown}).ResizeObserver;
      } else {
        globalThis.ResizeObserver = prevResizeObserver;
      }
    }
  });
});

const flushMicrotasks = async () => {
  for (let i = 0; i < 80; i++) await Promise.resolve();
};

describe('V1 PreviewRuntime 集成：防抖合并与配置/Tab 立即刷出', () => {
  it('连续编辑合并为单次前景任务提交，配置变更与切 Tab 立即提交', async () => {
    const clock = new FakeClock();
    const sessions = new DocumentSessions();
    const doc1 = createNewDocument('文档一');
    const doc2 = createNewDocument('文档二');
    sessions.open(doc1);
    sessions.open(doc2);
    sessions.activate(doc1.id);

    let workerSeq = 0;
    const foregroundRenders: Array<{documentId: string; kind: string; markdown: string}> = [];
    const createWorker = (generation: number): PreviewWorkerHandle => {
      const id = `stub-${++workerSeq}-${generation}`;
      let isStopped = false;
      let run: {execution: ExecutionIdentity; send: (message: unknown) => void} | undefined;
      const halt = () => {
        isStopped = true;
        if (run) {
          run.send({
            protocolVersion: 1,
            execution: run.execution,
            type: 'stop-ack',
            proof: 'terminated',
          });
        }
      };
      return {
        id,
        generation,
        cancellation: 'external',
        supportedKinds: ['preview.flow', 'preview.a4'],
        get stopped() {
          return isStopped;
        },
        start(
          task: TaskRequest,
          execution: ExecutionIdentity,
          receive: (message: unknown) => void,
          resources: ExecutionResources,
        ) {
          run = {execution, send: receive};
          resources.register('stub-job', 'port', 0, () => {
            run = undefined;
          });
          queueMicrotask(() => {
            if (!isStopped) {
              runMarkdownWorkerTask(
                {protocolVersion: 1, type: 'start', request: task, execution},
                receive,
              );
            }
          });
        },
        stop() {
          halt();
        },
        dispose() {
          halt();
        },
      };
    };

    const runtime = new PreviewRuntime(sessions, {
      clock,
      debounceMs: 300,
      createWorker,
      renderer: {
        async render({document: doc, kind, priority}) {
          if (priority === 'foreground') {
            foregroundRenders.push({documentId: doc.id, kind, markdown: doc.markdown});
          }
          return {html: `<p>${doc.markdown}</p>`, css: '', total: 0};
        },
      },
    });
    runtime.start();

    const updateDoc = (
      id: string,
      patch: (doc: ReturnType<typeof createNewDocument>) => ReturnType<typeof createNewDocument>,
    ) => {
      const current = sessions.read(id).document;
      const next = patch(current);
      sessions.update({...next, revision: current.revision + 1});
    };

    try {
      // 首次加载立即提交
      runtime.scheduleActivation(doc1.id, 'preview.flow');
      await flushMicrotasks();
      expect(foregroundRenders).toHaveLength(1);
      expect(runtime.view.state).toBe('ready');

      // 连续快速编辑正文两次 -> 窗口内不提交
      updateDoc(doc1.id, (d) => ({...d, markdown: '# 第一版'}));
      runtime.scheduleActivation(doc1.id, 'preview.flow');
      clock.advance(100);
      updateDoc(doc1.id, (d) => ({...d, markdown: '# 第二版'}));
      runtime.scheduleActivation(doc1.id, 'preview.flow');
      await flushMicrotasks();
      expect(foregroundRenders).toHaveLength(1);

      // 尾沿静默满 300ms -> 仅提交最新一版
      clock.advance(300);
      await flushMicrotasks();
      expect(foregroundRenders).toHaveLength(2);
      expect(foregroundRenders[1]?.markdown).toBe('# 第二版');

      // IME 组合期编辑不提交
      runtime.setComposing(true);
      updateDoc(doc1.id, (d) => ({...d, markdown: '# 组合中'}));
      runtime.scheduleActivation(doc1.id, 'preview.flow');
      clock.advance(1000);
      await flushMicrotasks();
      expect(foregroundRenders).toHaveLength(2);

      // 切换 Tab 立即提交
      sessions.activate(doc2.id);
      runtime.scheduleActivation(doc2.id, 'preview.flow');
      await flushMicrotasks();
      expect(foregroundRenders).toHaveLength(3);
      expect(foregroundRenders[2]?.documentId).toBe(doc2.id);

      // 更改纸张配置立即提交（不等待 300ms）
      runtime.setComposing(false);
      updateDoc(doc2.id, (d) => ({
        ...d,
        theme: {...d.theme, paperSize: 'B5'},
      }));
      runtime.scheduleActivation(doc2.id, 'preview.flow');
      await flushMicrotasks();
      expect(foregroundRenders).toHaveLength(4);
    } finally {
      runtime.stop();
    }
  });

  it('正文防抖落定后切 Tab 再切回命中同一缓存引用，零额外前景计算', async () => {
    const clock = new FakeClock();
    const sessions = new DocumentSessions();
    const doc1 = createNewDocument('文档一');
    const doc2 = createNewDocument('文档二');
    sessions.open(doc1);
    sessions.open(doc2);
    sessions.activate(doc1.id);

    let workerSeq = 0;
    const foregroundRenders: Array<{documentId: string; markdown: string}> = [];
    const createWorker = (generation: number): PreviewWorkerHandle => {
      const id = `stub-cache-${++workerSeq}-${generation}`;
      let isStopped = false;
      let run: {execution: ExecutionIdentity; send: (message: unknown) => void} | undefined;
      const halt = () => {
        isStopped = true;
        if (run) {
          run.send({
            protocolVersion: 1,
            execution: run.execution,
            type: 'stop-ack',
            proof: 'terminated',
          });
        }
      };
      return {
        id,
        generation,
        cancellation: 'external',
        supportedKinds: ['preview.flow', 'preview.a4'],
        get stopped() {
          return isStopped;
        },
        start(
          task: TaskRequest,
          execution: ExecutionIdentity,
          receive: (message: unknown) => void,
          resources: ExecutionResources,
        ) {
          run = {execution, send: receive};
          resources.register('stub-job', 'port', 0, () => {
            run = undefined;
          });
          queueMicrotask(() => {
            if (!isStopped) {
              runMarkdownWorkerTask(
                {protocolVersion: 1, type: 'start', request: task, execution},
                receive,
              );
            }
          });
        },
        stop() {
          halt();
        },
        dispose() {
          halt();
        },
      };
    };

    const runtime = new PreviewRuntime(sessions, {
      clock,
      debounceMs: 300,
      createWorker,
      renderer: {
        async render({document: doc, priority}) {
          if (priority === 'foreground') {
            foregroundRenders.push({documentId: doc.id, markdown: doc.markdown});
          }
          return {html: `<p>${doc.markdown}</p>`, css: '', total: 0};
        },
      },
    });
    runtime.start();

    try {
      // 首次激活 doc1
      runtime.scheduleActivation(doc1.id, 'preview.flow');
      await flushMicrotasks();
      const initialRef = runtime.view.referenceId;
      const initialHash = runtime.view.mdHash;
      expect(foregroundRenders).toHaveLength(1);

      // 编辑 doc1 并等待 300ms 尾沿防抖落定
      const current = sessions.read(doc1.id).document;
      sessions.update({
        ...current,
        markdown: `${current.markdown}\nADRAFT_ALPHA`,
        revision: current.revision + 1,
      });
      runtime.scheduleActivation(doc1.id, 'preview.flow');
      await flushMicrotasks();
      // 防抖窗口内视图仍停在旧缓存（与 stale-ready 根因一致）
      expect(runtime.view.referenceId).toBe(initialRef);
      expect(runtime.view.mdHash).toBe(initialHash);

      clock.advance(300);
      await flushMicrotasks();
      expect(foregroundRenders).toHaveLength(2);
      const editedRef = runtime.view.referenceId;
      const editedHash = runtime.view.mdHash;
      expect(editedRef).not.toBe(initialRef);
      expect(editedHash).not.toBe(initialHash);

      // 切到 doc2 渲染
      sessions.activate(doc2.id);
      runtime.scheduleActivation(doc2.id, 'preview.flow');
      await flushMicrotasks();
      expect(foregroundRenders).toHaveLength(3);

      // 切回 doc1：直接命中 editedRef 缓存，零额外前景计算
      sessions.activate(doc1.id);
      runtime.scheduleActivation(doc1.id, 'preview.flow');
      await flushMicrotasks();
      expect(runtime.view.state).toBe('ready');
      expect(runtime.view.referenceId).toBe(editedRef);
      expect(runtime.view.mdHash).toBe(editedHash);
      expect(foregroundRenders).toHaveLength(3);
    } finally {
      runtime.stop();
    }
  });
});

describe('V2 引擎单次语法解析复用：等价性与解析次数验证', () => {
  const RICH_BOM_MARKDOWN = [
    '\ufeff---',
    'title: V2 等价性文档',
    '---',
    '',
    '# 标题一',
    '',
    '行内公式 $a + b = c$ 与作者标签 <span id="目标">锚点</span>，以及 [跳转](#目标)。',
    '',
    '$$',
    'E = mc^2',
    '$$',
    '',
    '- [x] 已完成任务',
    '- [ ] 未完成任务',
    '',
    '| 列1 | 列2 |',
    '| --- | --- |',
    '| A | B |',
    '',
    '```ts',
    'const x = 1;',
    '```',
    '',
    '---pagebreak---',
    '',
    '第二页正文',
  ].join('\n');

  it('mathExpressionsFromTree 与 mathExpressions 在含 BOM 文档上坐标完全一致', () => {
    const tree = parseMarkdownSyntax(RICH_BOM_MARKDOWN);
    expect(mathExpressionsFromTree(tree, true)).toEqual(mathExpressions(RICH_BOM_MARKDOWN, true));
  });

  it('parseMarkdownDocument 复用 parsedTree 与直接传文本产出逐字节等价 HTML 与诊断', () => {
    const direct = parseMarkdownDocument(RICH_BOM_MARKDOWN, {
      mathMode: 'mathml',
      mathSemantics: true,
    });
    const reused = parseMarkdownDocument(RICH_BOM_MARKDOWN, {
      mathMode: 'mathml',
      mathSemantics: true,
      parsedTree: parseMarkdownSyntax(RICH_BOM_MARKDOWN),
    });

    expect(reused.html).toBe(direct.html);
    expect(reused.diagnostics).toEqual(direct.diagnostics);
    // 验证 BOM 偏移正确，作者 HTML 源行与公式 offset 均存在
    expect(reused.html).toContain('data-mf-author-html="true"');
    expect(reused.html).toContain('data-mf-math-id="math-');
  });

  it('renderDocument 对含公式文档仅执行一次 parseMarkdownSyntax 全文解析', async () => {
    const prevMathJax = (window as {MathJax?: unknown}).MathJax;
    const startup = {
      promise: Promise.resolve(),
      input: [{name: 'TeX', compile: () => {}}],
      document: {convert: () => {}},
      getInputJax: () => [{name: 'TeX', compile: () => {}}],
      getDocument: () => ({convert: () => {}}),
      makeMethods: () => {},
    };
    (window as {MathJax?: unknown}).MathJax = {
      startup,
      tex2mmlPromise: async (tex: string) => `<math><mi>${tex}</mi></math>`,
      tex2svgPromise: async (tex: string) => `<svg><text>${tex}</text></svg>`,
    };
    const spy = vi.spyOn(engineParseMarkdown, 'parseMarkdownSyntax');
    try {
      const artifact = await renderDocument(RICH_BOM_MARKDOWN, 'mathml', undefined, {
        retainMathML: true,
      });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(artifact.html).toContain('标题一');
      expect(artifact.html).toContain('mf-page-break');
      expect(artifact.html).toContain('<math>');
    } finally {
      spy.mockRestore();
      if (prevMathJax === undefined) delete (window as {MathJax?: unknown}).MathJax;
      else (window as {MathJax?: unknown}).MathJax = prevMathJax;
    }
  });
});

import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it, vi} from 'vitest';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {
  PreviewRuntime,
  PreviewWorkerRuntime,
  type PreviewRenderRequest,
  type PreviewRendererPort,
  type PreviewTelemetryPort,
  type PreviewWorkerHandle,
} from '../../src/application/rendering';
import {DocumentSessions} from '../../src/application/sessions/documentSessions';
import type {
  ExecutionIdentity,
  ExecutionResources,
  TaskRequest,
} from '../../src/application/tasks/contracts';
import {runMarkdownWorkerTask} from '../../src/application/tasks/markdownWorkerTask';
import {DocumentFileContexts} from '../../src/application/workspace/documentFileContext';
import {createSharedEnginePorts} from '../../src/platform/enginePorts';
import {createWorkbenchPreviewRuntime} from '../../src/platform/rendering';
import {nativeDiskPorts} from '../../src/platform/tauri/filePorts';
import {webEnginePorts} from '../../src/platform/web/enginePorts';
import {WorkspaceResourceSets} from '../../src/platform/workspaceResourceSets';
import {FakeClock, request} from './task-fixtures';

class HeadlessWorkerHandle implements PreviewWorkerHandle {
  private static seq = 0;
  readonly id = 'headless-worker-' + ++HeadlessWorkerHandle.seq;
  readonly cancellation = 'external' as const;
  readonly supportedKinds = ['preview.flow', 'preview.a4'] as const;
  stopped = false;
  private run: {execution: ExecutionIdentity; send: (value: unknown) => void} | undefined;

  constructor(
    readonly generation = 1,
    private readonly onStart?: (docId: string, kind: string) => void,
  ) {}

  start(
    task: TaskRequest,
    execution: ExecutionIdentity,
    receive: (message: unknown) => void,
    resources: ExecutionResources,
  ): void {
    this.run = {execution, send: receive};
    resources.register('headless-job', 'port', 0, () => {
      this.run = undefined;
    });
    this.onStart?.(task.document.id, task.kind);
    queueMicrotask(() => {
      if (!this.stopped)
        runMarkdownWorkerTask(
          {protocolVersion: 1, type: 'start', request: task, execution},
          receive,
        );
    });
  }

  stop(): void {
    this.stopped = true;
    if (this.run) {
      this.run.send({
        protocolVersion: 1,
        type: 'stop-ack',
        proof: 'terminated',
        execution: this.run.execution,
      });
    }
  }

  dispose(): void {
    this.stop();
  }
}

const flush = async () => {
  for (let i = 0; i < 120; i++) await Promise.resolve();
};

describe('共享渲染层边界与解耦', () => {
  it('src/application/rendering 保持严格纯层：禁 React、DOM、平台层与 console', () => {
    const file = 'src/application/rendering/previewRuntime.ts';
    expect(checkModuleSource(file, "import React from 'react';")).not.toEqual([]);
    expect(checkModuleSource(file, 'document.createElement("div")')).not.toEqual([]);
    expect(checkModuleSource(file, 'window.location')).not.toEqual([]);
    expect(checkModuleSource(file, "import '../../platform/web/capture';")).not.toEqual([]);
    expect(checkModuleSource(file, "import '../../platform/tauri/filePorts';")).not.toEqual([]);
    expect(checkModuleSource(file, "import '../../components/preview/PagedPreview';")).not.toEqual(
      [],
    );
    expect(checkModuleSource(file, "console.error('boom');")).not.toEqual([]);
    expect(
      checkModuleSource(
        file,
        "import {MemoryPreviewCache} from '../previewCache/memoryPreviewCache';",
      ),
    ).toEqual([]);
  });

  it('预览表现层与 App 壳不再直接依赖 platform/web 渲染实现', () => {
    const root = process.cwd();
    for (const rel of [
      'src/components/preview/ReadingPreview.tsx',
      'src/components/preview/PagedPreview.tsx',
      'src/presentation/workbench/usePositionTriggers.ts',
      'src/App.tsx',
    ]) {
      const source = readFileSync(resolve(root, rel), 'utf8');
      expect(source).not.toContain('platform/web/workbenchPreviewRuntime');
      expect(source).not.toContain('platform/web/enginePorts');
    }
  });
});

describe('PreviewRuntime 通过可注入端口跨平台运行（无 Web Worker / 无 DOM 全局）', () => {
  it('支持流式与 A4 渲染、缓存命中、资源状态去重与失败去重', async () => {
    const sessions = new DocumentSessions();
    sessions.open({...request('a', 'A').document, markdown: '# Alpha'});
    sessions.open({...request('b', 'B').document, markdown: '# Beta'});

    const starts: {docId: string; kind: string}[] = [];
    const renderCalls: PreviewRenderRequest[] = [];
    let resourceState: 'pending' | 'ok' = 'pending';
    let shouldFail = false;

    const renderer: PreviewRendererPort = {
      async render(req) {
        renderCalls.push(req);
        if (shouldFail) throw new Error('renderer-boom');
        if (req.kind === 'preview.a4') {
          return {
            html: '<div class="pagedjs_pages">' + req.document.markdown + '</div>',
            css: '.pagedjs_page{}',
            total: 3,
            resourceReport: {pending: [], unavailable: []},
          };
        }
        return {
          html: '<p>' + req.document.markdown + '</p>',
          css: '',
          total: 0,
          resourceReport:
            resourceState === 'pending'
              ? {pending: ['img/a.png'], unavailable: [{source: 'img/bad.png', reason: 'missing'}]}
              : {pending: [], unavailable: []},
        };
      },
    };

    const resourceEvents: {result?: 'ok'; source?: string}[] = [];
    const failureEvents: string[] = [];
    const telemetry: PreviewTelemetryPort = {
      reportResourceStatus: (event) => resourceEvents.push(event),
      reportPreviewFailure: (locator) => failureEvents.push(locator),
    };

    const runtime = new PreviewRuntime(sessions, {
      clock: new FakeClock(),
      createWorker: (generation) =>
        new HeadlessWorkerHandle(generation, (docId, kind) => starts.push({docId, kind})),
      renderer,
      telemetry,
    });

    runtime.start();
    expect(runtime.worker).toBeInstanceOf(PreviewWorkerRuntime);

    // 流式渲染 + 资源状态上报。
    runtime.activate('A', 'preview.flow');
    await flush();
    expect(runtime.view.state).toBe('ready');
    expect(runtime.view.rendered?.html).toBe('<p># Alpha</p>');
    expect(resourceEvents).toEqual([
      {source: 'img/a.png:pending'},
      {source: 'img/bad.png:missing'},
    ]);

    // 切到 A4 分页：独立产物且页数正确，并可回报溢出。
    runtime.activate('A', 'preview.a4');
    await flush();
    expect(runtime.view.state).toBe('ready');
    expect(runtime.view.rendered?.total).toBe(3);
    expect(resourceEvents.at(-1)).toEqual({result: 'ok'});
    runtime.reportOverflow([2]);
    expect(runtime.view.overflowPages).toEqual([2]);

    // 切回流式：直接命中缓存，不重复启动 worker 或 renderer，溢出清空。
    const startCount = starts.length;
    const renderCount = renderCalls.length;
    runtime.activate('A', 'preview.flow');
    expect(runtime.view.state).toBe('ready');
    expect(runtime.view.overflowPages).toBeUndefined();
    expect(starts.length).toBe(startCount);
    expect(renderCalls.length).toBe(renderCount);

    // 渲染失败上报去重，成功后恢复可再次上报。
    shouldFail = true;
    runtime.activate('B', 'preview.flow');
    await flush();
    expect(runtime.view.state).toBe('error');
    expect(failureEvents).toHaveLength(1);
    expect(failureEvents[0]).toContain('renderer-boom');

    // 文档 B 再次失败相同原因：去重不重复记日志。
    const docB = sessions.read('B').document;
    sessions.update({...docB, revision: docB.revision + 1, markdown: '# Beta 2'});
    runtime.activate('B', 'preview.flow');
    await flush();
    expect(failureEvents).toHaveLength(1);

    // 恢复成功后清除失败键。
    shouldFail = false;
    resourceState = 'ok';
    const docB2 = sessions.read('B').document;
    sessions.update({...docB2, revision: docB2.revision + 1, markdown: '# Beta 3'});
    runtime.activate('B', 'preview.flow');
    await flush();
    expect(runtime.view.state).toBe('ready');

    runtime.stop();
    expect(runtime.running).toBe(false);
  });
});

describe('Web 与原生组合根共用同一渲染内核与运行时壳', () => {
  it('Native 与 Web 运行时均为 PreviewRuntime 实例并共享同源引擎端口契约', () => {
    const sessions = new DocumentSessions();
    const contexts = new DocumentFileContexts();
    const nativeResources = new WorkspaceResourceSets(contexts, nativeDiskPorts);
    const nativeRuntime = createWorkbenchPreviewRuntime(sessions, {
      resourceSets: (id) => nativeResources.for(id),
    });
    const webRuntime = createWorkbenchPreviewRuntime(sessions);

    expect(nativeRuntime).toBeInstanceOf(PreviewRuntime);
    expect(webRuntime).toBeInstanceOf(PreviewRuntime);

    const webPorts = webEnginePorts();
    const sharedPorts = createSharedEnginePorts();
    expect(Object.keys(sharedPorts).sort()).toEqual(Object.keys(webPorts).sort());
    expect(sharedPorts.scheduler).toBe(webPorts.scheduler);
  });

  it('宿主端口覆写仅作用于该宿主实例，不污染默认共享端口', async () => {
    const customEnsureMathJax = vi.fn(async () => {});
    const ports = createSharedEnginePorts({ensureMathJax: customEnsureMathJax});
    await ports.ensureMathJax();
    expect(customEnsureMathJax).toHaveBeenCalledTimes(1);
    expect(webEnginePorts().ensureMathJax).not.toBe(customEnsureMathJax);
  });
});

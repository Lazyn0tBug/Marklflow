import {paginateDocument, renderDocument, ResourceSet} from '@marklflow/engine';
import {
  PreviewRuntime,
  type PreviewRendererPort,
  type PreviewRuntimePorts,
  type PreviewTelemetryPort,
  type PreviewWorkerFactory,
} from '../application/rendering';
import type {DocumentSessions} from '../application/sessions/documentSessions';
import type {TaskClock} from '../application/tasks/contracts';
import {reportEvent} from './capture';
import {MarkdownWorkerAdapter} from './web/markdownWorkerAdapter';

export {createSharedEnginePorts, installSharedEnginePorts} from './enginePorts';

/** **按文档给会话资产集** ✓：绑定在 ⇒⇒ 集合在；未绑定 ⇒⇒ 集合读取端口为空 ⇒⇒ 相对引用记为待处理 ✓。 */
export type ResourceSetProvider = (documentId: string) => ResourceSet | undefined;

/** **宿主通用计时器** ✓（Web 与 Tauri WebView 均可用，测试与无头宿主可覆写 ✓）。 */
export function createHostPreviewClock(): TaskClock {
  return {
    now: () => performance.now(),
    schedule: (ms, callback) => {
      const timer = setTimeout(callback, ms);
      return () => clearTimeout(timer);
    },
  };
}

/** **共享引擎渲染管线适配器（Web 与原生共用）** ✓：统一执行流式渲染、资产组织与 A4 分页 ✓。 */
export function createEnginePreviewRenderer(
  resourceSets?: ResourceSetProvider,
): PreviewRendererPort {
  return {
    async render({document: doc, kind, priority, signal}) {
      const resources = resourceSets?.(doc.id);
      const result =
        kind === 'preview.a4'
          ? await paginateDocument(doc, signal, {priority}, resources)
          : await renderDocument(doc.markdown, doc.options.mathMode, signal, {
              priority,
              mermaidTheme: doc.theme.mermaidTheme,
            });
      // **预览不因资源级错误拒绝整档** ✓：诊断随 html 出（横幅 + 原位占位 ✓）
      // ⇒⇒ 用户看到什么就有什么 ✓；交付边界的判定在导出链路自己手里 ✓ ⇒⇒④。
      const html =
        kind === 'preview.a4'
          ? result.html
          : (
              await (resources ?? new ResourceSet(undefined)).organize(result.html, {
                docAssets: doc.assets ?? [],
                remote: true,
              })
            ).html;
      return {
        html,
        css: 'css' in result ? result.css : '',
        total: 'total' in result ? result.total : 0,
        diagnosticCount: 'diagnostics' in result ? result.diagnostics.length : 0,
        diagnostics: 'diagnostics' in result ? result.diagnostics : [],
        resourceReport: resources?.latest,
      };
    },
  };
}

/** **共享默认预览渲染器** ✓：供审查看板自检等场景复用，避免表现层直调引擎渲染入口 ✓。 */
export const defaultPreviewRenderer: PreviewRendererPort = createEnginePreviewRenderer();

/** **共享遥测适配器** ✓：经 `reportEvent` 自动路由至桌面原生日志或浏览器通道 ✓。 */
export function createPlatformPreviewTelemetry(): PreviewTelemetryPort {
  return {
    reportResourceStatus(input) {
      void reportEvent({kind: 'resource_status', ...input});
    },
    reportPreviewFailure(locator) {
      void reportEvent({kind: 'page_error', errorCategory: 'preview-failed', source: locator});
    },
  };
}

export interface SharedPreviewRuntimeOptions {
  readonly resourceSets?: ResourceSetProvider | undefined;
  readonly clock?: TaskClock | undefined;
  readonly createWorker?: PreviewWorkerFactory | undefined;
  readonly renderer?: PreviewRendererPort | undefined;
  readonly telemetry?: PreviewTelemetryPort | undefined;
  readonly debounceMs?: number | undefined;
}

/** **组装共享预览运行时端口** ✓：Web 与原生共用同一渲染引擎与编排，差异仅由可选端口覆写表达 ✓。 */
export function createSharedPreviewRuntimePorts(
  options: SharedPreviewRuntimeOptions = {},
): PreviewRuntimePorts {
  return {
    clock: options.clock ?? createHostPreviewClock(),
    createWorker: options.createWorker ?? ((generation) => new MarkdownWorkerAdapter(generation)),
    renderer: options.renderer ?? createEnginePreviewRenderer(options.resourceSets),
    telemetry: options.telemetry ?? createPlatformPreviewTelemetry(),
    ...(options.debounceMs !== undefined ? {debounceMs: options.debounceMs} : {}),
  };
}

/** **工作台共享预览运行时入口** ✓：Web 与桌面原生统一走此工厂创建 `PreviewRuntime` ✓。 */
export function createWorkbenchPreviewRuntime(
  sessions: DocumentSessions,
  options: SharedPreviewRuntimeOptions = {},
): PreviewRuntime {
  return new PreviewRuntime(sessions, createSharedPreviewRuntimePorts(options));
}

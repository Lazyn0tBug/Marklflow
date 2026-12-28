import {z} from 'zod';
import type {DiagramEngineAdapter, DiagramRenderContext} from '@marklflow/engine';
import {setHostDiagramAdapters} from '../diagrams';
import {invokeNative} from './invokeNative';
import {readRuntimePrefs, type NativeDiagramPrefs} from './runtime';

/**
 * **桌面原生图形工具受控适配器（PlantUML / Graphviz）** ✓（`native-executor-ports.md` §4 ✓）。
 *
 * - 只经 Tauri 受保护命令 `render_native_diagram` 传递图形源码与接收原始 SVG；
 * - PlantUML 复用引擎 `context.plantUmlSkinparams` 注入四档图形色组；
 * - 安全净化（`sanitizeDocumentHtml`）与深色 WCAG 对比度自适应（`adaptDarkDiagramSvgContrast`）
 *   统一在引擎 `renderDocument` 中执行（单一事实源，不在 Rust 重复色板逻辑 ✓）。
 */

const nativeDiagramEngineSchema = z.enum(['plantuml', 'graphviz']);
export type NativeDiagramEngine = z.infer<typeof nativeDiagramEngineSchema>;

const nativeDiagramOutputSchema = z
  .object({
    ok: z.boolean(),
    svg: z.string().optional(),
    reason: z.string().optional(),
    detail: z.string().optional(),
  })
  .strict();
export type NativeDiagramOutput = z.infer<typeof nativeDiagramOutputSchema>;

export type NativeDiagramInvoker = (
  engine: NativeDiagramEngine,
  source: string,
) => Promise<NativeDiagramOutput>;

/** 将引擎派生的 PlantUML skinparam 指令注入源码开头（保留 `@start...` / `@end...` 结构）。 */
export function injectPlantUmlSkinparams(source: string, skinparams: readonly string[]): string {
  const trimmed = source.trim();
  if (!trimmed || skinparams.length === 0) return source;
  const block = skinparams.join('\n');
  const startMatch = /^([ \t]*@start[a-z0-9_-]*[^\r\n]*)(\r?\n|$)/i.exec(source);
  if (startMatch) {
    const header = startMatch[1] ?? '@startuml';
    const eol = startMatch[2] || '\n';
    const rest = source.slice(startMatch[0].length);
    return `${header}${eol}${block}\n${rest}`;
  }
  return `@startuml\n${block}\n${source}\n@enduml`;
}

/** 将原生命令返回的结构化诊断码转为简明可读提示。 */
export function formatNativeDiagramDiagnostic(
  engine: NativeDiagramEngine,
  reason: string | undefined,
  detail: string | undefined,
): string {
  const name = engine === 'plantuml' ? 'PlantUML' : 'Graphviz';
  const suffix = detail?.trim() ? `（${detail.trim()}）` : '';
  switch (reason) {
    case 'disabled':
      return `本机 ${name} 渲染未在 conf/markflow.toml 启用`;
    case 'not-configured':
      return `未在 conf/markflow.toml 配置本机 ${name} 可执行文件路径`;
    case 'invalid-binary':
      return `本机 ${name} 路径无效或不可访问${suffix}`;
    case 'empty-source':
      return `${name} 图形源码为空`;
    case 'source-too-large':
      return `${name} 图形源码超过 256 KiB 上限`;
    case 'output-too-large':
      return `${name} 渲染出的 SVG 超过 4 MiB 上限`;
    case 'timeout':
      return `本机 ${name} 渲染超时${suffix}`;
    case 'invalid-svg':
      return `本机 ${name} 未返回有效的 SVG 内容${suffix}`;
    default:
      return `本机 ${name} 渲染失败${suffix}`;
  }
}

/** 调用桌面受保护命令 `render_native_diagram` 并校验响应载荷。 */
async function renderNativeDiagram(
  engine: NativeDiagramEngine,
  source: string,
): Promise<NativeDiagramOutput> {
  if (typeof window === 'undefined') {
    return {ok: false, reason: 'disabled', detail: 'non-browser environment'};
  }
  const {isTauri} = await import('@tauri-apps/api/core');
  if (!isTauri()) {
    return {ok: false, reason: 'disabled', detail: 'desktop runtime unavailable'};
  }
  return invokeNative(
    'render_native_diagram',
    {request: {engine, source}},
    {
      decode: (raw) => nativeDiagramOutputSchema.parse(raw),
      mapNativeFailure: false,
    },
  );
}

function throwIfContextAborted(context: DiagramRenderContext): void {
  if (context.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

/** 按运行期布尔能力表构造桌面原生图形适配器列表（支持测试注入 invoker）。 */
export function createNativeDiagramAdapters(
  prefs: NativeDiagramPrefs,
  invoker: NativeDiagramInvoker = renderNativeDiagram,
): readonly DiagramEngineAdapter[] {
  if (!prefs.enabled) return [];
  const adapters: DiagramEngineAdapter[] = [];

  if (prefs.plantuml) {
    adapters.push({
      id: 'plantuml',
      label: 'PlantUML (本机)',
      fences: ['plantuml', 'puml'],
      async render(code, context) {
        throwIfContextAborted(context);
        const prepared = injectPlantUmlSkinparams(code, context.plantUmlSkinparams);
        const result = await invoker('plantuml', prepared);
        throwIfContextAborted(context);
        if (!result.ok || !result.svg) {
          throw new Error(formatNativeDiagramDiagnostic('plantuml', result.reason, result.detail));
        }
        return result.svg;
      },
    });
  }

  if (prefs.graphviz) {
    adapters.push({
      id: 'graphviz',
      label: 'Graphviz (本机)',
      fences: ['dot', 'graphviz'],
      async render(code, context) {
        throwIfContextAborted(context);
        const result = await invoker('graphviz', code);
        throwIfContextAborted(context);
        if (!result.ok || !result.svg) {
          throw new Error(formatNativeDiagramDiagnostic('graphviz', result.reason, result.detail));
        }
        return result.svg;
      },
    });
  }

  return adapters;
}

/** 读取桌面运行期配置并装配已启用的本机图形适配器；Web 端或未启用时保持空表并返回 `false`。 */
export async function installNativeDiagramAdapters(
  readPrefs: () => Promise<
    {readonly nativeDiagrams?: NativeDiagramPrefs} | undefined
  > = readRuntimePrefs,
  invoker: NativeDiagramInvoker = renderNativeDiagram,
): Promise<boolean> {
  const prefs = await readPrefs();
  const diagramPrefs = prefs?.nativeDiagrams;
  if (!diagramPrefs?.enabled) {
    setHostDiagramAdapters([]);
    return false;
  }
  const adapters = createNativeDiagramAdapters(diagramPrefs, invoker);
  setHostDiagramAdapters(adapters);
  return adapters.length > 0;
}

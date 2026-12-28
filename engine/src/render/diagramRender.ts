import type {DomScheduling} from './domScheduling';
import {enginePorts} from '../export/enginePorts';
import {
  diagramThemeToPlantUmlSkinparams,
  normalizeDiagramTheme,
  resolveDiagramPalette,
  type DiagramEngineId,
  type DiagramThemeId,
  type DiagramThemePalette,
} from '../model/diagramThemes';
import {renderDotToSVG} from './graphvizRender';
import {renderMermaidDiagram} from './mermaidRender';
import {sanitizeDocumentHtml} from './htmlPolicy';

/**
 * **跨引擎图形渲染上下文** ✓：向 Mermaid、Graphviz、PlantUML 或自定义图形引擎
 * 统一传递四档图形观感、跨引擎色组与 PlantUML skinparam 映射 ✓。
 */
export interface DiagramRenderContext extends DomScheduling {
  readonly diagramTheme: DiagramThemeId;
  readonly palette: DiagramThemePalette;
  readonly plantUmlSkinparams: readonly string[];
}

/**
 * **图形引擎适配器契约** ✓：新增 PlantUML 或其他图形语言只需实现本接口并注入注册表，
 * 无需修改文档渲染主链路或主题词表 ✓。
 */
export interface DiagramEngineAdapter {
  readonly id: DiagramEngineId | (string & {});
  readonly label: string;
  readonly fences: readonly string[];
  render(code: string, context: DiagramRenderContext): Promise<string>;
}

export interface DiagramRendererRegistry {
  resolveFence(lang: string): DiagramEngineAdapter | undefined;
  resolveEngine(id: string): DiagramEngineAdapter | undefined;
  list(): readonly DiagramEngineAdapter[];
}

export function createDiagramRenderContext(
  theme: DiagramThemeId | undefined,
  scheduling: DomScheduling = {},
): DiagramRenderContext {
  const diagramTheme = normalizeDiagramTheme(theme);
  return {
    ...scheduling,
    diagramTheme,
    palette: resolveDiagramPalette(diagramTheme),
    plantUmlSkinparams: diagramThemeToPlantUmlSkinparams(diagramTheme),
  };
}

/** Existing limited DOT renderer; no new Graphviz implementation. */
export function renderDotDiagram(
  code: string,
  options: DomScheduling & {diagramTheme?: DiagramThemeId} = {},
): Promise<string> {
  return enginePorts().scheduler.step(
    options.priority ?? 'foreground',
    'engine',
    options.signal ?? new AbortController().signal,
    () => sanitizeDocumentHtml(renderDotToSVG(code, options.diagramTheme)),
  );
}

/** **内置图形引擎适配器（Mermaid 与 Graphviz DOT）** ✓。 */
export function createBuiltInDiagramAdapters(): readonly DiagramEngineAdapter[] {
  return [
    {
      id: 'mermaid',
      label: 'Mermaid',
      fences: ['mermaid'],
      render: (code, context) => renderMermaidDiagram(code, context.diagramTheme, context),
    },
    {
      id: 'graphviz',
      label: 'Graphviz',
      fences: ['dot', 'graphviz'],
      render: (code, context) =>
        renderDotDiagram(code, {...context, diagramTheme: context.diagramTheme}),
    },
  ];
}

/**
 * **图形引擎注册表** ✓：按围栏语言名与引擎 ID 解析适配器；
 * `extraAdapters` 可扩展 PlantUML（`plantuml` / `puml`）或其他自定义图形引擎 ✓。
 */
export function createDiagramRegistry(
  extraAdapters: readonly DiagramEngineAdapter[] = [],
): DiagramRendererRegistry {
  const byId = new Map<string, DiagramEngineAdapter>();
  const byFence = new Map<string, DiagramEngineAdapter>();

  for (const adapter of [...createBuiltInDiagramAdapters(), ...extraAdapters]) {
    const normalizedId = adapter.id.trim().toLowerCase();
    byId.set(normalizedId, adapter);
    for (const fence of adapter.fences) {
      byFence.set(fence.trim().toLowerCase(), adapter);
    }
  }

  return {
    resolveFence(lang: string) {
      return byFence.get(lang.trim().toLowerCase());
    },
    resolveEngine(id: string) {
      return byId.get(id.trim().toLowerCase());
    },
    list() {
      return [...byId.values()];
    },
  };
}

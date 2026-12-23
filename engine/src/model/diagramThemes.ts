/**
 * 图形（Diagram）观感词表与跨引擎映射色板（三角色文档呈现模型）✓：
 *
 * **独立叶子模块（零外部导入）**：同时被 `themeSchema.ts`、`document.ts`、`mermaidRender.ts`、
 * `graphvizRender.ts`、`diagramRender.ts`、`documentRenderer.ts` 与设置面板 UI 消费，
 * 与 `paperSizes.ts` / `paperThemes.ts` / `codeThemes.ts` / `formulaThemes.ts` 同构 ✓。
 *
 * 面向 Mermaid、Graphviz、PlantUML 及未来扩展图形引擎提供统一四档观感词表与跨引擎色板映射 ✓。
 */

/** **已知图形引擎标识** ✓：图形呈现模型不绑死于单一引擎，可随渲染适配器扩展 ✓。 */
export const DIAGRAM_ENGINE_IDS = ['mermaid', 'graphviz', 'plantuml'] as const;

export type DiagramEngineId = (typeof DIAGRAM_ENGINE_IDS)[number];

export const DIAGRAM_ENGINE_LABELS: Readonly<Record<DiagramEngineId, string>> = {
  mermaid: 'Mermaid',
  graphviz: 'Graphviz',
  plantuml: 'PlantUML',
};

/** **受支持的图形观感 ID** ✓：与文档纸面自由组合，由 Mermaid / Graphviz / PlantUML 等图形引擎共享映射 ✓。 */
export const DIAGRAM_THEME_IDS = ['default', 'neutral', 'forest', 'dark'] as const;

export type DiagramThemeId = (typeof DIAGRAM_THEME_IDS)[number];

export const DEFAULT_DIAGRAM_THEME: DiagramThemeId = 'default';

export interface DiagramThemeOption {
  readonly id: DiagramThemeId;
  readonly label: string;
}

export const DIAGRAM_THEME_OPTIONS: readonly DiagramThemeOption[] = [
  {id: 'default', label: '默认'},
  {id: 'neutral', label: '中性灰'},
  {id: 'forest', label: '森林绿'},
  {id: 'dark', label: '深色'},
];

/** **跨图形引擎可映射色组** ✓：含节点主/副文字色，确保深色节点在导出与预览中保持可读对比度 ✓。 */
export interface DiagramThemePalette {
  readonly nodeFill: string;
  readonly nodeEdge: string;
  readonly nodeInk: string;
  readonly nodeSubInk: string;
  readonly edgeStroke: string;
  readonly labelInk: string;
  readonly labelBg: string;
}

export const DIAGRAM_THEME_PALETTES: Readonly<Record<DiagramThemeId, DiagramThemePalette>> = {
  default: {
    nodeFill: '#f0fdfa',
    nodeEdge: '#0d9488',
    nodeInk: '#0f172a',
    nodeSubInk: '#475569',
    edgeStroke: '#0d9488',
    labelInk: '#475569',
    labelBg: '#ffffff',
  },
  neutral: {
    nodeFill: '#f5f5f5',
    nodeEdge: '#737373',
    nodeInk: '#171717',
    nodeSubInk: '#525252',
    edgeStroke: '#737373',
    labelInk: '#404040',
    labelBg: '#ffffff',
  },
  forest: {
    nodeFill: '#ecfdf5',
    nodeEdge: '#047857',
    nodeInk: '#064e3b',
    nodeSubInk: '#065f46',
    edgeStroke: '#047857',
    labelInk: '#064e3b',
    labelBg: '#ffffff',
  },
  dark: {
    nodeFill: '#1f2937',
    nodeEdge: '#9ca3af',
    nodeInk: '#f9fafb',
    nodeSubInk: '#d1d5db',
    edgeStroke: '#9ca3af',
    labelInk: '#e5e7eb',
    labelBg: '#111827',
  },
};

/** **图形观感归一化** ✓：缺省或未识别值安全回落至 `'default'` ✓。 */
export function normalizeDiagramTheme(theme: string | undefined): DiagramThemeId {
  return (DIAGRAM_THEME_IDS as readonly string[]).includes(theme ?? '')
    ? (theme as DiagramThemeId)
    : DEFAULT_DIAGRAM_THEME;
}

/** **按观感 ID 解析跨引擎色组** ✓：未识别值回落至 `'default'` 色组 ✓。 */
export function resolveDiagramPalette(theme: string | undefined): DiagramThemePalette {
  return DIAGRAM_THEME_PALETTES[normalizeDiagramTheme(theme)];
}

/**
 * **PlantUML 皮肤参数映射** ✓：将跨引擎色组投影为标准 PlantUML `skinparam` 指令，
 * 供 PlantUML 渲染适配器离线复用同一套四档图形观感 ✓。
 */
export function diagramThemeToPlantUmlSkinparams(theme: string | undefined): readonly string[] {
  const palette = resolveDiagramPalette(theme);
  return [
    'skinparam backgroundColor transparent',
    `skinparam defaultFontColor ${palette.nodeInk}`,
    `skinparam arrowColor ${palette.edgeStroke}`,
    `skinparam arrowFontColor ${palette.labelInk}`,
    `skinparam classBackgroundColor ${palette.nodeFill}`,
    `skinparam classBorderColor ${palette.nodeEdge}`,
    `skinparam classFontColor ${palette.nodeInk}`,
    `skinparam componentBackgroundColor ${palette.nodeFill}`,
    `skinparam componentBorderColor ${palette.nodeEdge}`,
    `skinparam activityBackgroundColor ${palette.nodeFill}`,
    `skinparam activityBorderColor ${palette.nodeEdge}`,
    `skinparam stateBackgroundColor ${palette.nodeFill}`,
    `skinparam stateBorderColor ${palette.nodeEdge}`,
    `skinparam participantBackgroundColor ${palette.nodeFill}`,
    `skinparam participantBorderColor ${palette.nodeEdge}`,
    `skinparam sequenceLifeLineBorderColor ${palette.edgeStroke}`,
    `skinparam noteBackgroundColor ${palette.labelBg}`,
    `skinparam noteBorderColor ${palette.nodeEdge}`,
    `skinparam noteFontColor ${palette.labelInk}`,
  ];
}

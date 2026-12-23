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

/** **深色图形卡片默认画布底色** ✓：与 `document.css` 中 `.mf-diagram-dark` 背景保持同一语义基准 ✓。 */
export const DARK_DIAGRAM_CANVAS_BG = '#141923';

const NAMED_SVG_COLORS: Readonly<Record<string, readonly [number, number, number]>> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  darkgray: [169, 169, 169],
  darkgrey: [169, 169, 169],
  lightgray: [211, 211, 211],
  lightgrey: [211, 211, 211],
  silver: [192, 192, 192],
  navy: [0, 0, 128],
  yellow: [255, 255, 0],
  beige: [245, 245, 220],
  ivory: [255, 255, 240],
  cornsilk: [255, 248, 220],
  lightyellow: [255, 255, 224],
  lightblue: [173, 216, 230],
  lightgreen: [144, 238, 144],
  aliceblue: [240, 248, 255],
  whitesmoke: [245, 245, 245],
  lavender: [230, 230, 250],
};

/**
 * **解析常见 SVG 颜色字符串为 RGB** ✓：
 * 支持 `#rgb`、`#rrggbb`、`#rrggbbaa`、`rgb(...)`、`rgba(...)` 与常见命名色；
 * `none` / `transparent` / 低透明（alpha < 0.2）/ `url(...)` 返回 `null` ✓。
 */
export function parseDiagramColorRgb(
  raw: string | null | undefined,
): readonly [number, number, number] | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (!value || value === 'none' || value === 'transparent' || value === 'currentcolor') {
    return null;
  }
  if (value.startsWith('url(')) return null;

  const named = NAMED_SVG_COLORS[value];
  if (named) return named;

  const hex3 = value.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (hex3) {
    return [
      parseInt(hex3[1]! + hex3[1]!, 16),
      parseInt(hex3[2]! + hex3[2]!, 16),
      parseInt(hex3[3]! + hex3[3]!, 16),
    ];
  }

  const hex6 = value.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/);
  if (hex6) {
    if (hex6[4] && parseInt(hex6[4], 16) / 255 < 0.2) return null;
    return [parseInt(hex6[1]!, 16), parseInt(hex6[2]!, 16), parseInt(hex6[3]!, 16)];
  }

  const rgbMatch = value.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/,
  );
  if (rgbMatch) {
    if (rgbMatch[4] !== undefined) {
      const alpha = rgbMatch[5] === '%' ? Number(rgbMatch[4]) / 100 : Number(rgbMatch[4]);
      if (Number.isNaN(alpha) || alpha < 0.2) return null;
    }
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))));
    return [r, g, b];
  }

  return null;
}

/** **WCAG 相对亮度（0..1）** ✓。 */
export function diagramColorLuminance(rgb: readonly [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

/** **WCAG 对比度（1..21）** ✓。 */
export function diagramContrastRatio(
  fg: readonly [number, number, number],
  bg: readonly [number, number, number],
): number {
  const l1 = diagramColorLuminance(fg);
  const l2 = diagramColorLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * **按底色自适应文字前景色** ✓：
 * 当文字颜色缺失或与所在底色对比度不足（< `minContrast`，默认 4.5）时，
 * 自动在高亮浅字与深墨字之间选择对比度更高者，杜绝深色图形中黑字沉底或浅色自定义节点上白字发虚 ✓。
 */
export function adaptDiagramInkForBackdrop(
  textFill: string | null | undefined,
  backdropFill: string | null | undefined,
  options: {minContrast?: number; lightInk?: string; darkInk?: string} = {},
): string {
  const minContrast = options.minContrast ?? 4.5;
  const lightInk = options.lightInk ?? '#f8fafc';
  const darkInk = options.darkInk ?? '#0f172a';
  const bgRgb = parseDiagramColorRgb(backdropFill) ?? parseDiagramColorRgb(DARK_DIAGRAM_CANVAS_BG)!;
  const fgRgb = parseDiagramColorRgb(textFill);

  if (fgRgb && diagramContrastRatio(fgRgb, bgRgb) >= minContrast) {
    return textFill!.trim();
  }

  const lightRgb = parseDiagramColorRgb(lightInk) ?? [248, 250, 252];
  const darkRgb = parseDiagramColorRgb(darkInk) ?? [15, 23, 42];
  return diagramContrastRatio(lightRgb, bgRgb) >= diagramContrastRatio(darkRgb, bgRgb)
    ? lightInk
    : darkInk;
}

/**
 * **节点主/副文字按实际填充色自适应** ✓：
 * 默认使用主题色组的主/副文字色；若作者自定义节点 `fillcolor` 导致与当前主题文字对比度不足，
 * 则自动翻转为可读的高对比度深/浅文字色 ✓。
 */
export function adaptiveNodeInksForFill(
  nodeFill: string | undefined,
  palette: DiagramThemePalette,
): {readonly ink: string; readonly subInk: string} {
  const bgRgb = parseDiagramColorRgb(nodeFill);
  const inkRgb = parseDiagramColorRgb(palette.nodeInk);
  if (!bgRgb || !inkRgb || diagramContrastRatio(inkRgb, bgRgb) >= 4.5) {
    return {ink: palette.nodeInk, subInk: palette.nodeSubInk};
  }
  const lightRgb: readonly [number, number, number] = [248, 250, 252];
  const darkRgb: readonly [number, number, number] = [15, 23, 42];
  if (diagramContrastRatio(lightRgb, bgRgb) >= diagramContrastRatio(darkRgb, bgRgb)) {
    return {ink: '#f8fafc', subInk: '#cbd5e1'};
  }
  return {ink: '#0f172a', subInk: '#334155'};
}

/**
 * **Mermaid 主题变量映射** ✓：
 * 深色观感下显式提供全套高对比度暗色 `themeVariables`（节点字、边标签底与字、标题、时序图角色/信号、
 * 注释、子图、类图等），避免 Mermaid 在 `htmlLabels: false` 下遗漏文字着色回落为纯黑 ✓。
 */
export function diagramThemeToMermaidVariables(
  theme: DiagramThemeId,
): Record<string, string | boolean> | undefined {
  if (theme !== 'dark') return undefined;
  const palette = DIAGRAM_THEME_PALETTES.dark;
  return {
    darkMode: true,
    background: DARK_DIAGRAM_CANVAS_BG,
    primaryColor: palette.nodeFill,
    primaryBorderColor: palette.nodeEdge,
    primaryTextColor: palette.nodeInk,
    secondaryColor: '#263244',
    secondaryBorderColor: palette.nodeEdge,
    secondaryTextColor: palette.nodeInk,
    tertiaryColor: '#1e293b',
    tertiaryBorderColor: '#64748b',
    tertiaryTextColor: palette.nodeInk,
    mainBkg: palette.nodeFill,
    nodeBorder: palette.nodeEdge,
    nodeTextColor: palette.nodeInk,
    textColor: palette.nodeInk,
    titleColor: palette.nodeInk,
    lineColor: '#cbd5e1',
    edgeLabelBackground: DARK_DIAGRAM_CANVAS_BG,
    clusterBkg: '#1a2232',
    clusterBorder: '#475569',
    actorBkg: palette.nodeFill,
    actorBorder: palette.nodeEdge,
    actorTextColor: palette.nodeInk,
    actorLineColor: palette.edgeStroke,
    signalColor: '#cbd5e1',
    signalTextColor: palette.nodeInk,
    labelBoxBkgColor: palette.nodeFill,
    labelBoxBorderColor: palette.nodeEdge,
    labelTextColor: palette.nodeInk,
    loopTextColor: palette.nodeInk,
    noteBkgColor: '#1e293b',
    noteBorderColor: '#64748b',
    noteTextColor: palette.labelInk,
    classText: palette.nodeInk,
    pieTitleTextColor: palette.nodeInk,
    pieLegendTextColor: palette.labelInk,
  };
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
    `skinparam componentFontColor ${palette.nodeInk}`,
    `skinparam activityBackgroundColor ${palette.nodeFill}`,
    `skinparam activityBorderColor ${palette.nodeEdge}`,
    `skinparam activityFontColor ${palette.nodeInk}`,
    `skinparam stateBackgroundColor ${palette.nodeFill}`,
    `skinparam stateBorderColor ${palette.nodeEdge}`,
    `skinparam stateFontColor ${palette.nodeInk}`,
    `skinparam participantBackgroundColor ${palette.nodeFill}`,
    `skinparam participantBorderColor ${palette.nodeEdge}`,
    `skinparam participantFontColor ${palette.nodeInk}`,
    `skinparam sequenceLifeLineBorderColor ${palette.edgeStroke}`,
    `skinparam noteBackgroundColor ${palette.labelBg}`,
    `skinparam noteBorderColor ${palette.nodeEdge}`,
    `skinparam noteFontColor ${palette.labelInk}`,
  ];
}

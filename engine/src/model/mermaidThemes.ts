/**
 * Mermaid 图表主题词表（§8H P4）✓：
 *
 * **独立叶子模块（零外部导入）**：同时被 `themeSchema.ts`、`document.ts`、`mermaidRender.ts`、
 * `documentRenderer.ts` 与预览呈现 UI 消费，与 `paperSizes.ts` / `paperThemes.ts` / `codeThemes.ts` 同构 ✓。
 */

/** **受支持的 Mermaid 图表主题 ID（§8H P4）** ✓：与浅色文档纸面自由组合 ✓。 */
export const MERMAID_THEME_IDS = ['default', 'neutral', 'forest', 'dark'] as const;

export type MermaidThemeId = (typeof MERMAID_THEME_IDS)[number];

export const DEFAULT_MERMAID_THEME: MermaidThemeId = 'default';

export interface MermaidThemeOption {
  readonly id: MermaidThemeId;
  readonly label: string;
}

export const MERMAID_THEME_OPTIONS: readonly MermaidThemeOption[] = [
  {id: 'default', label: '默认'},
  {id: 'neutral', label: '中性灰'},
  {id: 'forest', label: '森林绿'},
  {id: 'dark', label: '深色'},
];

/** **Mermaid 图表主题归一化** ✓：缺省或未识别值安全回落至 `'default'` ✓。 */
export function normalizeMermaidTheme(theme: string | undefined): MermaidThemeId {
  return (MERMAID_THEME_IDS as readonly string[]).includes(theme ?? '')
    ? (theme as MermaidThemeId)
    : DEFAULT_MERMAID_THEME;
}

import {CODE_THEME_IDS, normalizeCodeTheme, type CodeThemeId} from '../model/codeThemes';

/**
 * **文档代码块独立色系表（§8H P3）** ✓：
 *
 * **模型**：代码块色系独立于浅色纸面色系与工作界面主题，可与任意浅色纸面自由组合 ✓；
 * 全部色值采用标准 `#rrggbb` 十六进制（零 `oklch()`，兼容流式预览、A4 Paged.js 与离线 HTML / PDF / 图片导出 ✓）。
 * 新增代码块主题只需在此登记一份完整色系表并在 `CODE_THEME_IDS` 放行，无需修改 `document.css` 与导出管线 ✓。
 */

export interface CodePaletteTokens {
  readonly bg: string;
  readonly ink: string;
  readonly border: string;
  readonly comment: string;
  readonly keyword: string;
  readonly string: string;
  readonly number: string;
  readonly type: string;
  readonly function: string;
  readonly operator: string;
  readonly attribute: string;
  readonly variable: string;
  readonly punctuation: string;
}

export interface CodeBlockPalette {
  readonly id: CodeThemeId;
  readonly label: string;
  readonly tokens: CodePaletteTokens;
}

export const CODE_PALETTE_CSS_VARS: Readonly<Record<keyof CodePaletteTokens, string>> = {
  bg: '--mf-code-bg',
  ink: '--mf-code-ink',
  border: '--mf-code-border',
  comment: '--mf-code-comment',
  keyword: '--mf-code-keyword',
  string: '--mf-code-string',
  number: '--mf-code-number',
  type: '--mf-code-type',
  function: '--mf-code-function',
  operator: '--mf-code-operator',
  attribute: '--mf-code-attribute',
  variable: '--mf-code-variable',
  punctuation: '--mf-code-punctuation',
};

export const CODE_PALETTES: Readonly<Record<CodeThemeId, CodeBlockPalette>> = {
  'light-clean': {
    id: 'light-clean',
    label: '浅色清爽',
    tokens: {
      bg: '#f6f8fa',
      ink: '#1f2937',
      border: '#dbe2ea',
      comment: '#5c6773',
      keyword: '#a626a4',
      string: '#2e7d32',
      number: '#b45309',
      type: '#0e7490',
      function: '#1d4ed8',
      operator: '#0f766e',
      attribute: '#9a3412',
      variable: '#be123c',
      punctuation: '#475569',
    },
  },
  'dark-card': {
    id: 'dark-card',
    label: '深色卡片',
    tokens: {
      bg: '#141923',
      ink: '#e2e8f0',
      border: '#263042',
      comment: '#8b98ad',
      keyword: '#d8a6ff',
      string: '#86efac',
      number: '#fbbf24',
      type: '#67e8f9',
      function: '#7dd3fc',
      operator: '#5eead4',
      attribute: '#fdba74',
      variable: '#fda4af',
      punctuation: '#94a3b8',
    },
  },
};

export const CODE_PALETTE_LIST: readonly CodeBlockPalette[] = CODE_THEME_IDS.map(
  (id) => CODE_PALETTES[id],
);

/** 解析代码块独立色系：缺省或非法值安全回落 `'light-clean'`。 */
export function resolveCodePalette(codeTheme: CodeThemeId | string | undefined): CodeBlockPalette {
  return CODE_PALETTES[normalizeCodeTheme(codeTheme)];
}

/** 将代码块色系表转为内联 CSS 自定义属性。 */
export function codePaletteToCssVars(tokens: CodePaletteTokens): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, cssVar] of Object.entries(CODE_PALETTE_CSS_VARS) as Array<
    [keyof CodePaletteTokens, string]
  >) {
    vars[cssVar] = tokens[key];
  }
  return vars;
}

import type {ResolvedColorScheme} from './types';

/**
 * 编辑区独立主题、双层语法高亮令牌、局部色值覆写与 WCAG 对比度纯层契约
 * （`docs/specs/editor-theme-and-typography.md` §2）。
 *
 * 模型：
 * - 编辑区主题与工作台外壳主题、文档纸面三者正交；默认 `follow-workbench` 跟随工作台明暗。
 * - 令牌分为「画布与交互层（`--mf-editor-*`）」与「语法高亮层（`--mf-syntax-*`）」，
 *   并支持 Phase 3 的受控 `#rrggbb` 局部覆写与实时 WCAG AA 对比度评估。
 * - 纯层：不引 React、不碰 DOM、不引平台层。
 */

export const FOLLOW_WORKBENCH_EDITOR_THEME_ID = 'follow-workbench';

export const EDITOR_THEME_ID_PATTERN = /^[a-z0-9-]+$/;
export const EDITOR_THEME_ID_MAX_LEN = 64;
export const EDITOR_HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
export const WCAG_AA_CONTRAST_MIN = 4.5;

/** 画布与交互层语义令牌（`--mf-editor-*`）。 */
export interface EditorSurfaceTokens {
  readonly bg: string;
  readonly gutter: string;
  readonly gutterActive: string;
  readonly ink: string;
  readonly muted: string;
  readonly selection: string;
  readonly caret: string;
  readonly activeLine: string;
  readonly border: string;
}

/** Markdown 与嵌套围栏代码语法高亮层语义令牌（`--mf-syntax-*`）。 */
export interface EditorSyntaxTokens {
  readonly heading: string;
  readonly strong: string;
  readonly emphasis: string;
  readonly quote: string;
  readonly link: string;
  readonly url: string;
  readonly listMarker: string;
  readonly codeBg: string;
  readonly codeInk: string;
  readonly math: string;
  readonly directive: string;
  readonly comment: string;
  readonly keyword: string;
  readonly string: string;
  readonly number: string;
  readonly type: string;
  readonly function: string;
  readonly operator: string;
  readonly punctuation: string;
}

export type EditorThemeTokens = EditorSurfaceTokens & EditorSyntaxTokens;

export type EditorSurfaceTokenKey = keyof EditorSurfaceTokens;
export type EditorSyntaxTokenKey = keyof EditorSyntaxTokens;
export type EditorThemeTokenKey = keyof EditorThemeTokens;

export type EditorColorOverrides = Readonly<Partial<Record<EditorThemeTokenKey, string>>>;

export interface EditorThemePreference {
  readonly themeId: string;
  readonly customOverrides?: EditorColorOverrides | undefined;
}

export const DEFAULT_EDITOR_THEME_PREFERENCE: EditorThemePreference = {
  themeId: FOLLOW_WORKBENCH_EDITOR_THEME_ID,
};

export const EDITOR_SURFACE_CSS_VARS: Readonly<Record<EditorSurfaceTokenKey, string>> = {
  bg: '--mf-editor-bg',
  gutter: '--mf-editor-gutter',
  gutterActive: '--mf-editor-gutter-active',
  ink: '--mf-editor-ink',
  muted: '--mf-editor-muted',
  selection: '--mf-editor-selection',
  caret: '--mf-editor-caret',
  activeLine: '--mf-editor-active-line',
  border: '--mf-editor-border',
};

export const EDITOR_SYNTAX_CSS_VARS: Readonly<Record<EditorSyntaxTokenKey, string>> = {
  heading: '--mf-syntax-heading',
  strong: '--mf-syntax-strong',
  emphasis: '--mf-syntax-emphasis',
  quote: '--mf-syntax-quote',
  link: '--mf-syntax-link',
  url: '--mf-syntax-url',
  listMarker: '--mf-syntax-list-marker',
  codeBg: '--mf-syntax-code-bg',
  codeInk: '--mf-syntax-code-ink',
  math: '--mf-syntax-math',
  directive: '--mf-syntax-directive',
  comment: '--mf-syntax-comment',
  keyword: '--mf-syntax-keyword',
  string: '--mf-syntax-string',
  number: '--mf-syntax-number',
  type: '--mf-syntax-type',
  function: '--mf-syntax-function',
  operator: '--mf-syntax-operator',
  punctuation: '--mf-syntax-punctuation',
};

export const EDITOR_THEME_CSS_VARS: Readonly<Record<EditorThemeTokenKey, string>> = {
  ...EDITOR_SURFACE_CSS_VARS,
  ...EDITOR_SYNTAX_CSS_VARS,
};

export const EDITOR_THEME_TOKEN_KEYS = Object.keys(
  EDITOR_THEME_CSS_VARS,
) as readonly EditorThemeTokenKey[];

const EDITOR_THEME_TOKEN_KEY_SET: ReadonlySet<string> = new Set(EDITOR_THEME_TOKEN_KEYS);

export interface EditorThemeDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly colorScheme: ResolvedColorScheme;
  readonly tokens: EditorThemeTokens;
}

export interface ResolvedEditorTheme {
  readonly preferenceId: string;
  readonly themeId: string;
  readonly label: string;
  readonly colorScheme: ResolvedColorScheme;
  readonly followsWorkbench: boolean;
  readonly hasCustomOverrides: boolean;
  readonly tokens: EditorThemeTokens;
}

export interface EditorContrastWarning {
  readonly pair: 'ink-bg' | 'heading-bg' | 'code-bg';
  readonly label: string;
  readonly ratio: number;
  readonly minimum: number;
}

export interface EditorContrastReport {
  readonly inkRatio: number | null;
  readonly headingRatio: number | null;
  readonly codeRatio: number | null;
  readonly passesAa: boolean;
  readonly warnings: readonly EditorContrastWarning[];
}

export function isValidEditorHexColor(value: string): boolean {
  return EDITOR_HEX_COLOR_RE.test(value.trim());
}

/**
 * 清洗局部色值覆写：只保留受管令牌键与合法 `#rrggbb` 色值并归一为小写；
 * 没有任何有效覆写项时返回 `undefined`。
 */
export function sanitizeEditorColorOverrides(input: unknown): EditorColorOverrides | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const record = input as Record<string, unknown>;
  const cleaned: Partial<Record<EditorThemeTokenKey, string>> = {};
  let count = 0;
  for (const [key, raw] of Object.entries(record)) {
    if (!EDITOR_THEME_TOKEN_KEY_SET.has(key)) continue;
    if (typeof raw !== 'string') continue;
    const normalized = raw.trim().toLowerCase();
    if (!EDITOR_HEX_COLOR_RE.test(normalized)) continue;
    cleaned[key as EditorThemeTokenKey] = normalized;
    count++;
  }
  return count > 0 ? cleaned : undefined;
}

function relativeLuminance(hex: string): number | null {
  const trimmed = hex.trim();
  if (!EDITOR_HEX_COLOR_RE.test(trimmed)) return null;
  const r = Number.parseInt(trimmed.slice(1, 3), 16) / 255;
  const g = Number.parseInt(trimmed.slice(3, 5), 16) / 255;
  const b = Number.parseInt(trimmed.slice(5, 7), 16) / 255;
  const linear = (channel: number) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** 计算两个 `#rrggbb` 色值的 WCAG 2.1 对比度（1.0–21.0）；任一非合法十六进制返回 `null`。 */
export function contrastRatio(foregroundHex: string, backgroundHex: string): number | null {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  if (l1 === null || l2 === null) return null;
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/** 评估编辑区关键前景色与底色的 WCAG AA（>= 4.5:1）对比度，供设置面板实时提示低对比度风险。 */
export function evaluateEditorContrast(tokens: EditorThemeTokens): EditorContrastReport {
  const inkRatio = contrastRatio(tokens.ink, tokens.bg);
  const headingRatio = contrastRatio(tokens.heading, tokens.bg);
  const codeRatio = contrastRatio(tokens.codeInk, tokens.codeBg);

  const warnings: EditorContrastWarning[] = [];
  if (inkRatio !== null && inkRatio < WCAG_AA_CONTRAST_MIN) {
    warnings.push({
      pair: 'ink-bg',
      label: '正文墨色与画布底色对比度偏低',
      ratio: inkRatio,
      minimum: WCAG_AA_CONTRAST_MIN,
    });
  }
  if (headingRatio !== null && headingRatio < WCAG_AA_CONTRAST_MIN) {
    warnings.push({
      pair: 'heading-bg',
      label: '标题色与画布底色对比度偏低',
      ratio: headingRatio,
      minimum: WCAG_AA_CONTRAST_MIN,
    });
  }
  if (codeRatio !== null && codeRatio < WCAG_AA_CONTRAST_MIN) {
    warnings.push({
      pair: 'code-bg',
      label: '行内代码文字与代码底色对比度偏低',
      ratio: codeRatio,
      minimum: WCAG_AA_CONTRAST_MIN,
    });
  }

  return {
    inkRatio,
    headingRatio,
    codeRatio,
    passesAa: warnings.length === 0 && (inkRatio === null || inkRatio >= WCAG_AA_CONTRAST_MIN),
    warnings,
  };
}

export function editorTokensToCssVars(tokens: EditorThemeTokens): Readonly<Record<string, string>> {
  const vars: Record<string, string> = {};
  for (const key of EDITOR_THEME_TOKEN_KEYS) {
    vars[EDITOR_THEME_CSS_VARS[key]] = tokens[key];
  }
  return vars;
}

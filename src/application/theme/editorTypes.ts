import type {ResolvedColorScheme} from './types';

/**
 * 编辑区独立主题与双层语法高亮令牌纯层契约（`docs/specs/editor-theme-and-typography.md` §2）。
 *
 * 模型：
 * - 编辑区主题与工作台外壳主题、文档纸面三者正交；默认 `follow-workbench` 跟随工作台明暗。
 * - 令牌分为「画布与交互层（`--mf-editor-*`）」与「语法高亮层（`--mf-syntax-*`）」，
 *   一次成型兼容当前 `<textarea>` 与 Phase 2 的 CodeMirror 6 语法高亮，零二次迁移。
 * - 纯层：不引 React、不碰 DOM、不引平台层。
 */

export const FOLLOW_WORKBENCH_EDITOR_THEME_ID = 'follow-workbench';

export const EDITOR_THEME_ID_PATTERN = /^[a-z0-9-]+$/;
export const EDITOR_THEME_ID_MAX_LEN = 64;

export interface EditorThemePreference {
  readonly themeId: string;
}

export const DEFAULT_EDITOR_THEME_PREFERENCE: EditorThemePreference = {
  themeId: FOLLOW_WORKBENCH_EDITOR_THEME_ID,
};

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
  readonly tokens: EditorThemeTokens;
}

export function editorTokensToCssVars(tokens: EditorThemeTokens): Readonly<Record<string, string>> {
  const vars: Record<string, string> = {};
  for (const key of EDITOR_THEME_TOKEN_KEYS) {
    vars[EDITOR_THEME_CSS_VARS[key]] = tokens[key];
  }
  return vars;
}

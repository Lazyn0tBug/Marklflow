/**
 * 工作界面主题纯层类型与语义令牌契约（§8G T1）。
 *
 * 模型：
 * - 工作界面主题与预览文档纸面严格正交；这里只定义工作台外壳、编辑器、侧栏、弹窗与预览外围衬底的语义色令牌。
 * - `UI_THEME_TOKEN_CSS_VARS` 是令牌键到 CSS 自定义属性名的唯一映射源。
 * - 纯层：不引 React、不碰 DOM、不引平台层。
 */

export const THEME_MODES = ['light', 'dark', 'system'] as const;

export type ThemeMode = (typeof THEME_MODES)[number];

export type ResolvedColorScheme = 'light' | 'dark';

export const DEFAULT_THEME_ID = 'default';
export const DEFAULT_THEME_MODE: ThemeMode = 'dark';

export interface ThemePreference {
  readonly mode: ThemeMode;
  readonly themeId: string;
}

export const DEFAULT_THEME_PREFERENCE: ThemePreference = {
  mode: DEFAULT_THEME_MODE,
  themeId: DEFAULT_THEME_ID,
};

/**
 * 工作界面语义色令牌表：
 * - 表面层级（canvas / surface / surfaceSubtle / surfaceElevated / surfaceHover / surfaceActive / previewBackdrop）
 * - 编辑器槽位（editorBg / editorGutter / editorInk / editorMuted / editorSelection，兼容 textarea 与未来 CM6）
 * - 文字与边框（ink* / edge*）
 * - 主色族（primary*，暗色默认表与 Tailwind teal 标定逐值一致）
 * - 状态语义色（warning* / danger* / success*）
 */
export interface UiThemeTokens {
  readonly appBg: string;
  readonly canvas: string;
  readonly surface: string;
  readonly surfaceSubtle: string;
  readonly surfaceElevated: string;
  readonly surfaceHover: string;
  readonly surfaceActive: string;
  readonly previewBackdrop: string;
  readonly editorBg: string;
  readonly editorGutter: string;
  readonly editorInk: string;
  readonly editorMuted: string;
  readonly editorSelection: string;
  readonly ink: string;
  readonly inkSecondary: string;
  readonly inkMuted: string;
  readonly inkSubtle: string;
  readonly edge: string;
  readonly edgeStrong: string;
  /** **窗体外框那一圈** ✓：压在 canvas 与顶栏两种底色上都要读得出 ✓（FrameBar 注释的规格 ✓）。 */
  readonly frameEdge: string;
  readonly primary: string;
  readonly primaryBright: string;
  readonly primaryDeep: string;
  readonly primaryInk: string;
  readonly primaryInkHighlight: string;
  readonly primaryInkCurrent: string;
  readonly primaryInkBright: string;
  readonly primarySurface: string;
  readonly primarySurfaceDeep: string;
  readonly primarySurfaceEdge: string;
  readonly warningInk: string;
  readonly warningSurface: string;
  readonly warningEdge: string;
  readonly dangerInk: string;
  readonly dangerSurface: string;
  readonly dangerEdge: string;
  readonly successInk: string;
  readonly successSurface: string;
  readonly successEdge: string;
}

export type UiThemeTokenKey = keyof UiThemeTokens;

export const UI_THEME_TOKEN_CSS_VARS: Readonly<Record<UiThemeTokenKey, string>> = {
  appBg: '--mf-app-bg',
  canvas: '--mf-canvas',
  surface: '--mf-surface',
  surfaceSubtle: '--mf-surface-subtle',
  surfaceElevated: '--mf-surface-elevated',
  surfaceHover: '--mf-surface-hover',
  surfaceActive: '--mf-surface-active',
  previewBackdrop: '--mf-preview-backdrop',
  editorBg: '--mf-editor-bg',
  editorGutter: '--mf-editor-gutter',
  editorInk: '--mf-editor-ink',
  editorMuted: '--mf-editor-muted',
  editorSelection: '--mf-editor-selection',
  ink: '--mf-ink',
  inkSecondary: '--mf-ink-secondary',
  inkMuted: '--mf-ink-muted',
  inkSubtle: '--mf-ink-subtle',
  edge: '--mf-edge',
  edgeStrong: '--mf-edge-strong',
  frameEdge: '--mf-frame-edge',
  primary: '--color-primary',
  primaryBright: '--color-primary-bright',
  primaryDeep: '--color-primary-deep',
  primaryInk: '--color-primary-ink',
  primaryInkHighlight: '--color-primary-ink-highlight',
  primaryInkCurrent: '--color-primary-ink-current',
  primaryInkBright: '--color-primary-ink-bright',
  primarySurface: '--color-primary-surface',
  primarySurfaceDeep: '--color-primary-surface-deep',
  primarySurfaceEdge: '--color-primary-surface-edge',
  warningInk: '--mf-warning-ink',
  warningSurface: '--mf-warning-surface',
  warningEdge: '--mf-warning-edge',
  dangerInk: '--mf-danger-ink',
  dangerSurface: '--mf-danger-surface',
  dangerEdge: '--mf-danger-edge',
  successInk: '--mf-success-ink',
  successSurface: '--mf-success-surface',
  successEdge: '--mf-success-edge',
};

export const UI_THEME_TOKEN_KEYS = Object.keys(
  UI_THEME_TOKEN_CSS_VARS,
) as readonly UiThemeTokenKey[];

export interface UiThemeDefinition {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly schemes: Readonly<Record<ResolvedColorScheme, UiThemeTokens>>;
}

export interface ResolvedUiTheme {
  readonly themeId: string;
  readonly label: string;
  readonly mode: ThemeMode;
  readonly colorScheme: ResolvedColorScheme;
  readonly tokens: UiThemeTokens;
}

export function themeTokensToCssVars(tokens: UiThemeTokens): Readonly<Record<string, string>> {
  const vars: Record<string, string> = {};
  for (const key of UI_THEME_TOKEN_KEYS) {
    vars[UI_THEME_TOKEN_CSS_VARS[key]] = tokens[key];
  }
  return vars;
}

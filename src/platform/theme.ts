import {editorTokensToCssVars, type ResolvedEditorTheme} from '@/src/application/theme/editorTypes';
import {
  themeTokensToCssVars,
  type ResolvedColorScheme,
  type ResolvedUiTheme,
} from '@/src/application/theme/types';
import {
  resolveTypographyCssVars,
  type TypographyPreferences,
} from '@/src/application/theme/typography';

/**
 * 共享平台层工作界面主题、编辑区主题与三域字体宿主适配。
 *
 * 职责：
 * - 读取与订阅系统明暗偏好（`prefers-color-scheme`），缺失 `matchMedia` 时安全回落为 `dark`。
 * - 统一向文档根元素写入工作台主题、编辑区双层语义变量（`--mf-editor-*` / `--mf-syntax-*`）
 *   以及三域字体变量（`--mf-ui-font` / `--mf-ui-scale` / `--mf-editor-*` / `--mf-code-size` / `--mf-doc-*-font`）。
 * - 预留可选 `onColorSchemeApplied` 钩子，供桌面端同步原生窗口外观而无需界面层感知 Tauri。
 */

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

export interface ThemeApplyOptions {
  readonly root?: HTMLElement | null;
  readonly onColorSchemeApplied?: (scheme: ResolvedColorScheme) => void;
}

export interface RootStyleApplyOptions {
  readonly root?: HTMLElement | null;
}

export interface ThemeHostPort {
  readSystemColorScheme(): ResolvedColorScheme;
  subscribeSystemColorScheme(listener: (scheme: ResolvedColorScheme) => void): () => void;
  applyTheme(resolved: ResolvedUiTheme, options?: ThemeApplyOptions): void;
  applyEditorTheme(resolved: ResolvedEditorTheme, options?: RootStyleApplyOptions): void;
  applyTypography(typography: TypographyPreferences, options?: RootStyleApplyOptions): void;
}

function resolveTargetRoot(rootOption: HTMLElement | null | undefined): HTMLElement | null {
  if (rootOption !== undefined) return rootOption;
  return typeof document !== 'undefined' ? document.documentElement : null;
}

export function readSystemColorScheme(): ResolvedColorScheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia(DARK_MEDIA_QUERY).matches ? 'dark' : 'light';
}

export function subscribeSystemColorScheme(
  listener: (scheme: ResolvedColorScheme) => void,
): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const media = window.matchMedia(DARK_MEDIA_QUERY);
  const handleChange = (event: MediaQueryListEvent) => {
    listener(event.matches ? 'dark' : 'light');
  };
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }
  if (typeof media.addListener === 'function') {
    media.addListener(handleChange);
    return () => media.removeListener(handleChange);
  }
  return () => {};
}

export function applyThemeToDocument(
  resolved: ResolvedUiTheme,
  options: ThemeApplyOptions = {},
): void {
  const root = resolveTargetRoot(options.root);
  if (!root) return;

  root.dataset.theme = resolved.themeId;
  root.dataset.colorScheme = resolved.colorScheme;
  root.classList.toggle('dark', resolved.colorScheme === 'dark');
  root.style.colorScheme = resolved.colorScheme;

  const vars = themeTokensToCssVars(resolved.tokens);
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }

  options.onColorSchemeApplied?.(resolved.colorScheme);
}

/**
 * 写入编辑区独立主题的双层 CSS 变量（须在 `applyThemeToDocument` 之后执行，
 * 确保显式选择的编辑区主题覆盖工作台默认附带的 `--mf-editor-*` 槽位）。
 */
export function applyEditorThemeToDocument(
  resolved: ResolvedEditorTheme,
  options: RootStyleApplyOptions = {},
): void {
  const root = resolveTargetRoot(options.root);
  if (!root) return;

  root.dataset.editorTheme = resolved.themeId;
  root.dataset.editorColorScheme = resolved.colorScheme;

  const vars = editorTokensToCssVars(resolved.tokens);
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }
}

/** 写入全应用三域字体 CSS 变量，并同步 `--mf-code-size` 以保持 `1ch` 顶栏间距契约。 */
export function applyTypographyToDocument(
  typography: TypographyPreferences,
  options: RootStyleApplyOptions = {},
): void {
  const root = resolveTargetRoot(options.root);
  if (!root) return;

  root.dataset.uiScale = typography.ui.scale;

  const vars = resolveTypographyCssVars(typography);
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }
}

export const defaultThemeHost: ThemeHostPort = {
  readSystemColorScheme,
  subscribeSystemColorScheme,
  applyTheme: applyThemeToDocument,
  applyEditorTheme: applyEditorThemeToDocument,
  applyTypography: applyTypographyToDocument,
};

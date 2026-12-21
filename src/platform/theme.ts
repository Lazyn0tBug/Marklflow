import {
  themeTokensToCssVars,
  type ResolvedColorScheme,
  type ResolvedUiTheme,
} from '@/src/application/theme/types';

/**
 * 共享平台层工作界面主题宿主适配（§8G T1）。
 *
 * 职责：
 * - 读取与订阅系统明暗偏好（`prefers-color-scheme`），缺失 `matchMedia` 时安全回落为 `dark`。
 * - 统一向文档根元素写入 `data-theme`、`data-color-scheme`、`.dark`、`color-scheme` 与全部语义 CSS 变量。
 * - 预留可选 `onColorSchemeApplied` 钩子，供后续桌面端同步原生窗口外观而无需界面层感知 Tauri。
 */

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

export interface ThemeApplyOptions {
  readonly root?: HTMLElement | null;
  readonly onColorSchemeApplied?: (scheme: ResolvedColorScheme) => void;
}

export interface ThemeHostPort {
  readSystemColorScheme(): ResolvedColorScheme;
  subscribeSystemColorScheme(listener: (scheme: ResolvedColorScheme) => void): () => void;
  applyTheme(resolved: ResolvedUiTheme, options?: ThemeApplyOptions): void;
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
  const root =
    options.root !== undefined
      ? options.root
      : typeof document !== 'undefined'
        ? document.documentElement
        : null;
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

export const defaultThemeHost: ThemeHostPort = {
  readSystemColorScheme,
  subscribeSystemColorScheme,
  applyTheme: applyThemeToDocument,
};

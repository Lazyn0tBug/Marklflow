import {BUILT_IN_UI_THEMES} from './palettes/builtInThemes';
import {
  DEFAULT_THEME_ID,
  type ResolvedColorScheme,
  type ResolvedUiTheme,
  type ThemeMode,
  type ThemePreference,
  type UiThemeDefinition,
} from './types';

/**
 * 工作界面主题注册表与解析器（纯层）。
 *
 * 规则：
 * - 拒绝空/重复主题 ID；至少包含一个主题且兜底主题必须在册。
 * - 解析 `ThemePreference` 时，`system` 跟随宿主系统明暗，`light`/`dark` 显式覆盖；
 *   若持久化中的 `themeId` 已不存在，静默回落到兜底主题而不抛错。
 */

export interface ThemeRegistry {
  list(): readonly UiThemeDefinition[];
  get(themeId: string): UiThemeDefinition | undefined;
  has(themeId: string): boolean;
  resolve(preference: ThemePreference, systemColorScheme: ResolvedColorScheme): ResolvedUiTheme;
}

export function resolveColorScheme(
  mode: ThemeMode,
  systemColorScheme: ResolvedColorScheme,
): ResolvedColorScheme {
  return mode === 'system' ? systemColorScheme : mode;
}

export function createThemeRegistry(
  themes: readonly UiThemeDefinition[],
  fallbackId: string = DEFAULT_THEME_ID,
): ThemeRegistry {
  if (themes.length === 0) {
    throw new Error('theme registry requires at least one theme definition');
  }
  const byId = new Map<string, UiThemeDefinition>();
  const ordered: UiThemeDefinition[] = [];
  for (const theme of themes) {
    const id = theme.id.trim();
    if (!id || id !== theme.id) {
      throw new Error(`invalid theme id: ${JSON.stringify(theme.id)}`);
    }
    if (byId.has(id)) {
      throw new Error(`duplicate theme id: ${id}`);
    }
    byId.set(id, theme);
    ordered.push(theme);
  }
  const fallback = byId.get(fallbackId);
  if (!fallback) {
    throw new Error(`fallback theme id not registered: ${fallbackId}`);
  }
  const frozenList: readonly UiThemeDefinition[] = Object.freeze([...ordered]);

  return {
    list: () => frozenList,
    get: (themeId) => byId.get(themeId),
    has: (themeId) => byId.has(themeId),
    resolve(preference, systemColorScheme) {
      const definition = byId.get(preference.themeId) ?? fallback;
      const colorScheme = resolveColorScheme(preference.mode, systemColorScheme);
      return {
        themeId: definition.id,
        label: definition.label,
        mode: preference.mode,
        colorScheme,
        tokens: definition.schemes[colorScheme],
      };
    },
  };
}

export const defaultThemeRegistry: ThemeRegistry = createThemeRegistry(
  BUILT_IN_UI_THEMES,
  DEFAULT_THEME_ID,
);

export function resolveUiTheme(
  preference: ThemePreference,
  systemColorScheme: ResolvedColorScheme,
  registry: ThemeRegistry = defaultThemeRegistry,
): ResolvedUiTheme {
  return registry.resolve(preference, systemColorScheme);
}

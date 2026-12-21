import {
  DEFAULT_THEME_PREFERENCE,
  parseThemePreference,
  serializeThemePreference,
  type ThemePreference,
} from '@/src/application/workbench/preferencesPort';

const THEME_PREFERENCE_KEY = 'markflow_theme_preferences_v1';

export function readThemePreference(): ThemePreference {
  try {
    return parseThemePreference(localStorage.getItem(THEME_PREFERENCE_KEY));
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

export function writeThemePreference(theme: ThemePreference): void {
  const serialized = serializeThemePreference(theme);
  try {
    localStorage.setItem(THEME_PREFERENCE_KEY, serialized);
  } catch {
    /* The active theme preference remains in memory when storage is unavailable. */
  }
}

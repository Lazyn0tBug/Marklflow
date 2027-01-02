import {
  DEFAULT_WORKBENCH_PREFERENCES,
  parseWorkbenchPreferences,
  serializeWorkbenchPreferences,
  type ContentMaxWidth,
  type EditorThemePreference,
  type FullscreenChrome,
  type PreferencesPort,
  type ThemePreference,
  type TypographyPreferences,
  type WorkbenchPreferencesSnapshot,
} from '@/src/application/workbench/preferencesPort';

/**
 * **Web 端统一工作台偏好存储适配** ✓ ⇒⇒
 *
 * 新写入统一收敛到单一版本化键 `markflow_preferences_v1`；首次读取若新键不存在，
 * 按优先级只读兼容迁移既有 3 个 v1 分散键及 `markflow_split_ratio`，不静默改写旧键 ✓。
 */

export const WORKBENCH_PREFERENCES_KEY = 'markflow_preferences_v1';
export const LEGACY_EDITOR_PREFERENCES_KEY = 'markflow_editor_preferences_v1';
export const LEGACY_SPLIT_PREFERENCES_KEY = 'markflow_split_preferences_v1';
export const LEGACY_SPLIT_RATIO_KEY = 'markflow_split_ratio';
export const LEGACY_THEME_PREFERENCES_KEY = 'markflow_theme_preferences_v1';

export function readWorkbenchPreferences(): WorkbenchPreferencesSnapshot {
  try {
    const raw = localStorage.getItem(WORKBENCH_PREFERENCES_KEY);
    if (raw !== null) return parseWorkbenchPreferences(raw);
    return parseWorkbenchPreferences(null, {
      softWrap: localStorage.getItem(LEGACY_EDITOR_PREFERENCES_KEY),
      split: localStorage.getItem(LEGACY_SPLIT_PREFERENCES_KEY),
      legacySplit: localStorage.getItem(LEGACY_SPLIT_RATIO_KEY),
      theme: localStorage.getItem(LEGACY_THEME_PREFERENCES_KEY),
    });
  } catch {
    return DEFAULT_WORKBENCH_PREFERENCES;
  }
}

function writeWorkbenchPatch(patch: Partial<Omit<WorkbenchPreferencesSnapshot, 'version'>>): void {
  const current = readWorkbenchPreferences();
  const next: WorkbenchPreferencesSnapshot = {
    version: 1,
    softWrap: patch.softWrap ?? current.softWrap,
    contentMaxWidth: patch.contentMaxWidth ?? current.contentMaxWidth,
    syncScroll: patch.syncScroll ?? current.syncScroll,
    fullscreenChrome: patch.fullscreenChrome ?? current.fullscreenChrome,
    splitRatio: patch.splitRatio ?? current.splitRatio,
    theme: patch.theme ?? current.theme,
    editorTheme: patch.editorTheme ?? current.editorTheme,
    typography: patch.typography ?? current.typography,
  };
  const serialized = serializeWorkbenchPreferences(next);
  try {
    localStorage.setItem(WORKBENCH_PREFERENCES_KEY, serialized);
  } catch {
    /* The active preference remains in memory when storage is unavailable. */
  }
}

export function readSoftWrapPreference(): boolean {
  return readWorkbenchPreferences().softWrap;
}

export function writeSoftWrapPreference(softWrap: boolean): void {
  writeWorkbenchPatch({softWrap});
}

export function readContentMaxWidthPreference(): ContentMaxWidth {
  return readWorkbenchPreferences().contentMaxWidth;
}

export function writeContentMaxWidthPreference(contentMaxWidth: ContentMaxWidth): void {
  writeWorkbenchPatch({contentMaxWidth});
}

export function readSyncScrollPreference(): boolean {
  return readWorkbenchPreferences().syncScroll;
}

export function writeSyncScrollPreference(syncScroll: boolean): void {
  writeWorkbenchPatch({syncScroll});
}

export function readFullscreenChromePreference(): FullscreenChrome {
  return readWorkbenchPreferences().fullscreenChrome;
}

export function writeFullscreenChromePreference(fullscreenChrome: FullscreenChrome): void {
  writeWorkbenchPatch({fullscreenChrome});
}

export function readSplitPreference(): number {
  return readWorkbenchPreferences().splitRatio;
}

export function writeSplitPreference(splitRatio: number): void {
  writeWorkbenchPatch({splitRatio});
}

export function readThemePreference(): ThemePreference {
  return readWorkbenchPreferences().theme;
}

export function writeThemePreference(theme: ThemePreference): void {
  writeWorkbenchPatch({theme});
}

function readEditorThemePreference(): EditorThemePreference {
  return readWorkbenchPreferences().editorTheme;
}

function writeEditorThemePreference(editorTheme: EditorThemePreference): void {
  writeWorkbenchPatch({editorTheme});
}

function readTypographyPreference(): TypographyPreferences {
  return readWorkbenchPreferences().typography;
}

function writeTypographyPreference(typography: TypographyPreferences): void {
  writeWorkbenchPatch({typography});
}

export const webWorkbenchPreferencesPort: PreferencesPort = {
  readAll: readWorkbenchPreferences,
  readSoftWrap: readSoftWrapPreference,
  writeSoftWrap: writeSoftWrapPreference,
  readContentMaxWidth: readContentMaxWidthPreference,
  writeContentMaxWidth: writeContentMaxWidthPreference,
  readSyncScroll: readSyncScrollPreference,
  writeSyncScroll: writeSyncScrollPreference,
  readFullscreenChrome: readFullscreenChromePreference,
  writeFullscreenChrome: writeFullscreenChromePreference,
  readSplitRatio: readSplitPreference,
  writeSplitRatio: writeSplitPreference,
  readTheme: readThemePreference,
  writeTheme: writeThemePreference,
  readEditorTheme: readEditorThemePreference,
  writeEditorTheme: writeEditorThemePreference,
  readTypography: readTypographyPreference,
  writeTypography: writeTypographyPreference,
};

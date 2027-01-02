import type {
  ContentMaxWidth,
  EditorThemePreferencePort,
  PreferencesPort,
  SplitPreferencePort,
  ThemePreferencePort,
  TypographyPreferencePort,
  WorkbenchPreferencesSnapshot,
} from '@/src/application/workbench/preferencesPort';
import {desktopPreferencesPort, hasNativeWorkspaceBootstrap} from './tauri/workspaceStore';
import {webWorkbenchPreferencesPort} from './web/workbenchPreferences';

/**
 * **共享平台层的用户偏好入口** ✓ ⇒⇒
 *
 * - 桌面端（存在原生首帧引导快照）：由 `desktopPreferencesPort` 承接，首帧同步读取
 *   `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__.preferences`，写入双写原生 `preferences.json`；
 * - Web 端：由 `webWorkbenchPreferencesPort`（`markflow_preferences_v1` + 旧键只读兼容）承接 ✓。
 */

export type {
  ContentMaxWidth,
  EditorThemePreferencePort,
  PreferencesPort,
  SplitPreferencePort,
  ThemePreferencePort,
  TypographyPreferencePort,
  WorkbenchPreferencesSnapshot,
};

export const webPreferencesPort: PreferencesPort = webWorkbenchPreferencesPort;

function activePreferencesPort(): PreferencesPort {
  return hasNativeWorkspaceBootstrap() ? desktopPreferencesPort : webPreferencesPort;
}

export const defaultPreferencesPort: PreferencesPort = {
  readAll: () => activePreferencesPort().readAll(),
  readSoftWrap: () => activePreferencesPort().readSoftWrap(),
  writeSoftWrap: (softWrap) => activePreferencesPort().writeSoftWrap(softWrap),
  readContentMaxWidth: () => activePreferencesPort().readContentMaxWidth(),
  writeContentMaxWidth: (width) => activePreferencesPort().writeContentMaxWidth(width),
  readSyncScroll: () => activePreferencesPort().readSyncScroll(),
  writeSyncScroll: (syncScroll) => activePreferencesPort().writeSyncScroll(syncScroll),
  readFullscreenChrome: () => activePreferencesPort().readFullscreenChrome(),
  writeFullscreenChrome: (fullscreenChrome) =>
    activePreferencesPort().writeFullscreenChrome(fullscreenChrome),
  readSplitRatio: () => activePreferencesPort().readSplitRatio(),
  writeSplitRatio: (ratio) => activePreferencesPort().writeSplitRatio(ratio),
  readTheme: () => activePreferencesPort().readTheme(),
  writeTheme: (theme) => activePreferencesPort().writeTheme(theme),
  readEditorTheme: () => activePreferencesPort().readEditorTheme(),
  writeEditorTheme: (editorTheme) => activePreferencesPort().writeEditorTheme(editorTheme),
  readTypography: () => activePreferencesPort().readTypography(),
  writeTypography: (typography) => activePreferencesPort().writeTypography(typography),
};

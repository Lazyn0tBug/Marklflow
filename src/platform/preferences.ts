import type {
  PreferencesPort,
  SplitPreferencePort,
  ThemePreferencePort,
} from '@/src/application/workbench/preferencesPort';
import {readSoftWrapPreference, writeSoftWrapPreference} from './web/editorPreferences';
import {readSplitPreference, writeSplitPreference} from './web/splitPreferences';
import {readThemePreference, writeThemePreference} from './web/themePreferences';

/**
 * **共享平台层的用户偏好入口** ✓ ⇒⇒
 *
 * Web 端由 `localStorage` 适配承接；后续桌面端若切换为本地配置文件或原生偏好存储，
 * 仅需在此入口装配替代实现，UI 与应用层零改动 ✓。
 */

export type {PreferencesPort, SplitPreferencePort, ThemePreferencePort};

export const webPreferencesPort: PreferencesPort = {
  readSoftWrap: readSoftWrapPreference,
  writeSoftWrap: writeSoftWrapPreference,
  readSplitRatio: readSplitPreference,
  writeSplitRatio: writeSplitPreference,
  readTheme: readThemePreference,
  writeTheme: writeThemePreference,
};

export const defaultPreferencesPort: PreferencesPort = webPreferencesPort;

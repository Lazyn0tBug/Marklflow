import type {
  ContentMaxWidth,
  PreferencesPort,
  SplitPreferencePort,
  ThemePreferencePort,
  WorkbenchPreferencesSnapshot,
} from '@/src/application/workbench/preferencesPort';
import {webWorkbenchPreferencesPort} from './web/workbenchPreferences';

/**
 * **共享平台层的用户偏好入口** ✓ ⇒⇒
 *
 * Web 端由单一 `markflow_preferences_v1` 适配承接（只读兼容既有分散旧键）；
 * 后续桌面端切换为原生偏好存储时，仅需在此入口装配替代实现，UI 与应用层零改动 ✓。
 */

export type {
  ContentMaxWidth,
  PreferencesPort,
  SplitPreferencePort,
  ThemePreferencePort,
  WorkbenchPreferencesSnapshot,
};

export const webPreferencesPort: PreferencesPort = webWorkbenchPreferencesPort;

export const defaultPreferencesPort: PreferencesPort = webPreferencesPort;

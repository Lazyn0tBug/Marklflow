import type {UiThemeDefinition} from '../types';
import {DEFAULT_UI_THEME} from './default';

/**
 * 内置工作界面色系表装配清单。
 * 后续新增工作界面主题时，只需在 `palettes/` 新增色系表文件并在此登记。
 */
export const BUILT_IN_UI_THEMES: readonly UiThemeDefinition[] = [DEFAULT_UI_THEME];

import {
  DEFAULT_CONTENT_MAX_WIDTH,
  DEFAULT_EDITOR_THEME_PREFERENCE,
  DEFAULT_FULLSCREEN_CHROME,
  DEFAULT_SOFT_WRAP,
  DEFAULT_SYNC_SCROLL,
  DEFAULT_THEME_PREFERENCE,
  DEFAULT_TYPOGRAPHY_PREFERENCES,
  type ContentMaxWidth,
  type EditorThemePreference,
  type FullscreenChrome,
  type ThemePreference,
  type TypographyPreferences,
} from './preferencesPort';

/**
 * **工作台的偏好** ✓ ⇒⇒ 纯模块 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-and-document-2026-12-20.md) §10.2 ⇒⇒⇒④
 *
 * **模型** ⇒⇒ 这些都是**跨文档的界面与排版选择** ⇒⇒ 与具体文档无关 ⇒⇒ 也不是文档的状态 ⇒⇒⇒④
 * ⇒⇒ **所以它们归容器** ⇒⇒ 组件自己存就又有了第二个主人 ⇒⇒⇒④
 *
 * **不归它管** ⇒⇒ 存盘（偏好写进偏好存储）是**效果** ⇒⇒ 容器是纯的、不碰存储 ⇒⇒⇒④
 * ⇒⇒ 上层在派发之后调偏好端口 ⇒⇒ 那是接线 ⇒⇒⇒④
 */

/** **工作台的偏好** ✓ ⇒⇒⇒④ */
export interface PreferenceState {
  /** 软换行 ✓ ⇒⇒ 源码按宽度折行 ✓ ⇒⇒⇒④ */
  readonly softWrap: boolean;
  /** 正文的最大宽度 ✓ ⇒⇒ 数字或"铺满" ⇒⇒⇒④ */
  readonly contentMaxWidth: ContentMaxWidth;
  /** 工作界面主题偏好（深/浅/跟随系统 + 色系表 ID）✓ ⇒⇒⇒④ */
  readonly theme: ThemePreference;
  /** 编辑区独立主题偏好（默认 `follow-workbench` 跟随工作台）✓ */
  readonly editorTheme: EditorThemePreference;
  /** 全应用三域字体配置（`ui` / `editor` / `document`）✓ */
  readonly typography: TypographyPreferences;
  /** 同步滚动 ✓ ⇒⇒ 关着时预览待在自己的地方 ⇒⇒⇒④ */
  readonly syncScroll: boolean;
  /** **全屏界面保留度** ✓：全屏时主工具栏与状态栏是否保留 ✓（默认 = 只留盘 ✓）。 */
  readonly fullscreenChrome: FullscreenChrome;
}

/** **偏好的缺省** ✓ ⇒⇒⇒④ */
export function initialPreferences(): PreferenceState {
  return {
    softWrap: DEFAULT_SOFT_WRAP,
    contentMaxWidth: DEFAULT_CONTENT_MAX_WIDTH,
    theme: DEFAULT_THEME_PREFERENCE,
    editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
    typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
    syncScroll: DEFAULT_SYNC_SCROLL,
    fullscreenChrome: {...DEFAULT_FULLSCREEN_CHROME},
  };
}

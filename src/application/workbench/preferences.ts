import {DEFAULT_THEME_PREFERENCE, type ThemePreference} from '@/src/application/theme/types';

/**
 * **工作台的偏好** ✓ ⇒⇒ 纯模块 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-and-document-2026-12-20.md) §10.2 ⇒⇒⇒④
 *
 * **模型** ⇒⇒ 这四样都是**跨文档的界面选择** ⇒⇒ 与文档无关 ⇒⇒ 也不是文档的状态 ⇒⇒⇒④
 * ⇒⇒ **所以它们归容器** ⇒⇒ 组件自己存就又有了第二个主人 ⇒⇒⇒④
 *
 * **不归它管** ⇒⇒ 存盘（软换行、主题写进偏好存储）是**效果** ⇒⇒ 容器是纯的、不碰存储 ⇒⇒⇒④
 * ⇒⇒ 上层在派发之后调偏好端口 ⇒⇒ 那是接线 ⇒⇒⇒④
 */

/** **工作台的偏好** ✓ ⇒⇒⇒④ */
export interface PreferenceState {
  /** 软换行 ✓ ⇒⇒ 源码按宽度折行 ✓ ⇒⇒⇒④ */
  readonly softWrap: boolean;
  /** 正文的最大宽度 ✓ ⇒⇒ 数字或"铺满" ⇒⇒⇒④ */
  readonly contentMaxWidth: number | 'full';
  /** 工作界面主题偏好（深/浅/跟随系统 + 色系表 ID）✓ ⇒⇒⇒④ */
  readonly theme: ThemePreference;
  /** 同步滚动 ✓ ⇒⇒ 关着时预览待在自己的地方 ⇒⇒⇒④ */
  readonly syncScroll: boolean;
}

/** **偏好的缺省** ✓ ⇒⇒⇒④ */
export function initialPreferences(): PreferenceState {
  return {
    softWrap: true,
    contentMaxWidth: 1024,
    theme: DEFAULT_THEME_PREFERENCE,
    syncScroll: true,
  };
}

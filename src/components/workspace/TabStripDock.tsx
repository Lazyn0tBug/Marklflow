import type {ReactNode} from 'react';

/**
 * **tab 条的停靠壳** ✓：一个 `relative` 定位上下文 ✓ + 上沿的停靠槽 ✓。
 *
 * **它为什么存在** ✓：查找条这类"贴着 tab 条上沿"的工具需要一个**明确的锚** ✓
 * ⇒⇒ 壳的宽度就是当前内容列的宽度 ✓（tab 条在编辑列底部 ⇒⇒ 编辑列 ✓；
 * tab 条挪到 panes 底部 ⇒⇒ 预览列 ✓）⇒⇒ 停靠的工具跟着 tab 条走 ✓
 * ⇒⇒ **一个挂载点、两种布局都成立** ✓ App 不为任何布局写第二条定位规则 ✓。
 *
 * **组合不掺样式** ✓：App 只声明"tab 条 + 停靠谁" ✓ 定位与外观归各自组件 ✓
 * ⇒⇒ 将来 tab 条或停靠工具的改动都进不了 App ✓。
 */
export interface TabStripDockProps {
  /** tab 条本体 ✓（壳里唯一的文档流内容 ✓ 壳的尺寸由它决定 ✓）。 */
  readonly tabBar: ReactNode;
  /** 停靠在上沿的工具 ✓（`absolute bottom-full` 自锚 ✓ 没有就是只有 tab 条 ✓）。 */
  readonly dock?: ReactNode;
}

export function TabStripDock(props: TabStripDockProps) {
  return (
    <div className="relative">
      {props.tabBar}
      {props.dock}
    </div>
  );
}

import type {GateView} from './inputGate';

/**
 * **事件落在哪一栏** ✓ ⇒⇒ 规则纯 ⇒⇒ 事实外面给 ⇒⇒⇒④
 *
 * **为什么不给 DOM** ✓ ⇒⇒ 门限那一层保持纯 ⇒⇒ 问 DOM 是接线的事 ⇒⇒⇒④
 * ⇒⇒ 谁去问、问出多少，是接线那一层的事 ⇒⇒⇒④
 */
export interface GateClosestViews {
  /** **祖先里有没有大纲那一栏** ✓ ⇒⇒⇒④ */
  readonly outline: boolean;
  /** **祖先里有没有预览那一栏** ✓ ⇒⇒⇒④ */
  readonly preview: boolean;
  /** **祖先里有没有对话框** ✓ ⇒⇒ 弹窗是覆盖层 ⇒⇒ 不是任何一栏的输入 ✓（CI-34 ✓） */
  readonly dialog: boolean;
}

/**
 * **落点属于哪一栏** ✓ ⇒⇒ 大纲优先 ⇒⇒ 其次预览 ⇒⇒ 再对话框 ⇒⇒ 其余是编辑器 ⇒⇒⇒④
 *
 * **为什么大纲优先** ⇒⇒ 与门限记输入视图的顺序一致 ⇒⇒⇒④
 *
 * **对话框为什么单独一类** ✓（CI-34 ✓）：对话框不是编辑器 ⇒⇒ 弹窗会话期间
 * 布局重排自己挪动 scrollTop 的那些滚动事件就不该被当成读者的输入
 * ⇒⇒ 准入拒绝它们 ⇒⇒ 事实不被重排漂移污染 ⇒⇒ 按事实放回才放得回真正的位置 ✓
 * （实证：设置弹窗里点过开关后改窗口宽度 ⇒⇒ 重排漂 91.5 行被记进事实 ✓）。
 */
export function viewOf(closest: GateClosestViews): GateView {
  if (closest.outline) return 'outline';
  if (closest.preview) return 'preview';
  if (closest.dialog) return 'dialog';
  return 'editor';
}

import type {GateView} from './inputGate';

/**
 * **事件落在哪一栏** ✓ ⇒⇒ 规则纯 ⇒⇒ 事实外面给 ⇒⇒ ⇒④
 *
 * **为什么不给 DOM** ✓ ⇒⇒ 门限那一层保持纯 ⇒⇒ 问 DOM 是接线的事 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 谁去问、问出多少，是接线那一层的事 ⇒⇒ ⇒④
 */
export interface GateClosestViews {
  /** **祖先里有没有大纲那一栏** ✓ ⇒⇒ ⇒④ */
  readonly outline: boolean;
  /** **祖先里有没有预览那一栏** ✓ ⇒⇒ ⇒④ */
  readonly preview: boolean;
}

/**
 * **落点属于哪一栏** ✓ ⇒⇒ 大纲优先 ⇒⇒ 其次预览 ⇒⇒ 其余是编辑器 ⇒⇒ ⇒④
 *
 * **为什么大纲优先** ⇒⇒ 与门限记输入视图的顺序一致 ⇒⇒ ⇒④
 */
export function viewOf(closest: GateClosestViews): GateView {
  if (closest.outline) return 'outline';
  if (closest.preview) return 'preview';
  return 'editor';
}

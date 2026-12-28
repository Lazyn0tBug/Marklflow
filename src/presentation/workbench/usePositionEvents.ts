import {admitSync} from '../../application/sync/admission';
import type {NavigationTarget, ViewSync} from '../../application/sync/viewSync';
import type {GateView} from '../../application/input/inputGate';

/**
 * **位置同步的视图事件** ✓ ⇒⇒ 用户一侧的动作 ⇒⇒⇒④（总体设计 §4.3.6 ✓）
 *
 * **三段里的第三段** ⇒⇒ 引擎（U3a）⇒⇒ 触发（U3b）⇒⇒ 视图事件（这里）⇒⇒⇒④
 * ⇒⇒ 这一段只依赖引擎的出口与门限 ⇒⇒⇒④
 *
 * **不归它管** ⇒⇒ 预览自己的位置（那在应用里 ⇒⇒ 归 U4）⇒⇒⇒④
 */

/** **引擎的出口** ⇒⇒ 视图事件经它派发 ⇒⇒⇒④ */
export interface EventSync {
  readonly viewSync: ViewSync;
  readonly scheduleSettle: () => void;
}

/** **门限要的那两样** ⇒⇒ 输入视图、清空它 ⇒⇒⇒④ */
export interface EventGate {
  readonly inputView: () => GateView | null;
}

/** **视图事件的输入** ⇒⇒ 三项 ⇒⇒⇒④ */
export interface PositionEventOptions {
  readonly sync: EventSync;
  readonly gate: EventGate;
  /**
   * **两侧是不是同一份内容** ⇒⇒ 取值 ⇒⇒ 事件发生时才知道 ⇒⇒⇒④
   *
   * **为什么不是值** ⇒⇒ 基线在编辑的那一刻就变了 ⇒⇒ 渲染时的值已经旧了 ⇒⇒⇒④
   */
  readonly contentSynced: () => boolean;
}

/** **视图事件的出口** ⇒⇒⇒④ */
export interface PositionEventHandlers {
  /** **编辑器滚了** ⇒⇒⇒④ */
  readonly onEditorScroll: () => void;
  /** **预览滚了** ⇒⇒⇒④ */
  readonly onPreviewScroll: () => void;
  /** **编辑器的几何变了** ⇒⇒⇒④ */
  readonly onEditorGeometryChange: () => void;
  /** **合成开始了或结束了** ⇒⇒⇒④ */
  readonly onCompositionChange: (active: boolean) => void;
  /** **大纲导航之后** ⇒⇒ 带上点中的标题 ⇒⇒ 编辑器不在场时事实与预览落到它 ⇒⇒⇒④ */
  readonly navigated: (target: NavigationTarget) => void;
}

/**
 * **用户一侧的事件** ✓ ⇒⇒ 视口动了就告诉事实 ⇒⇒⇒④
 *
 * **只通知，不写** ✓ ⇒⇒ 事实自己量 ⇒⇒⇒④
 * ⇒⇒ 为什么 ⇒⇒ 同一拍里后面还有用户滚动 ⇒⇒ 现在写就把那条抹掉了 ⇒⇒⇒④
 */
export function usePositionEvents({
  sync,
  gate,
  contentSynced,
}: PositionEventOptions): PositionEventHandlers {
  const {viewSync, scheduleSettle} = sync;

  const onEditorScroll = () => {
    /**
     * **这一下算不算输入** ✓ ⇒⇒ 判据只有一处 ⇒⇒⇒④（`admitSync` ✓）
     */
    if (
      !admitSync({
        view: 'editor',
        inputView: gate.inputView(),
        contentSynced: contentSynced(),
      }).admitted
    )
      return;
    viewSync.dispatch({type: 'scrolled', view: 'editor'});
    scheduleSettle();
  };

  const onPreviewScroll = () => {
    /**
     * **这一下算不算输入** ✓ ⇒⇒ 判据只有一处 ⇒⇒⇒④（`admitSync` ✓）
     *
     * **为否时带着理由** ✓ ⇒⇒ 哪一条不成立说得清 ⇒⇒⇒④
     * ⇒⇒ 不追认也不补偿 ⇒⇒ 预览回到事实的位置 ⇒⇒⇒④（`INV-SYNC-11` ✓）
     * ⇒⇒ 依据 ⇒⇒ 总体设计 §4.3.6「同步的分工」与「同步的隔离」✓ ⇒⇒⇒④
     */
    if (
      !admitSync({
        view: 'preview',
        inputView: gate.inputView(),
        contentSynced: contentSynced(),
      }).admitted
    )
      return;
    /**
     * **用户动了预览 ⇒⇒ 事实要知道 ⇒⇒⇒④**
     *
     * **大纲跟的是编辑器中心** ⇒⇒ 编辑器还没跟上 ⇒⇒ 等它落位后再算 ⇒⇒⇒④
     */
    viewSync.dispatch({type: 'scrolled', view: 'preview'});
    scheduleSettle();
  };

  const onEditorGeometryChange = () => {
    /**
     * **编辑器自己的几何变了** ⇒⇒ 事实重新量一次 ⇒⇒⇒④（`INV-SYNC-13` ✓）
     *
     * **报的是"我变了"** ⇒⇒ 位置由事实自己量 ⇒⇒⇒④（`INV-SYNC-15` ✓）
     */
    viewSync.dispatch({type: 'editor-reshaped'});
    scheduleSettle();
  };

  const onCompositionChange = (active: boolean) => {
    /**
     * **合成由编辑器说** ✓ ⇒⇒ 合成期的滚动编辑器自己不报 ⇒⇒⇒④
     *
     * **为什么应用不再按住同步** ✓ ⇒⇒ 编辑与合成也是输入视图上的输入 ⇒⇒⇒④（设计 §4.3.5 ✓）
     */
    if (!active) {
      // **输入完了 ⇒⇒ 位置同步接着走** ✓ ⇒⇒⇒④
      scheduleSettle();
    }
  };

  const navigated = (target: NavigationTarget) => {
    /**
     * **导航是命令，不是同步** ✓ ⇒⇒ 大纲不写事实 ⇒⇒⇒④
     * ⇒⇒ 但编辑器确实动了 ⇒⇒ 事实要重新量 ⇒⇒ 下一跳才跟得上 ⇒⇒⇒④
     */
    viewSync.dispatch({type: 'navigated', target});
    scheduleSettle();
  };

  return {
    onEditorScroll,
    onPreviewScroll,
    onEditorGeometryChange,
    onCompositionChange,
    navigated,
  };
}

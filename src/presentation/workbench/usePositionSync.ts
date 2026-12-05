import {useEffect, useRef} from 'react';
import {createViewSync, type ViewSync, type ViewSyncPorts} from '../../application/sync/viewSync';
import type {GateView} from '../../application/input/inputGate';

/**
 * **位置同步的引擎** ✓ ⇒⇒ 事实 ＋ 帧末结算 ＋ 它的生命周期 ⇒⇒ ⇒④（总体设计 §4.3.3、§4.3.6 ✓）
 *
 * **为什么在展示层** ✓ ⇒⇒ 它是 React 的生命周期 ⇒⇒ 应用层的子目录都是纯模块 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 事实本身在 `application/sync/` ⇒⇒ 纯的、可单测的 ⇒⇒ ⇒④
 *
 * **三段里的第一段** ⇒⇒ 引擎（这里）⇒⇒ 触发（U3b）⇒⇒ 视图事件（U3c）⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 后两段只依赖引擎的出口 ⇒⇒ ⇒④
 */

/** **门限要的那两样** ✓ ⇒⇒ 输入视图、清空它 ⇒⇒ ⇒④ */
export interface PositionGate {
  /** **当前是哪一栏的输入** ✓ ⇒⇒ ⇒④ */
  readonly inputView: () => GateView | null;
  /** **放置写到了输入视图 ⇒⇒ 清空它** ✓ ⇒⇒ ⇒④ */
  readonly clearInputView: () => void;
}

/** **引擎的输入** ⇒⇒ 四项 ⇒⇒ ⇒④ */
export interface PositionSyncOptions {
  /** **测量与放置的端口** ⇒⇒ 由应用给 ⇒⇒ 它读应用的手势与派生信息 ⇒⇒ ⇒④ */
  readonly ports: ViewSyncPorts;
  /** **当下的那一份文档** ⇒⇒ ⇒④ */
  readonly currentDocId: string;
  /** **输入门限** ⇒⇒ 放置写到了输入视图就清空它 ⇒⇒ ⇒④ */
  readonly gate: PositionGate;
  /** **事实的章节变了就告诉应用** ⇒⇒ 应用去更新大纲高亮 ⇒⇒ ⇒④ */
  readonly onChapterChanged: (chapter: string | null) => void;
}

/** **引擎的出口** ⇒⇒ ⇒④ */
export interface PositionSyncEngine {
  /** **事实** ⇒⇒ 触发与视图事件都经它派发 ⇒⇒ ⇒④ */
  readonly viewSync: ViewSync;
  /** **排一帧的结算** ⇒⇒ 一帧只写一次 ⇒⇒ ⇒④ */
  readonly scheduleSettle: () => void;
}

/**
 * **事实的引擎** ✓ ⇒⇒ 建事实、帧末结算、退出时取消那一帧 ⇒⇒ ⇒④
 *
 * **端口每次渲染都要换新的** ⇒⇒ 端口闭包读的是当下的文档与派生信息 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 建一次就够 ⇒⇒ 端口会读到旧文档 ⇒⇒ 切 Tab 后位置错 ⇒⇒ ⇒④
 *
 * **帧末结算读 ref，不读闭包** ⇒⇒ rAF 捕获的是排队那一刻的渲染 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 换文档后会读到旧的 ⇒⇒ ⇒④
 */
export function usePositionSync({
  ports,
  currentDocId,
  gate,
  onChapterChanged,
}: PositionSyncOptions): PositionSyncEngine {
  /**
   * **端口的当下那一份** ⇒⇒ 每次渲染换最新 ⇒⇒ ⇒④
   */
  const portsRef = useRef(ports);
  portsRef.current = ports;
  const viewSyncRef = useRef<ViewSync | null>(null);
  if (!viewSyncRef.current)
    viewSyncRef.current = createViewSync({
      /**
       * **当前是哪份文档** ⇒⇒ 端口答 ⇒⇒ ⇒④
       *
       * **为什么不是事件** ⇒⇒ 事件可以忘派 ⇒⇒ 端口问不到就没有 ⇒⇒ ⇒④（`INV-SYNC-1` ✓）
       */
      currentDocId: () => portsRef.current.currentDocId(),
      measureEditor: () => portsRef.current.measureEditor(),
      measurePreview: () => portsRef.current.measurePreview(),
      placeEditor: (line, pixel) => portsRef.current.placeEditor(line, pixel),
      alignPreview: (line) => portsRef.current.alignPreview(line),
    });
  const viewSync = viewSyncRef.current;
  /**
   * **帧末结算** ⇒ ⇒ 一帧只写一次 ⇒ ⇒ 一次只写一栏 ⇒ ⇒ ⇒④
   *
   * **为什么不能在滚动事件里写** ⇒ ⇒ 同一拍里用户先滚编辑器再滚预览 ⇒⇒ ⇒④
   * ⇒⇒ 先处理的那条立刻写出去 ⇒⇒ 后一条的用户滚动就被抹掉 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 帧末才写 ⇒⇒ 写的是**最后一条用户意图** ⇒⇒ ⇒④
   */
  const settleFrame = useRef<number | null>(null);
  /**
   * **当下的那一份文档** ✓ ⇒⇒ 帧末结算读它 ⇒⇒ ⇒④
   *
   * **为什么不读闭包里的** ⇒⇒ rAF 捕获的是排队那一刻的渲染 ⇒⇒ 换文档后会读到旧的 ⇒⇒ ⇒④
   */
  const currentDocIdRef = useRef(currentDocId);
  currentDocIdRef.current = currentDocId;
  const settleSync = () => {
    settleFrame.current = null;
    const docId = currentDocIdRef.current;
    if (!docId) return;
    const result = viewSync.settle();
    /**
     * **大纲当前章节跟着事实走** ⇒ ⇒ 事实的章节变了才改 ⇒ ⇒ ⇒④（`INV-SYNC-9` ✓）
     */
    if (result.chapterChanged) onChapterChanged(viewSync.truth(docId).chapter);
    /**
     * **放置写到了输入视图 ⇒ ⇒ 清空它** ⇒ ⇒ 放置不成为同步的源 ⇒ ⇒ ⇒④（`INV-SYNC-7` ✓）
     */
    const inputView = gate.inputView();
    if (inputView && inputView !== 'outline' && result.placed.includes(inputView))
      gate.clearInputView();
  };
  const scheduleSettle = () => {
    if (settleFrame.current !== null) return;
    settleFrame.current = requestAnimationFrame(settleSync);
  };
  useEffect(
    () => () => {
      if (settleFrame.current !== null) cancelAnimationFrame(settleFrame.current);
    },
    [],
  );
  return {viewSync, scheduleSettle};
}

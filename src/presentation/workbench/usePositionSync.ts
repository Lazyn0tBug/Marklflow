import {useEffect, useRef} from 'react';
import {createViewSync, type ViewSync, type ViewSyncPorts} from '../../application/sync/viewSync';
import type {GateView} from '../../application/input/inputGate';

/**
 * **位置同步的引擎** ✓ ⇒⇒ 事实 ＋ 帧末结算 ＋ 它的生命周期 ⇒⇒⇒④（总体设计 §4.3.3、§4.3.6 ✓）
 *
 * **为什么在展示层** ✓ ⇒⇒ 它是 React 的生命周期 ⇒⇒ 应用层的子目录都是纯模块 ⇒⇒⇒④
 * ⇒⇒ 事实本身在 `application/sync/` ⇒⇒ 纯的、可单测的 ⇒⇒⇒④
 *
 * **三段里的第一段** ⇒⇒ 引擎（这里）⇒⇒ 触发（U3b）⇒⇒ 视图事件（U3c）⇒⇒⇒④
 * ⇒⇒ 后两段只依赖引擎的出口 ⇒⇒⇒④
 */

/** **门限要的那两样** ✓ ⇒⇒ 输入视图、清空它 ⇒⇒⇒④ */
export interface PositionGate {
  /** **当前是哪一栏的输入** ✓ ⇒⇒⇒④ */
  readonly inputView: () => GateView | null;
  /** **放置写到了输入视图 ⇒⇒ 清空它** ✓ ⇒⇒⇒④ */
  readonly clearInputView: () => void;
}

/** **引擎的输入** ⇒⇒ 三项 ⇒⇒⇒④ */
export interface PositionSyncOptions {
  /** **测量与放置的端口** ⇒⇒ 由应用给 ⇒⇒ 它读应用的手势与派生信息 ⇒⇒⇒④ */
  readonly ports: ViewSyncPorts;
  /**
   * **当前是哪份文档** ⇒⇒ **从会话读** ⇒⇒⇒④
   *
   * **为什么是读不是值** ⇒⇒ 帧末结算在 rAF 里跑 ⇒⇒ 值会被捕获在排队那一刻 ⇒⇒⇒④
   * ⇒⇒ 切 Tab 后会读到旧的 ⇒⇒⇒④
   */
  readonly currentDocId: () => string;
  /** **输入门限** ⇒⇒ 放置写到了输入视图就清空它 ⇒⇒⇒④ */
  readonly gate: PositionGate;
}

/** **引擎的出口** ⇒⇒⇒④ */
export interface PositionSyncEngine {
  /** **事实** ⇒⇒ 触发与视图事件都经它派发 ⇒⇒⇒④ */
  readonly viewSync: ViewSync;
  /** **排一帧的结算** ⇒⇒ 一帧只写一次 ⇒⇒⇒④ */
  readonly scheduleSettle: () => void;
  /**
   * **当前章节** ✓ ⇒⇒ 事实里那份 ⇒⇒⇒④
   *
   * **为什么是读数不是事件** ⇒⇒ 事件可以忘派 ⇒⇒ 读数问就有 ⇒⇒⇒④
   * ⇒⇒ 章节归事实（`INV-SYNC-9`）⇒⇒ 应用只读它 ⇒⇒⇒④
   */
  readonly currentChapter: () => string | null;
  /**
   * **订阅章节的变化** ✓ ⇒⇒ 只为让界面重渲染 ⇒⇒⇒④
   *
   * **为什么要有订阅** ⇒⇒ 读数不会自己让界面重渲染 ⇒⇒⇒④
   * ⇒⇒ 但触发重渲染的**不是章节本身** ⇒⇒ 订阅只是信号 ⇒⇒⇒④
   */
  readonly subscribeChapter: (listener: () => void) => () => void;
}

/**
 * **事实的引擎** ✓ ⇒⇒ 建事实、帧末结算、退出时取消那一帧 ⇒⇒⇒④
 *
 * **端口每次渲染都要换新的** ⇒⇒ 端口闭包读的是当下的文档与派生信息 ⇒⇒⇒④
 * ⇒⇒ 建一次就够 ⇒⇒ 端口会读到旧文档 ⇒⇒ 切 Tab 后位置错 ⇒⇒⇒④
 *
 * **帧末结算读 ref，不读闭包** ⇒⇒ rAF 捕获的是排队那一刻的渲染 ⇒⇒⇒④
 * ⇒⇒ 换文档后会读到旧的 ⇒⇒⇒④
 */
export function usePositionSync({
  ports,
  currentDocId,
  gate,
}: PositionSyncOptions): PositionSyncEngine {
  /**
   * **端口的当下那一份** ⇒⇒ 每次渲染换最新 ⇒⇒⇒④
   */
  const portsRef = useRef(ports);
  portsRef.current = ports;
  const viewSyncRef = useRef<ViewSync | null>(null);
  if (!viewSyncRef.current)
    viewSyncRef.current = createViewSync({
      /**
       * **当前是哪份文档** ⇒⇒ 端口答 ⇒⇒⇒④
       *
       * **为什么不是事件** ⇒⇒ 事件可以忘派 ⇒⇒ 端口问不到就没有 ⇒⇒⇒④（`INV-SYNC-1` ✓）
       */
      currentDocId: () => portsRef.current.currentDocId(),
      measureEditor: () => portsRef.current.measureEditor(),
      measurePreview: () => portsRef.current.measurePreview(),
      chapterAt: (line) => portsRef.current.chapterAt(line),
      placeEditor: (line, pixel) => portsRef.current.placeEditor(line, pixel),
      alignPreview: (line) => portsRef.current.alignPreview(line),
    });
  const viewSync = viewSyncRef.current;
  /**
   * **帧末结算** ⇒⇒ 一帧只写一次 ⇒⇒ 一次只写一栏 ⇒⇒⇒④
   *
   * **为什么不能在滚动事件里写** ⇒⇒ 同一拍里用户先滚编辑器再滚预览 ⇒⇒⇒④
   * ⇒⇒ 先处理的那条立刻写出去 ⇒⇒ 后一条的用户滚动就被抹掉 ⇒⇒⇒④
   * ⇒⇒ 帧末才写 ⇒⇒ 写的是**最后一条用户意图** ⇒⇒⇒④
   */
  const settleFrame = useRef<number | null>(null);
  /**
   * **章节的订阅者** ✓ ⇒⇒ 事实的章节变了就通知 ⇒⇒⇒④
   */
  const chapterListeners = useRef(new Set<() => void>());
  const settleSync = () => {
    settleFrame.current = null;
    /**
     * **当下的那一份文档** ✓ ⇒⇒ 从会话读 ⇒⇒⇒④
     *
     * **为什么不缓存** ⇒⇒ rAF 捕获的是排队那一刻的渲染 ⇒⇒ 缓存的值会过期 ⇒⇒⇒④
     */
    const docId = currentDocId();
    if (!docId) return;
    const result = viewSync.settle();
    /**
     * **大纲当前章节跟着事实走** ⇒⇒ 事实的章节变了才改 ⇒⇒⇒④（`INV-SYNC-9` ✓）
     */
    if (result.chapterChanged) for (const listener of [...chapterListeners.current]) listener();
    /**
     * **放置写到了输入视图 ⇒⇒ 清空它** ⇒⇒ 放置不成为同步的源 ⇒⇒⇒④（`INV-SYNC-7` ✓）
     *
     * **大纲与对话框不在此列** ✓：放置从不写它们 ✓ ⇒⇒ 会话保持到下一份输入 ✓（CI-34 ✓）。
     */
    const inputView = gate.inputView();
    if (
      inputView &&
      inputView !== 'outline' &&
      inputView !== 'dialog' &&
      result.placed.includes(inputView)
    )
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
  return {
    viewSync,
    scheduleSettle,
    currentChapter: () => {
      const docId = currentDocId();
      return docId ? viewSync.truth(docId).chapter : null;
    },
    subscribeChapter: (listener: () => void) => {
      chapterListeners.current.add(listener);
      return () => {
        chapterListeners.current.delete(listener);
      };
    },
  };
}

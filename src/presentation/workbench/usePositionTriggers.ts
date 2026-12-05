import {useEffect, useLayoutEffect} from 'react';
import type {ViewSync} from '../../application/sync/viewSync';
import type {PreviewView} from '../../core/platform/web/workbenchPreviewRuntime';

/**
 * **位置同步的程序侧触发** ✓ ⇒⇒ 内容同步成立、文档切换、同步开关 ⇒⇒ ⇒④（总体设计 §4.3.6 ✓）
 *
 * **三段里的第二段** ⇒⇒ 引擎（U3a）⇒⇒ 触发（这里）⇒⇒ 视图事件（U3c）⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 这一段只依赖引擎的出口 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 用户一侧的视口变化（U3c）⇒⇒ ⇒④ ⇒⇒ 同步关着时预览自己的位置（U4）⇒⇒ ⇒④
 */

/** **引擎的出口** ⇒⇒ 触发经它派发 ⇒⇒ ⇒④ */
export interface TriggerSync {
  readonly viewSync: ViewSync;
  readonly scheduleSettle: () => void;
}

/** **当前是哪一份文档** ⇒⇒ 同一个来源 ⇒⇒ ⇒④ */
export interface TriggerDocument {
  readonly id: string;
  /** **文档加载了没有** ⇒⇒ 没有就没什么可对齐的 ⇒⇒ ⇒④ */
  readonly loaded: boolean;
}

/** **预览的状态** ⇒⇒ 同一个来源：预览 ⇒⇒ ⇒④ */
export interface TriggerPreview {
  readonly view: PreviewView;
  /** **两侧是不是同一份内容** ⇒⇒ 基线判据在应用侧 ⇒⇒ ⇒④ */
  readonly contentSynced: boolean;
  /**
   * **预览的容器在不在** ⇒⇒ 不在就量不出映射 ⇒⇒ ⇒④
   *
   * **为什么是取值而不是元素** ⇒⇒ 元素在渲染时还没挂上 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 渲染读到的是上一帧的值 ⇒⇒ 预览刚显示出来时会是空的 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 取值 ⇒⇒ 效果运行时问 ⇒⇒ 那时才是真的 ⇒⇒ ⇒④
   */
  readonly container: () => Element | null;
  /** **预览显示着没有** ⇒⇒ ⇒④ */
  readonly shown: boolean;
}

/** **触发的输入** ⇒⇒ 五项 ⇒⇒ ⇒④ */
export interface PositionTriggerOptions {
  readonly sync: TriggerSync;
  readonly doc: TriggerDocument;
  readonly preview: TriggerPreview;
  readonly syncScroll: boolean;
  readonly kind: string;
}

/**
 * **程序一侧的三个触发** ✓ ⇒⇒ 事实据此知道该重做 ⇒⇒ ⇒④
 *
 * **依赖原样搬** ⇒⇒ 内容同步那一个仍是文档、产物状态、产物引用、内容身份、显隐、档位 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 不顺手补 `syncScroll` ⇒⇒ 补了就是改行为 ⇒⇒ ⇒④
 */
export function usePositionTriggers({
  sync,
  doc,
  preview,
  syncScroll,
  kind,
}: PositionTriggerOptions): void {
  const {viewSync, scheduleSettle} = sync;
  const {view, contentSynced, container, shown} = preview;

  /**
   * **内容同步成立** ⇒ ⇒ 事实据此知道内容是不是同一份 ⇒ ⇒ ⇒④（`INV-SYNC-17` ✓）
   *
   * **它只关联内容同步** ✓ ⇒⇒ 内容同步 ready 之后才做 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒④ **视口与显隐不在这条线上** ✓ ⇒⇒ 它们走内容同步 ✓ ⇒⇒ ⇒④
   *
   * **为什么依赖里只有内容维度** ✓ ⇒⇒ 文档 ✓ 修订 ✓ 档位 ✓ 产物 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 视口与显隐挂在位置同步上 ⇒⇒ 就是**接错了管道** ✓ ⇒⇒ ⇒④
   *
   * **基线不成立就不做** ✓ ⇒⇒ 两侧不是同一份内容 ⇒⇒ 同一行指的不是同一段文字 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 依赖里有 `previewView.state` ⇒⇒ 就绪后自动重做 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 依赖里有 `previewView.mdHash` ⇒⇒ 内容身份换了就自动重做 ✓ ⇒⇒ ⇒④
   */
  useLayoutEffect(() => {
    if (!doc.loaded || !shown) return;
    if (!container()) return;
    viewSync.dispatch({type: 'content-synced', synced: contentSynced});
    /**
     * **预览有了可测量的映射** ⇒ ⇒ 事实欠着一次对齐 ⇒ ⇒ ⇒④（`INV-SYNC-18` ✓）
     */
    if (contentSynced) viewSync.dispatch({type: 'preview-alignable'});
    /**
     * **结算不挑哪一栏在场** ⇒⇒ 事实够用就行 ⇒⇒ ⇒④
     *
     * **为什么** ⇒⇒ 编辑器不在场时预览也要对齐 ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 卡着编辑器 ⇒⇒ 那一栏不在就不结算 ⇒⇒ 预览永远对不齐 ⇒⇒ ⇒④
     */
    if (contentSynced && syncScroll) {
      /**
       * **内容变了 ⇒ ⇒ 按当前状态重新对齐** ✓ ⇒⇒ ⇒④（设计 §4.3.3 ✓）⇒⇒ ⇒④
       *
       * **这不是一次用户动作** ⇒⇒ 编辑器是内容的权威 ⇒⇒ 由它定位置 ⇒⇒ ⇒④
       */
      scheduleSettle();
    }
  }, [doc.id, view.state, view.referenceId, view.mdHash, shown, kind]);

  /**
   * **切到哪一份文档** ⇒ ⇒ 按当前状态重新对齐 ⇒ ⇒ ⇒④（`INV-SYNC-1` ✓）
   *
   * **事实自己知道现在是哪一份** ⇒⇒ 端口答 ⇒⇒ 应用只说要结算 ⇒⇒ ⇒④
   */
  useEffect(() => {
    if (!doc.id) return;
    scheduleSettle();
  }, [doc.id]);

  /**
   * **同步开关** ⇒ ⇒ 事实知道它 ⇒ ⇒ ⇒④（`INV-SYNC-18` ✓）
   *
   * **打开的那一刻 ⇒ ⇒ 预览对齐编辑器** ⇒⇒ 按当前状态，不追认 ⇒⇒ ⇒④（`INV-SYNC-10` ✓）
   */
  useEffect(() => {
    viewSync.dispatch({type: 'sync-enabled', enabled: syncScroll});
    scheduleSettle();
  }, [syncScroll]);
}

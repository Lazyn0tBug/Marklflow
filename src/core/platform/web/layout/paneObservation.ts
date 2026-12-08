/**
 * **面板读数的观察器**（测量层第 3 条 `pane-geometry`）⇒⇒ 端口 `PaneReadings` 的订阅那一半 ⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 窄不窄与面板几何都是**读数** ⇒⇒ 读数不存（测量层 §2.1）⇒⇒ ⇒④（`INV-WB-9` ✓）
 * ⇒⇒ ⇒⇒ **唯一允许的缓存** ⇒⇒ 一次测量的结果、观察器负责失效 ⇒⇒ **缓存与失效同处** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **所以缓存住在这里，不住在上层** ⇒⇒ 上层拿的是"当下的那一份" ⇒⇒ ⇒④
 *
 * **谁在问** ⇒⇒ 上层经 `useSyncExternalStore` 订阅 ⇒⇒ 变了就重画 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 显隐的判断 ⇒⇒ 那是应用层的纯规则（`application/workbench/layout.ts`）⇒⇒ ⇒④
 */
import type {PaneGeometry} from '../../../model/paneSplit';
import {createPaneReadings} from './paneReadings';
import type {PaneReadings} from '../../../../application/layout/readings';

/** **一次面板读数** ✓ ⇒⇒ 窄不窄 ＋ 几何 ⇒⇒ ⇒④ */
export interface PaneReading {
  /** **窄不窄** ✓ ⇒⇒ 两个面板的下限都放不下 ⇒⇒ ⇒④ */
  readonly narrow: boolean;
  /** **面板几何** ✓ ⇒⇒ 下限、分隔条、窄屏阈值 ⇒⇒ ⇒④ */
  readonly geometry: PaneGeometry;
}

/** **观察器的出口** ✓ ⇒⇒ ⇒④ */
export interface PaneObservation {
  /**
   * **当下的那一份读数** ✓ ⇒⇒ 缓存住在这里 ⇒⇒ 没变就是同一个对象 ⇒⇒ ⇒④
   *
   * **为什么可以返回同一个对象** ⇒⇒ `useSyncExternalStore` 要快照恒等 ⇒⇒ ⇒④
   */
  current(): PaneReading;
  /** **订阅变动** ⇒⇒ 返回退订 ⇒⇒ ⇒④ */
  subscribe(listener: () => void): () => void;
  /**
   * **挂上工作台那个元素** ✓ ⇒⇒ 换元素就换观察器 ⇒⇒ ⇒④
   *
   * **为什么是接上去而不是造的时候给** ⇒⇒ 元素是渲染之后才有的 ⇒⇒ ⇒④
   */
  attach(element: Element | null): void;
}

/** **还没有挂上时的读数** ✓ ⇒⇒ 量不到就是量不到 ⇒⇒ 不假装有 ⇒⇒ ⇒④ */
const EMPTY: PaneReading = {
  narrow: false,
  geometry: {minimumPaneWidth: 0, splitHandleWidth: 0, narrowThreshold: 0},
};

/**
 * **造一个观察器** ✓ ⇒⇒ ⇒④
 *
 * **缓存与失效同处** ⇒⇒ 缓存住在这个对象里 ⇒⇒ 失效由它自己的观察器做 ⇒⇒ ⇒④
 */
export function observePaneLayout(): PaneObservation {
  let reading: PaneReading = EMPTY;
  let readings: PaneReadings | undefined;
  let observer: ResizeObserver | undefined;
  const listeners = new Set<() => void>();

  /**
   * **量一次** ✓ ⇒⇒ 量不到就留着上一次 ⇒⇒ ⇒④
   *
   * **没变就不通知** ⇒⇒ 订阅者不会为一次空测量重画 ⇒⇒ ⇒④
   */
  const measure = () => {
    if (!readings) return;
    const geometry = readings.geometry();
    const narrow = readings.narrow();
    if (!geometry && narrow === null) return;
    const next: PaneReading = {
      narrow: narrow === null ? reading.narrow : narrow,
      geometry: geometry ?? reading.geometry,
    };
    if (
      next.narrow === reading.narrow &&
      next.geometry.minimumPaneWidth === reading.geometry.minimumPaneWidth &&
      next.geometry.splitHandleWidth === reading.geometry.splitHandleWidth &&
      next.geometry.narrowThreshold === reading.geometry.narrowThreshold
    )
      return;
    reading = next;
    for (const listener of [...listeners]) listener();
  };

  return {
    current: () => reading,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    attach(element: Element | null) {
      observer?.disconnect();
      observer = undefined;
      readings = undefined;
      if (!element) return;
      readings = createPaneReadings(element);
      /**
       * **先量一次** ⇒⇒ 挂上就有读数 ⇒⇒ 不用等第一次尺寸变化 ⇒⇒ ⇒④
       */
      measure();
      observer = new ResizeObserver(measure);
      observer.observe(element);
    },
  };
}

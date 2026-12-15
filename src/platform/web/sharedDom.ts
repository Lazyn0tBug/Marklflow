import {SharedDom} from '@marklflow/engine/scheduling';
export type {DomScheduling, DomPriority} from '@marklflow/engine/scheduling';
/**
 * One Web DOM entry shared by preview and export engines as their adapters migrate.
 * **装配归平台层** ✓：类在引擎（`render/domScheduling` ✓），这里只用**宿主的计时器**构造单例 ✓
 * ⇒⇒ 引擎不知道宿主 ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) R3 ✓）。
 * 引擎侧经 `enginePorts().scheduler` 取**同一个实例** ✓ ⇒⇒ 仍然只有一个 DOM 属主 ✓。
 */
export const sharedDom = new SharedDom({
  now: () => performance.now(),
  schedule: (ms, callback) => {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  },
});

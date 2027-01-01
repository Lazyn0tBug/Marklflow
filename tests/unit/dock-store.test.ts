import {describe, expect, it, vi} from 'vitest';
import {
  getDockRatio,
  setDockRatio,
  subscribeDockRatio,
} from '../../src/application/workspace/dockStore';

/**
 * **工具坞的比例事实源** ✓：值去重即节流 ✓（滚动事件按帧到达 ✓ 无需第二层节流 ✓）。
 */

describe('dockStore', () => {
  it('写后读一致；同值不通知；钳制在 0..1（毛边与 NaN 都进不来）', () => {
    const seen: number[] = [];
    const unsubscribe = subscribeDockRatio(() => seen.push(getDockRatio().ratio));
    setDockRatio(0.5);
    expect(getDockRatio().ratio).toBe(0.5);
    setDockRatio(0.5);
    setDockRatio(1.2);
    setDockRatio(-3);
    setDockRatio(Number.NaN);
    // 1.2 钳到 1 ✓；-3 钳到 0 ✓；NaN 拒收 ✓；0 与 0.5→1→0 各通知一次 ✓。
    expect(getDockRatio().ratio).toBe(0);
    expect(seen).toEqual([0.5, 1, 0]);
    unsubscribe();
  });

  it('退订后不再收通知', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeDockRatio(listener);
    unsubscribe();
    setDockRatio(0.7);
    expect(listener).not.toHaveBeenCalled();
  });
});

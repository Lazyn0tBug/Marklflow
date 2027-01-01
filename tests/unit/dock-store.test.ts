import {describe, expect, it, vi} from 'vitest';
import {
  getDockPlacement,
  getDockRatio,
  setDockPlacement,
  setDockRatio,
  subscribeDockPlacement,
  subscribeDockRatio,
} from '../../src/application/workspace/dockStore';

/**
 * **工具坞的事实源** ✓：比例值去重即节流 ✓（滚动事件按帧到达 ✓ 无需第二层节流 ✓）；
 * 停靠位置同址存放 ✓（组件与会话写入方共享一份 ✓）。
 * 停靠位置是模块级单例且无"回到未记"的通道 ⇒⇒ 用例按文件隔离（vitest 每文件独立模块注册表 ✓），
 * 不做用例间复位。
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

  it('停靠位置：写后读一致，同位去重，异位各通知一次（缘停靠与自由点两类）', () => {
    const seen = {count: 0};
    const unsubscribe = subscribeDockPlacement(() => {
      seen.count += 1;
    });
    expect(getDockPlacement()).toBeUndefined();
    setDockPlacement({kind: 'edge', edge: 'right', offset: 200});
    expect(getDockPlacement()).toEqual({kind: 'edge', edge: 'right', offset: 200});
    setDockPlacement({kind: 'edge', edge: 'right', offset: 200});
    expect(seen.count).toBe(1);
    setDockPlacement({kind: 'edge', edge: 'bottom', offset: 200});
    setDockPlacement({kind: 'edge', edge: 'bottom', offset: 240});
    // 同缘同偏移不通知 ✓ 换缘 ✓ 换偏移 ✓ 各通知一次 ✓。
    expect(seen.count).toBe(3);
    setDockPlacement({kind: 'free', x: 400, y: 300});
    setDockPlacement({kind: 'free', x: 400, y: 300});
    // 自由点同位不通知 ✓ 换点通知 ✓。
    expect(getDockPlacement()).toEqual({kind: 'free', x: 400, y: 300});
    expect(seen.count).toBe(4);
    unsubscribe();
  });
});

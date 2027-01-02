import {describe, expect, it} from 'vitest';
import {
  ARC_RADIUS,
  ARC_WIDTH,
  BAND_WIDTH,
  centerOf,
  clampToViewport,
  DIAL_RADIUS,
  DRAG_THRESHOLD,
  defaultDockPlacement,
  EDGE_INSET,
  HOVER_REVEAL_MS,
  magnetize,
  ORBIT,
  R,
  REST_HIT_RADIUS,
  SEAT,
  SNAP_ZONE,
  STATUS_BAR,
  TOP_SAFE,
  type Viewport,
} from '../../src/components/workbench/dockGeometry';

/**
 * **工具盘几何与落位契约** ✓：逐条钉住 `docs/specs/command-dock.md` §1 半径表与 §2 交互规则 ✓。
 * 阈值或半径改动先红这里，不等 e2e ✓。
 */

const VP: Viewport = {width: 1280, height: 720};

describe('半径表（规格 §1）', () => {
  it('弧骑在盘缘接缝上：中线 = 盘缘，内外各半宽', () => {
    expect(ARC_RADIUS).toBe(DIAL_RADIUS);
    expect(ARC_RADIUS - ARC_WIDTH / 2).toBe(DIAL_RADIUS - 1.5);
    expect(ARC_RADIUS + ARC_WIDTH / 2).toBe(DIAL_RADIUS + 1.5);
  });

  it('垫圈内缘缩进盘缘之下 1px（双 AA 缝不叠同半径），外缘在包络之内', () => {
    const inner = ORBIT - BAND_WIDTH / 2;
    const outer = ORBIT + BAND_WIDTH / 2;
    expect(inner).toBe(DIAL_RADIUS - 1);
    expect(outer).toBeLessThan(R);
  });

  it('座位坐在垫圈轨道上且互相不重叠（四座位等分）', () => {
    const chord = 2 * ORBIT * Math.sin(Math.PI / 4);
    expect(chord).toBeGreaterThan(SEAT);
    expect(ORBIT - SEAT / 2).toBeGreaterThan(ARC_RADIUS + ARC_WIDTH / 2);
  });

  it('静息命中圆罩住可见指示（弧外缘）且小于包络', () => {
    expect(REST_HIT_RADIUS).toBeGreaterThanOrEqual(ARC_RADIUS + ARC_WIDTH / 2);
    expect(REST_HIT_RADIUS).toBeLessThan(R);
  });
});

describe('默认落点（规格：右下角）', () => {
  it('下缘贴右：offset = 视口宽 − 边距 − 包络半径', () => {
    expect(defaultDockPlacement(VP)).toEqual({
      kind: 'edge',
      edge: 'bottom',
      offset: VP.width - EDGE_INSET - R,
    });
  });

  it('换算后盘底贴状态栏让位线、盘缘贴右', () => {
    const center = centerOf(defaultDockPlacement(VP), VP);
    expect(center.y + R).toBe(VP.height - STATUS_BAR - EDGE_INSET);
    expect(center.x + R).toBe(VP.width - EDGE_INSET);
  });
});

describe('近缘磁吸（规格 §2：SNAP_ZONE 内才吸，两缘取近，否则自由停放）', () => {
  it('距下缘 < SNAP_ZONE：吸下缘，offset = 落点 x', () => {
    const x = 256;
    const y = VP.height - SNAP_ZONE + 1;
    expect(magnetize(x, y, VP)).toEqual({kind: 'edge', edge: 'bottom', offset: x});
  });

  it('距右缘 < SNAP_ZONE：吸右缘，offset = 落点 y', () => {
    const x = VP.width - SNAP_ZONE + 1;
    const y = 400;
    expect(magnetize(x, y, VP)).toEqual({kind: 'edge', edge: 'right', offset: y});
  });

  it('两条都进区：取更近的那条', () => {
    // 距右 5、距下 10 ⇒⇒ 右更近 ⇒⇒ 吸右。
    expect(magnetize(VP.width - 5, VP.height - 10, VP)).toEqual({
      kind: 'edge',
      edge: 'right',
      offset: VP.height - 10,
    });
    // 距下 5、距右 10 ⇒⇒ 下更近 ⇒⇒ 吸下。
    expect(magnetize(VP.width - 10, VP.height - 5, VP)).toEqual({
      kind: 'edge',
      edge: 'bottom',
      offset: VP.width - 10,
    });
  });

  it('恰在 SNAP_ZONE 边界（距离 = 16）：不吸附（规则是严格小于）', () => {
    expect(magnetize(400, VP.height - SNAP_ZONE, VP)).toEqual({
      kind: 'free',
      x: 400,
      y: VP.height - SNAP_ZONE,
    });
  });

  it('离开磁吸区：自由停放，原始坐标原样保留', () => {
    expect(magnetize(400, 300, VP)).toEqual({kind: 'free', x: 400, y: 300});
  });
});

describe('钳制（INV-DOCK-5：不出界）', () => {
  it('自由点钳回视口：x ∈ [R, vw−R]，y ∈ [TOP_SAFE+R, vh−STATUS_BAR−R]', () => {
    const clamped = centerOf({kind: 'free', x: -100, y: 5000}, VP);
    expect(clamped.x).toBe(R);
    expect(clamped.y).toBe(VP.height - STATUS_BAR - R);
    const otherSide = centerOf({kind: 'free', x: 5000, y: -100}, VP);
    expect(otherSide.x).toBe(VP.width - R);
    expect(otherSide.y).toBe(TOP_SAFE + R);
  });

  it('右缘停靠偏移钳在顶部安全距与状态栏让位线之间', () => {
    expect(centerOf({kind: 'edge', edge: 'right', offset: 0}, VP).y).toBe(TOP_SAFE + R);
    expect(centerOf({kind: 'edge', edge: 'right', offset: 5000}, VP).y).toBe(
      VP.height - STATUS_BAR - R,
    );
  });

  it('下缘停靠偏移钳在左右包络之间', () => {
    expect(centerOf({kind: 'edge', edge: 'bottom', offset: -50}, VP).x).toBe(R);
    expect(centerOf({kind: 'edge', edge: 'bottom', offset: 5000}, VP).x).toBe(VP.width - R);
  });

  it('缩放钳制只改越界值：界内位置原样返回', () => {
    const inside = {kind: 'free', x: 400, y: 300} as const;
    expect(clampToViewport(inside, VP)).toEqual(inside);
    const edgeInside = {kind: 'edge', edge: 'bottom', offset: 256} as const;
    expect(clampToViewport(edgeInside, VP)).toEqual(edgeInside);
  });
});

describe('交互阈值（规格 §2 数值）', () => {
  it('拖动判别 4px、悬停展开 1s、磁吸区 16px', () => {
    expect(DRAG_THRESHOLD).toBe(4);
    expect(HOVER_REVEAL_MS).toBe(1000);
    expect(SNAP_ZONE).toBe(16);
  });
});

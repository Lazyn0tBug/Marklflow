import type {DockPlacement} from '../../application/workspace/dockStore';

/**
 * **工具盘的几何与落位契约** ✓（`docs/specs/command-dock.md` §1/§2 的数值唯一出处 ✓）：
 * 全部函数为纯函数（视口作参数 ✓ 不读 window ✓）⇒⇒
 * `tests/unit/dock-geometry.test.ts` 逐条钉住半径表、磁吸规则与钳制边界 ✓。
 */

/** **视口** ✓：调用方从渲染作用域取（SPA 无 SSR ✓），纯函数不碰 window ✓。 */
export interface Viewport {
  readonly width: number;
  readonly height: number;
}

/** **包络半径** ✓：根容器直径 2R，`rounded-full` 同时裁剪命中区 ✓。 */
export const R = 58;
/** **距边距** ✓：吸缘停靠时盘缘与视口缘的让位。 */
export const EDGE_INSET = 12;
/** **状态栏让位** ✓：底缘轨道在状态栏之上。 */
export const STATUS_BAR = 32;
/** **顶部安全距** ✓：右缘停靠的偏移下限。 */
export const TOP_SAFE = 8;
/** **中心盘半径** ✓（直径 40，JSX 类 `h-10`）。 */
export const DIAL_RADIUS = 20;
/** **进度弧中线半径** ✓：压在盘缘接缝上（规格 §1 半径表 ✓）。 */
export const ARC_RADIUS = DIAL_RADIUS;
/** **进度弧宽** ✓：3px（用户上限 ✓）。 */
export const ARC_WIDTH = 3;
/** **进度弧 SVG 盒的四周留白** ✓：盒子 = 2×(弧半径 + 留白) ✓ 弧心 = 盒心 ✓。 */
export const ARC_BOX_PADDING = 4;
/** **垫圈中线半径** ✓：座位轨道同值 ✓。 */
export const ORBIT = 36.75;
/** **垫圈宽** ✓：内缘 = ORBIT − 宽/2 = 19（缩进盘缘之下 1px ✓）外缘 = 54.5 ✓。 */
export const BAND_WIDTH = 35.5;
/** **座位直径** ✓。 */
export const SEAT = 28;
/** **静息命中圆半径** ✓（直径 56，JSX 类 `h-14`）：罩住可见指示 ✓ 再大就吃内容了 ✓。 */
export const REST_HIT_RADIUS = 28;
/** **悬停展开阈值** ✓：满 1s 展开工具环（触屏长按同路 ✓）。 */
export const HOVER_REVEAL_MS = 1000;
/** **拖动判别阈值** ✓：位移超过它才算拖动，原地松开算点击 ✓。 */
export const DRAG_THRESHOLD = 4;
/** **近缘磁吸区** ✓：落点距右/下缘在此内才吸附（设计工具 4–8px 与窗管 10–30px 的中段 ✓）。 */
export const SNAP_ZONE = 16;

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** **组件默认落点** ✓：下缘贴右（规格"默认停在右下角" ✓）⇒⇒ 渲染兜底与缩放钳制兜底同源 ✓。 */
export const defaultDockPlacement = (viewport: Viewport): DockPlacement => ({
  kind: 'edge',
  edge: 'bottom',
  offset: viewport.width - EDGE_INSET - R,
});

/**
 * **停靠位置换算成盘中心** ✓（渲染用 ✓ 消费方钳制 ✓）：
 * 缘停靠按缘换算、偏移钳制；自由点整体钳回视口（钳制后不出界 ✓ INV-DOCK-5 ✓）。
 */
export const centerOf = (placement: DockPlacement, viewport: Viewport): {x: number; y: number} => {
  const {width: vw, height: vh} = viewport;
  if (placement.kind === 'free') {
    return {
      x: clamp(placement.x, R, vw - R),
      y: clamp(placement.y, TOP_SAFE + R, vh - STATUS_BAR - R),
    };
  }
  if (placement.edge === 'right') {
    return {
      x: vw - EDGE_INSET - R,
      y: clamp(placement.offset, TOP_SAFE + R, vh - STATUS_BAR - R),
    };
  }
  return {y: vh - STATUS_BAR - EDGE_INSET - R, x: clamp(placement.offset, R, vw - R)};
};

/** **记过位置的缩放钳制** ✓：缘停靠钳缘上偏移 ✓ 自由点整体钳回视口 ✓（没记过不写由调用方管 ✓）。 */
export const clampToViewport = (placement: DockPlacement, viewport: Viewport): DockPlacement => {
  const {width: vw, height: vh} = viewport;
  if (placement.kind === 'free') {
    return {
      kind: 'free',
      x: clamp(placement.x, R, vw - R),
      y: clamp(placement.y, TOP_SAFE + R, vh - STATUS_BAR - R),
    };
  }
  return placement.edge === 'right'
    ? {
        kind: 'edge',
        edge: 'right',
        offset: clamp(placement.offset, TOP_SAFE + R, vh - STATUS_BAR - R),
      }
    : {kind: 'edge', edge: 'bottom', offset: clamp(placement.offset, R, vw - R)};
};

/**
 * **松手落位（近缘磁吸）** ✓：落点距右/下缘 < `SNAP_ZONE` 才吸附那条缘（两条都进区取更近的 ✓）；
 * 否则自由停放（原始坐标原样返回 ✓ 钳制在消费方 `centerOf` 做 ✓）。
 * 左缘有侧栏轨、顶缘有顶栏 ⇒⇒ 不设磁点 ✓。
 */
export const magnetize = (x: number, y: number, viewport: Viewport): DockPlacement => {
  const toRight = viewport.width - x;
  const toBottom = viewport.height - y;
  const snapRight = toRight < SNAP_ZONE;
  const snapBottom = toBottom < SNAP_ZONE;
  if (snapRight && (!snapBottom || toRight <= toBottom)) {
    return {kind: 'edge', edge: 'right', offset: y};
  }
  if (snapBottom) {
    return {kind: 'edge', edge: 'bottom', offset: x};
  }
  return {kind: 'free', x, y};
};

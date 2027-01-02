/**
 * **工具盘的事实源** ✓（外部 store ✓，`findQueryStore` 同款先例 ✓；
 * 规格：`docs/specs/command-dock.md` ✓）。两样**会话级**事实（都不持久化 ✓）：
 *
 * **滚动比** ✓：只读既有事实 ✓（INV-DOCK-2 ✓）——双栏与仅预览时 = 预览滚动比
 * （`scrollTop / 滚动范围` ✓），仅编辑时 = 行比（`viewSync` 事实行 ÷ 总行数 ✓），
 * 写谁由 App 的既有滚动入口决定 ✓；值去重即节流 ✓（滚动事件按帧到达 ✓）。
 *
 * **停靠位置** ✓：近缘磁吸后的缘停靠，或视口内自由点 ✓。**位置不进会话快照** ✓（用户裁决：
 * 刷新即回默认右下 ✓）；放在这里是为了跨组件树共享（坞的多次挂载/卸载不丢位置 ✓）。
 * `undefined` = 组件自己的默认 ✓（下缘贴右 ✓）。
 */

/** **盘的停靠位置** ✓：两类——吸在右/下缘上（缘 + 缘上偏移 ✓），或视口内的自由点 ✓（钳制在消费方做 ✓）。 */
export type DockPlacement =
  | {readonly kind: 'edge'; readonly edge: 'right' | 'bottom'; readonly offset: number}
  | {readonly kind: 'free'; readonly x: number; readonly y: number};

export interface DockRatioState {
  /** 0..1 ✓；0 = 顶部/无信息 ✓。 */
  readonly ratio: number;
}

const INITIAL_RATIO: DockRatioState = {ratio: 0};

let ratioState: DockRatioState = INITIAL_RATIO;
const ratioListeners = new Set<() => void>();

export function getDockRatio(): DockRatioState {
  return ratioState;
}

/** **钳到 0..1 再判等** ✓：调用方给的换算可能带一像素的毛边 ✓ 去重发生在钳制之后 ✓。 */
export function setDockRatio(next: number): void {
  const ratio = Math.min(1, Math.max(0, next));
  if (!Number.isFinite(ratio) || ratio === ratioState.ratio) return;
  ratioState = {ratio};
  for (const listener of [...ratioListeners]) listener();
}

export function subscribeDockRatio(listener: () => void): () => void {
  ratioListeners.add(listener);
  return () => ratioListeners.delete(listener);
}

let placement: DockPlacement | undefined;
const placementListeners = new Set<() => void>();

export function getDockPlacement(): DockPlacement | undefined {
  return placement;
}

export function setDockPlacement(next: DockPlacement): void {
  const same =
    placement !== undefined &&
    placement.kind === next.kind &&
    (next.kind === 'edge'
      ? placement.kind === 'edge' &&
        placement.edge === next.edge &&
        placement.offset === next.offset
      : placement.kind === 'free' && placement.x === next.x && placement.y === next.y);
  if (same) return;
  placement =
    next.kind === 'edge'
      ? {kind: 'edge', edge: next.edge, offset: next.offset}
      : {kind: 'free', x: next.x, y: next.y};
  for (const listener of [...placementListeners]) listener();
}

export function subscribeDockPlacement(listener: () => void): () => void {
  placementListeners.add(listener);
  return () => placementListeners.delete(listener);
}

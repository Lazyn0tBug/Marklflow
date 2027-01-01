/**
 * **工具坞的事实源** ✓（外部 store ✓，`findQueryStore` 同款先例 ✓；
 * 规格：`docs/specs/command-dock.md` ✓）。两样事实：
 *
 * **滚动比** ✓：只读既有事实 ✓（INV-DOCK-2 ✓）——双栏与仅预览时 = 预览滚动比
 * （`scrollTop / 滚动范围` ✓），仅编辑时 = 行比（`viewSync` 事实行 ÷ 总行数 ✓），
 * 写谁由 App 的既有滚动入口决定 ✓；值去重即节流 ✓（滚动事件按帧到达 ✓）。
 *
 * **停靠位置** ✓：吸附后的缘 + 缘上偏移 ✓ 坞与会话写入方共享同一份 ✓
 * （提升到这里才能进会话快照 ✓——组件局部状态进不了写会话的那只手 ✓）。
 * `undefined` = 组件自己的默认 ✓（右缘、视口 0.35 高 ✓）。
 */

/**
 * **坞的停靠位置** ✓：吸附后的那条缘 + 缘上偏移 ✓。
 * 与 `src/application/workbench/sessionPort.ts` 的同名接口是**结构孪生** ✓——
 * workspace 与 workbench 是互不通信的纯层（模块边界门 ✓）⇒⇒ 形状各自声明 ✓
 * 靠 App 的写入点（`dock: dockPlacement`）由类型检查对账 ✓。
 */
export interface SessionDockPlacement {
  readonly edge: 'right' | 'bottom';
  readonly offset: number;
}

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

let placement: SessionDockPlacement | undefined;
const placementListeners = new Set<() => void>();

export function getDockPlacement(): SessionDockPlacement | undefined {
  return placement;
}

export function setDockPlacement(next: SessionDockPlacement): void {
  if (next.edge === placement?.edge && next.offset === placement?.offset) return;
  placement = {edge: next.edge, offset: next.offset};
  for (const listener of [...placementListeners]) listener();
}

export function subscribeDockPlacement(listener: () => void): () => void {
  placementListeners.add(listener);
  return () => placementListeners.delete(listener);
}

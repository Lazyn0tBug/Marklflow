/**
 * **工具坞的滚动比事实源** ✓（外部 store ✓，`findQueryStore` 同款先例 ✓；
 * 规格：`docs/specs/command-dock.md` ✓）。
 *
 * **比例只读既有事实** ✓（INV-DOCK-2 ✓）：双栏与仅预览时 = 预览滚动比（`scrollTop / 滚动范围` ✓），
 * 仅编辑时 = 行比（`viewSync` 的事实行 ÷ 总行数 ✓）——写谁由 App 的既有滚动入口决定 ✓
 * （预览滚写入预览比 ✓；编辑滚且预览隐藏时写行比 ✓ ⇒⇒ 双栏下两面互不覆盖 ✓）。
 *
 * **值去重即节流** ✓：滚动事件本就按帧到达 ✓ ⇒⇒ 同一比例不重播 ✓ 不需要第二层节流 ✓。
 */

export interface DockRatioState {
  /** 0..1 ✓；0 = 顶部/无信息 ✓。 */
  readonly ratio: number;
}

const INITIAL: DockRatioState = {ratio: 0};

let state: DockRatioState = INITIAL;
const listeners = new Set<() => void>();

export function getDockRatio(): DockRatioState {
  return state;
}

/** **钳到 0..1 再判等** ✓：调用方给的换算可能带一像素的毛边 ✓ 去重发生在钳制之后 ✓。 */
export function setDockRatio(next: number): void {
  const ratio = Math.min(1, Math.max(0, next));
  if (!Number.isFinite(ratio) || ratio === state.ratio) return;
  state = {ratio};
  for (const listener of [...listeners]) listener();
}

export function subscribeDockRatio(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

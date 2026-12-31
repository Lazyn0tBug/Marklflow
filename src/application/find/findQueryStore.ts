/**
 * **查找会话的共享状态** ✓：查找条写 ✓ 预览读 ✓ ⇒⇒ 两侧各高亮各自的可见文本 ✓
 * （`useSyncExternalStore` 的外部存储形状 ✓，同 StatusBoard/noticeStore 的先例 ✓）。
 *
 * **不进 App** ✓：App 已经是最大的编排面 ✓ 会话是查找条与预览两个人的事 ✓。
 *
 * **`open` 也在这份状态里** ✓：查找条的落点随布局换树位（编辑列底 ⇄ panes 底）⇒⇒
 * React 换位即卸载重挂 ✓ ⇒⇒ **打开与否归外部存储管** ✓ ⇒⇒ 重挂后原样恢复 ✓
 * ⇒⇒ 切布局、切面板都不杀查找会话 ✓（同"查询跨边界"的既有理由 ✓）。
 *
 * **关闭即清空** ✓：查找条关闭时写空 ✓ ⇒⇒ 预览的高亮跟着退场 ✓。
 */

export interface FindQueryState {
  /** 查找条开没开 ✓：重挂后据此恢复 ✓（关着就是关着 ✓）。 */
  readonly open: boolean;
  readonly query: string;
  readonly caseSensitive: boolean;
}

const EMPTY: FindQueryState = {open: false, query: '', caseSensitive: false};

let state: FindQueryState = EMPTY;
const listeners = new Set<() => void>();

export function getFindQuery(): FindQueryState {
  return state;
}

export function setFindQuery(next: FindQueryState): void {
  if (
    next.open === state.open &&
    next.query === state.query &&
    next.caseSensitive === state.caseSensitive
  )
    return;
  state = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeFindQuery(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

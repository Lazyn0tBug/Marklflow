/**
 * **查找查询的共享状态** ✓：查找条写 ✓ 预览读 ✓ ⇒⇒ 两侧各高亮各自的可见文本 ✓
 * （`useSyncExternalStore` 的外部存储形状 ✓，同 StatusBoard/noticeStore 的先例 ✓）。
 *
 * **不进 App** ✓：App 已经是最大的编排面 ✓ 查询是查找条与预览两个人的事 ✓。
 *
 * **关闭即清空** ✓：查找条关闭时写空 ✓ ⇒⇒ 预览的高亮跟着退场 ✓。
 */

export interface FindQueryState {
  readonly query: string;
  readonly caseSensitive: boolean;
}

const EMPTY: FindQueryState = {query: '', caseSensitive: false};

let state: FindQueryState = EMPTY;
const listeners = new Set<() => void>();

export function getFindQuery(): FindQueryState {
  return state;
}

export function setFindQuery(next: FindQueryState): void {
  if (next.query === state.query && next.caseSensitive === state.caseSensitive) return;
  state = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeFindQuery(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

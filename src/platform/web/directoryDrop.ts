import {type DirectoryGrants, type GrantedDirectoryHandle} from './directoryGrants';

/**
 * **把文件夹拖进预览 = 目录授权** ✓（设计《本地资源支持》§16 增补，2026-12-16）。
 *
 * **为什么**：比"点按钮 + 弹目录选择器 + 翻目录"少两步 ✓ ⇒⇒ 拖放手势本身就带授权 ✓
 * ⇒⇒ 与 `pick()` 拿到的句柄同型 ⇒⇒ 后续（换集、重解析、持久化）完全同一套 ✓。
 *
 * **不归它管** ✓：换集与预览重跑（App 的回调 ✓）；文件条目（只认目录 ✓）；
 * Firefox / Safari 没有 `getAsFileSystemHandle` ⇒⇒ 条目被跳过、无事发生 ✓。
 */

/** 拖放条目的最小形状 ✓：不点名 DataTransfer 全型 ⇒⇒ 测试给假条目走同一链 ✓。 */
interface DropItem {
  kind?: string;
  getAsFileSystemHandle?(): Promise<{kind: string} | undefined>;
}
export interface DropLike {
  preventDefault(): void;
  dataTransfer?: {items?: Iterable<DropItem>} | null;
}

/**
 * **收下拖进来的目录** ✓：第一个目录条目生效 ✓（拖一摞只认第一个 ✓——文档只有一个基准目录 ✓）。
 * 句柄经结构化窄转：FSA 目录句柄满足 `GrantedDirectoryHandle` ✓，判据是 `kind` ✓。
 */
export async function adoptDroppedDirectory(
  drop: DropLike,
  grants: DirectoryGrants,
  documentId: string,
): Promise<boolean> {
  drop.preventDefault();
  for (const item of drop.dataTransfer?.items ?? []) {
    const getter = item.getAsFileSystemHandle;
    if (typeof getter !== 'function') continue;
    const handle = await getter.call(item).catch(() => undefined);
    // 结构化窄转 ✓：`kind` 是判据，FSA 目录句柄满足 GrantedDirectoryHandle 的成员 ✓。
    if (handle?.kind === 'directory')
      return grants.adopt(documentId, handle as unknown as GrantedDirectoryHandle);
  }
  return false;
}

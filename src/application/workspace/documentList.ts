import type {DocumentRecord} from '@marklflow/engine/src/model/document';

/**
 * **侧栏的文档列表** ✓ ⇒⇒ 派生式 ✓ ⇒⇒⇒④（工作台模型 §7 ✓）
 *
 * **模型** ⇒⇒ 文档库逐条 ⇒⇒ 已打开的取会话那份（草稿）⇒⇒ 未打开的取库（存盘的那份）⇒⇒⇒④
 *
 * **关系** ⇒⇒ 库是**存储的镜像**（容器的主人）⇒⇒ 会话是**已打开文档的主人** ⇒⇒⇒④
 * ⇒⇒ 这一条只是把两处的读数并成一份列表 ⇒⇒ 它不拥有任何一份 ⇒⇒⇒④
 *
 * **不变量** ⇒⇒ 列表里每个 id 出现一次 ⇒⇒ 顺序取自库（打开时库自己把它移到最前）⇒⇒⇒④
 */

/**
 * **并出侧栏的列表** ✓ ⇒⇒ 库逐条，已打开的换成会话那份 ⇒⇒⇒④
 *
 * **为什么已打开的要换** ⇒⇒ 会话那份是**草稿**（可能还没存盘）⇒⇒ 侧栏要显示的是它 ⇒⇒⇒④
 *
 * **为什么顺序取自库** ⇒⇒ 库是存储的镜像 ⇒⇒ 侧栏的顺序就是存储的顺序 ⇒⇒⇒④
 */
export function documentList(
  library: readonly DocumentRecord[],
  opened: readonly DocumentRecord[],
): DocumentRecord[] {
  const drafts = new Map(opened.map((doc) => [doc.id, doc]));
  return library.map((doc) => drafts.get(doc.id) ?? doc);
}

/**
 * **往源文里插一段** ✓ ⇒⇒ **纯的** ✓ ⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 一段源文 ＋ 一处选区 ＋ 前后两截 ⇒⇒ 新的源文与新的光标位置 ⇒⇒ ⇒④
 *
 * **为什么是一处** ⇒⇒ 工具栏与快捷键是**同一件事** ⇒⇒ ⇒④
 * ⇒⇒ ⇒□ 两处各写一遍 ⇒⇒ 改了一处就漂 ⇒⇒ ⇒□
 * ⇒⇒ ⇒□ **其中一处此前没被测到** ⇒⇒ "选区替换"那条规则只在一处活着 ⇒⇒ ⇒□
 *
 * **规则** ⇒⇒
 * 1. **插入是替换选区** ✓ ⇒⇒ 没选中 ⇒⇒ 放**默认文本** ✓ ⇒⇒ ⇒④
 * 2. **选中了 ⇒⇒ 放的就是选中的那段** ✓ ⇒⇒ 不是默认文本 ✓ ⇒⇒ ⇒④
 * 3. **前后两段原样留下** ✓ ⇒⇒ ⇒④
 * 4. **光标落在插入的那一段之后** ✓ ⇒⇒ ⇒④
 *
 * **出处**：`docs/contracts/toolbar-insertions.json` ✓ ⇒⇒ 契约 `INV-TB-2` ✓ ⇒⇒ ⇒④
 */

/** **插完之后的样子** ✓ ⇒⇒ 源文与光标位置 ✓ ⇒⇒ ⇒④ */
export interface SourceInsertion {
  /** **新的源文** ✓ ⇒⇒ ⇒④ */
  text: string;
  /** **新的光标位置** ✓ ⇒⇒ 落在插入的那一段之后 ✓ ⇒⇒ ⇒④ */
  cursor: number;
}

/**
 * **在选区处插一段** ✓ ⇒⇒ 返回新的源文与新的光标位置 ✓ ⇒⇒ ⇒④
 *
 * **为什么返回光标位置** ⇒⇒ 插完之后光标该在哪 ⇒⇒ 是**同一条规则**的一部分 ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒□ 放在调用方各算一遍 ⇒⇒ 两处又是一次"两份拼法" ✓ ⇒⇒ ⇒□
 */
export function insertAtSelection(
  source: string,
  start: number,
  end: number,
  before: string,
  after = '',
  defaultText = '',
): SourceInsertion {
  // **没选中就放默认文本** ✓ ⇒⇒ 选中就放选中的那段 ✓ ⇒⇒ ⇒④
  const selected = source.substring(start, end) || defaultText;
  return {
    text: source.substring(0, start) + before + selected + after + source.substring(end),
    cursor: start + before.length + selected.length,
  };
}

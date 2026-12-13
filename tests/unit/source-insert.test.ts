import {expect, it} from 'vitest';
import {insertAtSelection} from '../../src/core/model/sourceInsert';

/**
 * **往源文里插一段** ✓ ⇒⇒
 *
 * **这一层是什么** ⇒⇒ 选区 ⇒⇒ 新的源文与新的光标位置 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 这一层是**纯规则** ⇒⇒ 没有替身 ⇒⇒ 跑的就是真实现 ✓ ⇒⇒ ⇒④
 *
 * **为什么这一层值得单测** ⇒⇒ 工具栏与快捷键是**同一件事** ⇒⇒ ⇒④
 * ⇒⇒ ⇒□ 两处各写一遍 ⇒⇒ 改了一处就漂 ⇒⇒ ⇒□
 * ⇒⇒ ⇒□ **"选区替换"那条规则此前一处都没测** ⇒⇒ ⇒□
 *
 * **出处**：`docs/contracts/toolbar-insertions.json` ✓ ⇒⇒ 契约 `INV-TB-2` ✓ ⇒⇒ ⇒④
 */

it('INV-TB-2 replaces the selection with the fragment around it', () => {
  // **契约 `INV-TB-2`** ⇒⇒ 没选中 ⇒⇒ 放**默认文本** ✓ ⇒⇒ ⇒④
  const plain = insertAtSelection('', 0, 0, '*', '*', '斜体文本');
  expect(plain.text).toBe('*斜体文本*');
  // **光标落在插入的那一段之后** ✓ ⇒⇒ ⇒④
  expect(plain.cursor).toBe('*斜体文本'.length);
});

it('INV-TB-2 wraps the selected text instead of the default one', () => {
  // **选中了 ⇒⇒ 放的是选中的那段** ✓ ⇒⇒ 不是默认文本 ✓ ⇒⇒ ⇒④
  // ⇒⇒ ⇒□ 这一条此前**两处实现都没测** ⇒⇒ ⇒□
  const wrapped = insertAtSelection('前面选中的后面', 2, 5, '*', '*', '斜体文本');
  expect(wrapped.text).toBe('前面*选中的*后面');
  // **前后两段原样** ✓ ⇒⇒ ⇒④
  expect(wrapped.text.startsWith('前面')).toBe(true);
  expect(wrapped.text.endsWith('后面')).toBe(true);
  // **光标在插入那段之后** ⇒⇒ 也就是选中的那段之后 ✓ ⇒⇒ ⇒④
  expect(wrapped.cursor).toBe('前面*选中的'.length);
});

it('INV-TB-2 inserts the prefix alone when there is no suffix', () => {
  // **表格那种用法** ⇒⇒ 只有前缀 ⇒⇒ 整段插进去 ✓ ⇒⇒ ⇒④
  const table = insertAtSelection('', 0, 0, '| a |\n');
  expect(table.text).toBe('| a |\n');
  expect(table.cursor).toBe('| a |\n'.length);
});

it('INV-TB-2 leaves the rest of the source alone', () => {
  // **在中间插** ⇒⇒ 前后两段一个字都不动 ✓ ⇒⇒ ⇒④
  const middle = insertAtSelection('一二三四', 2, 2, '【', '】', 'x');
  expect(middle.text).toBe('一二【x】三四');
  // **末尾插** ⇒⇒ 前面那一段不动 ✓ ⇒⇒ ⇒④
  const tail = insertAtSelection('一二', 2, 2, '。');
  expect(tail.text).toBe('一二。');
});

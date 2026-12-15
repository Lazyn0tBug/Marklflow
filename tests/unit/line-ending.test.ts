import {expect, it} from 'vitest';
import {applyLineEnding, detectLineEnding} from '@marklflow/engine/src/model/document';

/**
 * **行尾那一份** ✓ ⇒⇒ 这一层是纯规则 ✓ ⇒⇒ 没有替身 ✓ ⇒⇒⇒④
 * **为什么重要** ⇒⇒ **编辑器的文本框给的是 LF** ✓ ⇒⇒
 * ⇒⇒ 不记打开时是哪种 ⇒⇒ 第一次保存就把 CRLF 文件写成 LF ⇒⇒
 * ⇒⇒ **Windows 用户看到的是整文件 diff** ✓ ⇒⇒⇒④
 * **出处**：`docs/contracts/source-import.json` ✓ ⇒⇒ 契约 `INV-IMPORT-7` ✓ ⇒⇒⇒④
 */

it('INV-IMPORT-7 有 CRLF 就是 CRLF，没有就是 LF', () => {
  expect(detectLineEnding('一行\r\n两行')).toBe('crlf');
  expect(detectLineEnding('一行\n两行')).toBe('lf');
  // **空的与只有一行的** ⇒⇒ 那就是 LF ✓ ⇒⇒⇒④
  expect(detectLineEnding('')).toBe('lf');
  expect(detectLineEnding('只有一行')).toBe('lf');
});

it('INV-IMPORT-7 写回时按那一款换行', () => {
  expect(applyLineEnding('一行\n两行', 'crlf')).toBe('一行\r\n两行');
  expect(applyLineEnding('一行\n两行', 'lf')).toBe('一行\n两行');
  // **缺这一份就是 LF** ✓ ⇒⇒ 旧存下来的文档没有这个字段 ✓ ⇒⇒ 那是 LF ✓ ⇒⇒⇒④
  expect(applyLineEnding('一行\n两行', undefined)).toBe('一行\n两行');
});

it('INV-IMPORT-7 换多少次都是同一份', () => {
  // **幂等** ✓ ⇒⇒ 同一段文字换两次不会变成 CRLFCRLF ✓ ⇒⇒⇒④
  const once = applyLineEnding('一行\n两行', 'crlf');
  expect(applyLineEnding(once, 'crlf')).toBe(once);
  expect(once).toBe('一行\r\n两行');
  // **归一一次再换** ⇒⇒ 不会留下半个 LF 半个 CRLF ✓ ⇒⇒⇒④
  expect(applyLineEnding('一行\r\n两行\n三行', 'crlf')).toBe('一行\r\n两行\r\n三行');
});

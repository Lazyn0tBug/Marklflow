// @vitest-environment node
import {it, expect} from 'vitest';
import {countLines, extractOutline} from '../../src/core/parse/markdown';

/**
 * **文档的派生信息** ✓ ⇒⇒ 大纲与行数一处算 ⇒⇒ ⇒④（总体设计 §4.3.3「主动测量」✓）
 *
 * **为什么单测它们** ✓ ⇒⇒ 它们是纯函数 ⇒⇒ 直接调 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 派生层（`useDocumentDerived`）只做 memo ⇒⇒ 规则在这里 ⇒⇒ ⇒④
 */

it('行数：空文档没有行，一行一行数得对', () => {
  expect(countLines('')).toBe(0);
  expect(countLines('a')).toBe(1);
  expect(countLines('a\nb')).toBe(2);
  // **末尾的换行留一个空行** ✓ ⇒⇒ 那一行也是行 ⇒⇒ ⇒④
  expect(countLines('a\n')).toBe(2);
  expect(countLines('a\nb\nc')).toBe(3);
});

it('大纲：标题按源行排，行号与行数对得上', () => {
  const markdown = ['# 标题', '', '正文', '', '## 子标题', ''].join('\n');
  const outline = extractOutline(markdown);
  expect(outline.map((entry) => entry.text)).toEqual(['标题', '子标题']);
  expect(outline[0]?.line).toBe(1);
  expect(outline[1]?.line).toBe(5);
  // **行号落在文档的行数之内** ✓ ⇒⇒ ⇒④
  for (const entry of outline) expect(entry.line).toBeLessThanOrEqual(countLines(markdown));
});

it('没有标题就没有大纲', () => {
  expect(extractOutline('只有正文\n')).toEqual([]);
});

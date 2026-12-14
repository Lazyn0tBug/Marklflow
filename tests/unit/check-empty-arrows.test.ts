import {expect, it} from 'vitest';
import {
  checkEmptyArrows,
  findEmptyArrowMarkers,
  isEmptyArrowLine,
} from '../../scripts/check-empty-arrows';

/**
 * **空箭头行** ⇒⇒ 这里核的是**规则本身**（喂合成的行）⇒⇒
 * 真文件由 `bun run check:empty-arrows`（在 `lint` 里）逐文件核，打开时违规数为 0 ⇒⇒ ⇒④
 */

it('认得出只剩箭头的那一行', () => {
  expect(isEmptyArrowLine('⇒⇒ ⇒⇒ **⇒⇒ ⇒⇒**')).toBe(true);
  expect(isEmptyArrowLine('⇒⇒ ⇒⇒')).toBe(true);
  expect(isEmptyArrowLine('  * ⇒⇒ ⇒⇒')).toBe(true);
  expect(isEmptyArrowLine('⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒')).toBe(true);
});

it('放过有话的那一行', () => {
  expect(isEmptyArrowLine('⇒⇒ 好话 ⇒⇒ ⇒④')).toBe(false);
  expect(isEmptyArrowLine('⇒⇒ ⇒⇒ **⇒⇒ 探针带 leaving=true** ⇒⇒ ⇒④')).toBe(false);
  expect(isEmptyArrowLine('普通的一行')).toBe(false);
});

it('行尾的 ⇒④ 是句号标记，不算空壳', () => {
  // **去掉 ⇒④ 之后还只剩箭头** ⇒⇒ 那才是空壳 ⇒⇒ ⇒④
  expect(isEmptyArrowLine('⇒⇒ ⇒⇒ ⇒④')).toBe(true);
  expect(isEmptyArrowLine('⇒⇒ 有话 ⇒⇒ ⇒④')).toBe(false);
});

it('不把别的符号当成箭头', () => {
  expect(isEmptyArrowLine('⇒⇒ ⇒⇒ ✓')).toBe(false);
  expect(isEmptyArrowLine('⇒⇒ ⇒⇒ —')).toBe(false);
});

it('报出行号与那句话', () => {
  const [failure] = checkEmptyArrows('docs/x.md', '第一行\n⇒⇒ ⇒⇒ **⇒⇒ ⇒⇒**\n第三行');
  expect(failure).toContain('docs/x.md:2');
  expect(failure).toContain('只剩箭头');
});

it('认得出那个空标记，也认得出只剩它的那一行', () => {
  // **那个标记不是本文的写法** ⇒ ⇒⇒ 仓库里一个都没有 ⇒
  const mark = String.fromCharCode(0x21d2, 0x25a1);
  expect(isEmptyArrowLine(mark)).toBe(true);
  expect(isEmptyArrowLine('  ' + mark + ' ' + mark)).toBe(true);
  const [failure] = findEmptyArrowMarkers('docs/x.md', '第一行\n' + mark + ' 第二行');
  expect(failure).toContain('docs/x.md:2');
  expect(failure).toContain('空标记');
  expect(findEmptyArrowMarkers('docs/x.md', '普通的一行')).toEqual([]);
});

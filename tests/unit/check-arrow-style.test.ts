import {expect, it} from 'vitest';
import {checkArrowStyle} from '../../scripts/check-arrow-style';

/**
 * **箭头写法的门** ✓ ⇒⇒ 这里核的是**规则本身**（喂合成的行）⇒⇒
 * 真文件由 `bun run check:arrow-style`（在 `lint` 里）逐文件核，打开时违规数为 0 ⇒⇒⇒④
 */

const ARROW = String.fromCharCode(0x21d2);
const END = String.fromCharCode(0x2463);
const SPACED = ARROW + ' ' + ARROW;

it('认得出带空格的那一种写法', () => {
  expect(checkArrowStyle('docs/x.md', '一句话 ' + SPACED + ' 后一句')).toHaveLength(1);
  expect(checkArrowStyle('docs/x.md', '一句话 ' + SPACED)).toHaveLength(1);
  expect(checkArrowStyle('docs/x.md', '一句话 ' + SPACED + ' ' + SPACED)).toHaveLength(1);
});

it('放过紧挨着的那一种', () => {
  expect(checkArrowStyle('docs/x.md', '一句话 ' + ARROW + ARROW + ' 后一句')).toEqual([]);
});

it('放过句号标记', () => {
  // **句号标记是「紧挨着的一对 + 空格 + 单个箭头 + 句号」** ⇒⇒⇒④
  // ⇒⇒⇒④ 它不是**旧的那种写法**
  expect(checkArrowStyle('docs/x.md', '一句话 ' + ARROW + ARROW + ' ' + ARROW + END)).toEqual([]);
});

it('报出行号与那句话', () => {
  const [failure] = checkArrowStyle('docs/x.md', '第一行\n一句话 ' + SPACED + ' 后一句');
  expect(failure).toContain('docs/x.md:2');
  expect(failure).toContain('带空格');
});

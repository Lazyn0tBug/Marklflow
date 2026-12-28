import {expect, it} from 'vitest';
import {checkArrows, fixArrows} from '../../scripts/arrows';

/** 自动修正：改完之后 checkArrows 不再报问题，正文一个字不丢。 */

const ARROW = String.fromCharCode(0x21d2);
const END = String.fromCharCode(0x2463);
const BOX = String.fromCharCode(0x25a1);

it('把带空格的写法改成紧挨着的', () => {
  expect(fixArrows(`一句话 ${ARROW} ${ARROW} 后一句`)).toBe(`一句话 ${ARROW}${ARROW} 后一句`);
  expect(fixArrows(`一句话 ${ARROW} ${ARROW} ${ARROW} 后一句`)).toBe(
    `一句话 ${ARROW}${ARROW}${ARROW} 后一句`,
  );
});

it('句号标记前的空格不动', () => {
  const line = `一句话 ${ARROW}${ARROW} ${ARROW}${END}`;
  expect(fixArrows(line)).toBe(line);
});

it('删掉只剩箭头的行，保留其余的行', () => {
  const source = ['第一行', ` * ${ARROW}${ARROW}`, `${ARROW}${ARROW}${ARROW}${END}`, '第二行'].join(
    '\n',
  );
  expect(fixArrows(source)).toBe('第一行\n第二行');
});

it('删掉空方框标记；只剩它的行整行删掉', () => {
  expect(fixArrows(`有话 ${ARROW}${BOX} 后一句`)).toBe('有话  后一句');
  expect(fixArrows(`第一行\n  ${ARROW}${BOX}\n第二行`)).toBe('第一行\n第二行');
});

it('改完之后检查通过', () => {
  const source = [
    `甲 ${ARROW} ${ARROW} 乙`,
    `${ARROW}${ARROW}`,
    `丙 ${ARROW}${BOX}`,
    `丁 ${ARROW}${ARROW} ${ARROW}${END}`,
  ].join('\n');
  expect(checkArrows('docs/x.md', source).length).toBeGreaterThan(0);
  expect(checkArrows('docs/x.md', fixArrows(source))).toEqual([]);
});

it('没有箭头的文件原样返回', () => {
  const source = '普通的一行\n\n  * 列表\n';
  expect(fixArrows(source)).toBe(source);
});

// @vitest-environment node
import {it, expect} from 'vitest';
import {measureAt, placementTop, sourceLayout} from '../../src/core/model/sourceLayout';

/**
 * **按事实读写编辑器的位置** ✓ ⇒⇒ 纯函数 ⇒⇒ ⇒④（总体设计 §4.3.3、`INV-SYNC-13`、`INV-SYNC-14`）
 *
 * **几何** ⇒⇒ 上内边距 12 ⇒⇒ 三行，行高 24、48（软换行折成两行）、24 ⇒⇒ 行首 12、36、84，末尾 108 ⇒⇒ ⇒④
 */
const wide = sourceLayout([24, 48, 24], 12, 'wide');

it('读数：视口顶落在哪一行的行盒里就是哪一行，偏移是行内像素', () => {
  expect(measureAt(36, wide)).toEqual({line: 2, pixel: 0});
  expect(measureAt(70, wide)).toEqual({line: 2, pixel: 34});
  expect(measureAt(83, wide)).toEqual({line: 2, pixel: 47});
  expect(measureAt(84, wide)).toEqual({line: 3, pixel: 0});
});

it('读数：文首留白里偏移是负的', () => {
  expect(measureAt(0, wide)).toEqual({line: 1, pixel: -12});
});

it('放置：行高没变时与读数往返一致', () => {
  for (const top of [12, 20, 36, 70, 83, 84, 100]) {
    const {line, pixel} = measureAt(top, wide);
    expect(placementTop(line, pixel, wide)).toBe(top);
  }
});

it('放置：几何变了仍落在同一逻辑行，偏移夹到新行高以内，不越过本行', () => {
  // **变宽 ⇒⇒ 第 2 行不再折行** ⇒⇒ 行高 24 ⇒⇒ 行首 12、36、60 ⇒⇒
  const narrowed = sourceLayout([24, 24, 24], 12, 'narrow');
  const at = measureAt(70, wide);
  const top = placementTop(at.line, at.pixel, narrowed);
  expect(top).toBe(59);
  expect(measureAt(top, narrowed).line).toBe(2);
});

it('放置：文首回到滚动位置 0；超出行数时落在末行', () => {
  expect(placementTop(1, -12, wide)).toBe(0);
  expect(placementTop(99, 0, wide)).toBe(84);
});

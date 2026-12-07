import {it, expect} from 'vitest';
import {
  previewBlockAtLine,
  previewBlockAtTop,
  previewSourceBlocks,
} from '../../src/core/platform/web/layout/previewBlocks';
import {
  sourceLayout,
  sourceLineAt,
  sourceLineIndexAt,
  sourceTopAt,
} from '../../src/core/model/sourceLayout';
it('lands on block boundaries instead of interpolating between them', () => {
  const blocks = [
    {line: 1, end: 10, top: 0, bottom: 600},
    {line: 11, end: 20, top: 600, bottom: 1200},
  ];
  expect(previewBlockAtLine(blocks, 15)?.line).toBe(11);
  expect(previewBlockAtLine(blocks, 10)?.line).toBe(1);
  expect(previewBlockAtLine(blocks, 99)?.line).toBe(11);
  expect(previewBlockAtTop(blocks, 0)?.line).toBe(1);
  expect(previewBlockAtTop(blocks, 599)?.line).toBe(1);
  expect(previewBlockAtTop(blocks, 600)?.line).toBe(11);
  expect(previewBlockAtTop(blocks, 5000)?.line).toBe(11);
});
it('resolves empty block maps safely', () => {
  expect(previewBlockAtLine([], 10)).toBeUndefined();
  expect(previewBlockAtTop([], 10)).toBeUndefined();
});
it('counts the editor line by containment, without a pixel tolerance', () => {
  const geometry = sourceLayout([24, 48, 30], 12);
  expect(sourceLineIndexAt(12, geometry)).toBe(1);
  expect(sourceLineIndexAt(35, geometry)).toBe(1);
  expect(sourceLineIndexAt(36, geometry)).toBe(2);
  expect(sourceLineIndexAt(83, geometry)).toBe(2);
  expect(sourceLineIndexAt(84, geometry)).toBe(3);
  expect(sourceLineIndexAt(0, geometry)).toBe(1);
  expect(sourceLineIndexAt(9999, geometry)).toBe(3);
});
it('maps variable logical line heights monotonically', () => {
  const geometry = sourceLayout([24, 48, 30, 18], 12);
  expect([1, 2, 3, 4, 5].map((line) => sourceTopAt(line, geometry))).toEqual([
    12, 36, 84, 114, 132,
  ]);
  for (const top of [12, 18, 35.5, 36, 61, 83.9, 84, 113, 131.5])
    expect(sourceTopAt(sourceLineAt(top, geometry), geometry)).toBeCloseTo(top, 6);
});
it('clamps source lines at document boundaries and rejects invalid row geometry', () => {
  const geometry = sourceLayout([24, 36], 8);
  expect(sourceLineAt(-50, geometry)).toBe(1);
  expect(sourceLineAt(1000, geometry)).toBe(3);
  expect(() => sourceLayout([], 0)).toThrow();
  expect(() => sourceLayout([24, 0], 0)).toThrow();
});
function fixture(html: string) {
  const view = document.createElement('div');
  view.innerHTML = html;
  Object.defineProperty(view, 'scrollHeight', {value: 1000});
  view.getBoundingClientRect = () => ({top: 0}) as DOMRect;
  for (const el of view.querySelectorAll<HTMLElement>('[data-line]')) {
    const top = Number(el.dataset.top),
      height = Number(el.dataset.height ?? 100);
    el.getBoundingClientRect = () => ({top, bottom: top + height, height}) as DOMRect;
  }
  return view;
}
it('combines split A4 code fragments into their source range and ignores repeated table headers', () => {
  const view = fixture(
    '<pre data-line="10" data-source-end="49" data-top="100" data-height="150"></pre><pre data-line="10" data-source-end="49" data-top="300" data-height="150"></pre><table><thead><tr data-line="51" data-top="500"></tr></thead><thead><tr data-line="51" data-top="900"></tr></thead></table>',
  );
  const blocks = previewSourceBlocks(view, 100);
  expect(blocks).toHaveLength(2);
  expect(blocks[0]).toMatchObject({line: 10, end: 49, top: 100, bottom: 450});
  expect(blocks[1]).toMatchObject({line: 51, top: 500});
  expect(previewBlockAtLine(blocks, 30)?.line).toBe(10);
  expect(previewBlockAtLine(blocks, 50)?.line).toBe(10);
  expect(previewBlockAtLine(blocks, 52)?.line).toBe(51);
});
it('prefers inner mapped blocks, rejects invalid ranges and returns monotonic geometry', () => {
  const view = fixture(
    '<li data-line="2" data-source-end="20" data-top="100"><p data-line="3" data-source-end="4" data-top="120"></p></li><p data-line="oops" data-top="5"></p><p data-line="8" data-top="90"></p>',
  );
  const blocks = previewSourceBlocks(view, 30);
  expect(blocks.some((value) => value.line === 2)).toBe(false);
  expect(blocks.every((value) => Number.isInteger(value.line))).toBe(true);
  expect(blocks.every((value) => Number.isInteger(value.top))).toBe(true);
  expect(blocks.map((value) => value.line)).toEqual([3, 8]);
  expect(previewBlockAtTop(blocks, 95)?.line).toBe(8);
});

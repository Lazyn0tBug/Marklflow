import {it, expect} from 'vitest';
import {
  previewBlockAtLine,
  previewBlockAtTop,
  previewSourceBlocks,
} from '@/src/platform/web/layout/previewBlocks';
import {snapToPixel} from '@marklflow/engine/model';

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
it('snaps fractional layout coordinates to the integer pixel grid', () => {
  expect(snapToPixel(12.4)).toBe(12);
  expect(snapToPixel(12.5)).toBe(13);
  expect(snapToPixel(-11.6)).toBe(-12);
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

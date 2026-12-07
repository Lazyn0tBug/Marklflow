import {afterEach, expect, it, vi} from 'vitest';
import {
  alignLayer,
  measureSourceLayer,
  sameMeasurement,
  SOURCE_PROBE,
  SOURCE_ROWS,
} from '../../src/components/editor/sourceMeasure';

/**
 * **测量，不复刻**（测量文档 §3.1 第 1–3 处）⇒⇒ 几何只来自盒子 ⇒⇒ 量不到就说量不到 ⇒⇒ ⇒④
 * ⇒⇒ jsdom 不排版 ⇒⇒ 这里把"浏览器排好的盒子"喂进去 ⇒⇒ 断言只看模块怎么读它们 ⇒⇒ ⇒④
 */

function rect(top: number, height: number, left = 0, width = 300): DOMRect {
  return {
    top,
    bottom: top + height,
    left,
    right: left + width,
    width,
    height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function layerWith(heights: readonly number[], options: {probe?: number; width?: number} = {}) {
  const layer = document.createElement('div'),
    probe = document.createElement('div'),
    rows = document.createElement('div');
  probe.setAttribute(SOURCE_PROBE, '');
  rows.setAttribute(SOURCE_ROWS, '');
  layer.append(probe, rows);
  const boxes = new Map<Element, DOMRect>();
  boxes.set(layer, rect(100, 400));
  boxes.set(probe, rect(112, options.probe ?? 24));
  let top = 112;
  for (const height of heights) {
    const row = document.createElement('div');
    row.textContent = 'x';
    rows.append(row);
    boxes.set(row, rect(top, height));
    top += height;
  }
  Object.defineProperty(layer, 'clientWidth', {configurable: true, value: options.width ?? 300});
  Object.defineProperty(layer, 'scrollHeight', {configurable: true, value: top - 100 + 12});
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return boxes.get(this) ?? rect(0, 0);
  });
  return layer;
}

afterEach(() => {
  vi.restoreAllMocks();
});

it('takes every line top from the laid-out row and the line height from the probe', () => {
  const measured = measureSourceLayer(layerWith([24, 48, 24]))!;
  expect(measured.geometry.lineTops).toEqual([12, 36, 84, 108]);
  expect(measured.geometry.paddingTop).toBe(12);
  expect(measured.geometry.lineHeight).toBe(24);
  // **末行之后到内容底** ⇒⇒ 也是量出来的 ⇒⇒ 不读 padding-bottom ⇒⇒
  expect(measured.paddingBottom).toBe(12);
});

it('reports nothing when the layer cannot be measured, instead of estimating from a line height', () => {
  expect(measureSourceLayer(layerWith([24], {width: 0}))).toBeUndefined();
  expect(measureSourceLayer(layerWith([24, 0, 24]))).toBeUndefined();
  expect(measureSourceLayer(layerWith([24], {probe: 0}))).toBeUndefined();
  expect(measureSourceLayer(layerWith([]))).toBeUndefined();
  expect(measureSourceLayer(document.createElement('div'))).toBeUndefined();
});

it('reads no CSS: measuring never asks for a computed style', () => {
  const spy = vi.spyOn(window, 'getComputedStyle');
  measureSourceLayer(layerWith([24, 24]));
  expect(spy).not.toHaveBeenCalled();
});

it('treats equal numbers as the same geometry and any changed top as a new one', () => {
  const first = measureSourceLayer(layerWith([24, 48]))!;
  vi.restoreAllMocks();
  const again = measureSourceLayer(layerWith([24, 48]))!;
  vi.restoreAllMocks();
  const rewrapped = measureSourceLayer(layerWith([48, 24]))!;
  expect(sameMeasurement(first, again)).toBe(true);
  expect(sameMeasurement(first, rewrapped)).toBe(false);
  expect(sameMeasurement(undefined, again)).toBe(false);
});

it('places the layer on the box the textarea was laid out in, keeping fractional pixels', () => {
  const block = document.createElement('div'),
    textarea = document.createElement('textarea'),
    layer = document.createElement('div');
  block.append(textarea, layer);
  document.body.append(block);
  Object.defineProperty(textarea, 'offsetParent', {configurable: true, value: block});
  const boxes = new Map<Element, DOMRect>([
    [block, rect(50, 600, 10, 900)],
    [textarea, rect(50, 600, 41.5, 868.5)],
  ]);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return boxes.get(this) ?? rect(0, 0);
  });
  alignLayer(layer, textarea);
  expect(layer.style.left).toBe('31.5px');
  expect(layer.style.top).toBe('0px');
  expect(layer.style.width).toBe('868.5px');
  expect(layer.style.height).toBe('600px');
  block.remove();
});

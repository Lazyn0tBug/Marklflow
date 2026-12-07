import React, {act, useRef} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import type {PreviewReadings} from '../../src/application/layout/readings';
import {usePreviewPlacement} from '../../src/components/preview/usePreviewPlacement';

/**
 * **预览读数**（测量层第 2 条，L3）⇒⇒ 流式与分页共用的那一份挂到把手上 ⇒⇒ 应用只经把手拿读数 ⇒⇒ ⇒④
 * ⇒⇒ jsdom 不排版 ⇒⇒ 这里把"浏览器排好的盒子"喂进去 ⇒⇒ 断言只看端口怎么读它们 ⇒⇒ ⇒④
 */

(globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}).IS_REACT_ACT_ENVIRONMENT = true;

class QuietResizeObserver {
  observe(): void {}
  disconnect(): void {}
  unobserve(): void {}
}

let host: HTMLDivElement, root: Root;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', QuietResizeObserver);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function rect(top: number, height: number): DOMRect {
  return {
    top,
    bottom: top + height,
    left: 0,
    right: 100,
    width: 100,
    height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

/** **一个最小的预览** ⇒⇒ 两块：第 1–4 行、第 5–9 行 ⇒⇒ 单测只收 .ts，用 createElement 不写 JSX ⇒⇒ */
function Preview({
  handle,
  blocks,
}: {
  handle: React.RefObject<PreviewReadings | null>;
  blocks: boolean;
}) {
  const container = useRef<HTMLDivElement>(null),
    content = useRef<HTMLDivElement>(null);
  const placement = usePreviewPlacement({
    element: () => container.current,
    content,
    handleRef: handle,
    totalLines: 9,
    mdHash: 'h',
  });
  const h = React.createElement;
  return h(
    'div',
    {ref: container, 'data-testid': 'view', onScroll: placement.wake},
    h(
      'div',
      {ref: content},
      blocks
        ? [
            h('p', {key: 1, 'data-line': '1', 'data-source-end': '4'}, 'a'),
            h('p', {key: 5, 'data-line': '5', 'data-source-end': '9'}, 'b'),
          ]
        : null,
    ),
  );
}

function mount(blocks: boolean) {
  const handle =
    React.createRef<PreviewReadings | null>() as React.RefObject<PreviewReadings | null>;
  act(() => root.render(React.createElement(Preview, {handle, blocks})));
  const view = host.querySelector<HTMLElement>('[data-testid="view"]')!;
  Object.defineProperty(view, 'scrollHeight', {configurable: true, value: 2000});
  Object.defineProperty(view, 'clientHeight', {configurable: true, value: 500});
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const line = (this as HTMLElement).dataset?.line;
    // **视口坐标** ⇒⇒ 块顶 = 内容坐标 − 当前滚动 ⇒⇒
    if (line === '1') return rect(0 - view.scrollTop, 600);
    if (line === '5') return rect(600 - view.scrollTop, 600);
    return rect(0, 500);
  });
  return {handle: handle.current!, view};
}

it('reads the block at the top of the viewport from the laid-out boxes', () => {
  const {handle, view} = mount(true);
  expect(handle.blockAtTop()).toEqual({start: 1, end: 4});
  view.scrollTop = 650;
  expect(handle.blockAtTop()).toEqual({start: 5, end: 9});
});

it('reports its own scroll offset for the snapshot written while the sync is off', () => {
  const {handle, view} = mount(true);
  view.scrollTop = 321;
  expect(handle.scrollTop()).toBe(321);
});

it('aligns a line to the top of its block, and owes the placement when no block can be measured', () => {
  const placed = mount(true);
  expect(placed.handle.align(6)).toBe(true);
  expect(placed.view.scrollTop).toBe(600);
  act(() => root.render(null));
  const empty = mount(false);
  expect(empty.handle.align(6)).toBe(false);
  expect(empty.handle.blockAtTop()).toBeNull();
});

it('puts a saved pixel back, clamped to the scrollable range', () => {
  const {handle, view} = mount(true);
  handle.placePixel(5000);
  expect(view.scrollTop).toBe(1500);
});

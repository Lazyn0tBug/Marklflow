// @vitest-environment jsdom
import {it, expect, vi, afterEach} from 'vitest';
import {overflowingPages, pageOverflow} from '../../src/components/preview/pageOverflow';

/**
 * **页内溢出** ✓ ⇒⇒ 逐页量 ⇒⇒ ⇒④
 *
 * **判据** ⇒⇒ 子节点相对内容区伸出了多少 ⇒⇒ 不猜规则 ⇒⇒ ⇒④
 */

afterEach(() => {
  vi.restoreAllMocks();
});

/** **造一个内容区** ⇒⇒ 它的盒子与子节点的盒子都由测试给 ⇒⇒ ⇒④ */
function content(children: Array<{top: number; bottom: number; left: number; right: number}>) {
  const box = document.createElement('div');
  box.className = 'pagedjs_page_content';
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue({
    top: 0,
    bottom: 100,
    left: 0,
    right: 100,
    width: 100,
    height: 100,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
  for (const child of children) {
    const node = document.createElement('div');
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue({
      top: child.top,
      bottom: child.bottom,
      left: child.left,
      right: child.right,
      width: child.right - child.left,
      height: child.bottom - child.top,
      x: child.left,
      y: child.top,
      toJSON: () => ({}),
    } as DOMRect);
    box.append(node);
  }
  return box;
}

it('reports no overflow when the content fits the page box', () => {
  const box = content([{top: 10, bottom: 90, left: 10, right: 90}]);
  expect(pageOverflow(box)).toBe(0);
});

it('reports the amount by which the content exceeds the page box', () => {
  const box = content([{top: 10, bottom: 106, left: 10, right: 90}]);
  expect(pageOverflow(box)).toBe(6);
  const wide = content([{top: 10, bottom: 90, left: 10, right: 104}]);
  expect(pageOverflow(wide)).toBe(4);
  const above = content([{top: -4, bottom: 90, left: 10, right: 90}]);
  expect(pageOverflow(above)).toBe(4);
});

it('ignores children that have no box', () => {
  const box = content([
    {top: 0, bottom: 0, left: 0, right: 0},
    {top: 10, bottom: 90, left: 10, right: 90},
  ]);
  expect(pageOverflow(box)).toBe(0);
});

it('names the pages that overflow, counting from one', () => {
  const root = document.createElement('div');
  const first = content([{top: 10, bottom: 90, left: 10, right: 90}]);
  const second = content([{top: 10, bottom: 130, left: 10, right: 90}]);
  const third = content([{top: 10, bottom: 90, left: 10, right: 90}]);
  root.append(first, second, third);
  expect(overflowingPages(root)).toEqual([2]);
  expect(overflowingPages(document.createElement('div'))).toEqual([]);
});

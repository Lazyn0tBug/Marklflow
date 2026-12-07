import {afterEach, expect, it, vi} from 'vitest';
import {createPaneReadings} from '../../src/core/platform/web/layout/paneReadings';

/**
 * **面板读数**（测量层第 3 条，L2）⇒⇒ 下限、分隔条、阈值都由探针交给浏览器解析 ⇒⇒ 窄不窄比的是两个浏览器给的数 ⇒⇒ ⇒④
 * ⇒⇒ jsdom 不排版 ⇒⇒ 这里把"浏览器解析出的宽度"喂进去 ⇒⇒ 断言只看端口怎么读它们 ⇒⇒ ⇒④
 */

function box(width: number): DOMRect {
  return {
    top: 0,
    left: 0,
    right: width,
    bottom: 0,
    width,
    height: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

function workbenchOf(width: number, lengths = {minimum: 360, handle: 8, threshold: 728}) {
  const workbench = document.createElement('div');
  document.body.append(workbench);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === workbench) return box(width);
    const key = (this as HTMLElement).dataset?.mfProbe as keyof typeof lengths | undefined;
    return box(key ? lengths[key] : 0);
  });
  return workbench;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

it('reads the minimum, the handle and the narrow threshold from the probe', () => {
  const readings = createPaneReadings(workbenchOf(1200));
  expect(readings.geometry()).toEqual({
    minimumPaneWidth: 360,
    splitHandleWidth: 8,
    narrowThreshold: 728,
  });
});

it('is narrow exactly when the workbench box is below the threshold the browser computed', () => {
  expect(createPaneReadings(workbenchOf(727)).narrow()).toBe(true);
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  expect(createPaneReadings(workbenchOf(728)).narrow()).toBe(false);
});

it('keeps one resident probe inside the workbench, however often it is read', () => {
  const workbench = workbenchOf(1200),
    readings = createPaneReadings(workbench);
  readings.geometry();
  readings.narrow();
  readings.geometry();
  expect(workbench.querySelectorAll('#mf-pane-geometry-probe')).toHaveLength(1);
  expect(workbench.querySelectorAll('[data-mf-probe]')).toHaveLength(3);
});

it('reports nothing it cannot read, and never parses a CSS value', () => {
  const computed = vi.spyOn(window, 'getComputedStyle');
  const readings = createPaneReadings(
    workbenchOf(1200, {minimum: Number.NaN, handle: 8, threshold: 728}),
  );
  expect(readings.geometry()).toBeNull();
  expect(readings.narrow()).toBeNull();
  expect(computed).not.toHaveBeenCalled();
});

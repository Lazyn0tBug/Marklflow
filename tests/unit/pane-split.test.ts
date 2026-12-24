import {afterEach, expect, it, vi} from 'vitest';
import {constrainSplit, splitBounds, type PaneGeometry} from '@marklflow/engine/model';

import {
  LEGACY_SPLIT_PREFERENCES_KEY,
  LEGACY_SPLIT_RATIO_KEY,
  WORKBENCH_PREFERENCES_KEY,
  readSplitPreference,
  writeSplitPreference,
} from '@/src/platform/web/workbenchPreferences';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

/** 宿主给的几何 ✓：单位是 px ✓，值来自 CSS 的 token ✓（设计 §6 ✓）。 */
const geometry: PaneGeometry = {
  minimumPaneWidth: 360,
  splitHandleWidth: 8,
  narrowThreshold: 728,
};

it('keeps the preferred ratio inside 15–85% and the pane limits the host gave', () => {
  expect(splitBounds(1200, geometry)).toEqual({
    minimum: 360 / 1192,
    maximum: 1 - 360 / 1192,
    available: 1192,
  });
  expect(constrainSplit(0.15, 728, geometry)).toBeCloseTo(0.5);
  expect(constrainSplit(0.9, 1200, geometry)).toBeCloseTo(splitBounds(1200, geometry).maximum);
  expect(constrainSplit(Number.NaN, 1200, geometry)).toBe(0.5);
  expect(splitBounds(500, geometry).available).toBe(720);
});

it('never divides by zero while the geometry has not been read yet', () => {
  /** 宿主还没从 CSS 解析到 token 时给的是 0 ✓ ⇒⇒ 比值不能是 NaN ✓。 */
  const pending: PaneGeometry = {
    minimumPaneWidth: 0,
    splitHandleWidth: 0,
    narrowThreshold: 0,
  };
  expect(Number.isFinite(constrainSplit(0.5, 0, pending))).toBe(true);
  expect(Number.isFinite(splitBounds(0, pending).minimum)).toBe(true);
  expect(Number.isFinite(splitBounds(0, pending).maximum)).toBe(true);
});

it('follows the geometry it is given instead of a fixed pane width', () => {
  /** 根字号放大 ⇒⇒ 面板下限跟着放大 ⇒⇒ 纯模块照着算 ✓。 */
  const scaled: PaneGeometry = {
    minimumPaneWidth: 450,
    splitHandleWidth: 10,
    narrowThreshold: 910,
  };
  expect(splitBounds(1200, scaled).available).toBe(1190);
  expect(splitBounds(500, scaled).available).toBe(900);
  expect(constrainSplit(0.9, 1200, scaled)).toBeCloseTo(splitBounds(1200, scaled).maximum);
});

it('imports valid same-origin legacy split keys read-only without rewriting them', () => {
  localStorage.setItem(LEGACY_SPLIT_RATIO_KEY, '0.7200');
  expect(readSplitPreference()).toBe(0.72);
  expect(localStorage.getItem(LEGACY_SPLIT_RATIO_KEY)).toBe('0.7200');
  expect(localStorage.getItem(WORKBENCH_PREFERENCES_KEY)).toBeNull();

  // Legacy v1 split key takes precedence over older markflow_split_ratio key.
  localStorage.setItem(LEGACY_SPLIT_PREFERENCES_KEY, JSON.stringify({version: 1, ratio: 0.64}));
  expect(readSplitPreference()).toBe(0.64);
  expect(localStorage.getItem(WORKBENCH_PREFERENCES_KEY)).toBeNull();

  for (const value of ['0.1499', '0.8501', '0.5garbage', '1e-1', '0.'.padEnd(40, '1')]) {
    localStorage.clear();
    localStorage.setItem(LEGACY_SPLIT_RATIO_KEY, value);
    expect(readSplitPreference()).toBe(0.5);
  }
});

it('writes to unified markflow_preferences_v1 and safely defaults malformed or unavailable storage', () => {
  localStorage.setItem(LEGACY_SPLIT_RATIO_KEY, '0.8');
  writeSplitPreference(0.63);
  expect(readSplitPreference()).toBe(0.63);
  expect(localStorage.getItem(WORKBENCH_PREFERENCES_KEY)).toContain('"splitRatio":0.63');
  // Legacy key untouched.
  expect(localStorage.getItem(LEGACY_SPLIT_RATIO_KEY)).toBe('0.8');

  localStorage.setItem(WORKBENCH_PREFERENCES_KEY, 'x'.repeat(1025));
  expect(readSplitPreference()).toBe(0.5);
  localStorage.setItem(WORKBENCH_PREFERENCES_KEY, JSON.stringify({version: 1, splitRatio: 0.99}));
  expect(readSplitPreference()).toBe(0.5);

  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  expect(readSplitPreference()).toBe(0.5);
  expect(() => writeSplitPreference(0.7)).not.toThrow();
});

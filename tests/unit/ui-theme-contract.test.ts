import {describe, expect, it} from 'vitest';

import {BUILT_IN_UI_THEMES} from '../../src/application/theme/palettes/builtInThemes';
import {
  evaluateBuiltInUiThemes,
  evaluateUiInvertPair,
  UI_INVERT_PAIR_MIN,
  uiContrastRatio,
} from '../../src/application/theme/uiThemeContract';
import type {UiThemeTokens} from '../../src/application/theme/types';

/**
 * **INV-UI-1：UI 主题反色配对门** ✓（2027-01-02 ✓）：
 * 配方消费令牌 ⇒⇒ 主题的（面/字）配对失调 = 那套主题下反色整体失明 ✗ ⇒⇒ 在登记处拦 ✓。
 * **给主张配会红的验证** ✓：第三例喂一个「浅底配浅字」的失调配对 ⇒⇒ 门必须红 ✓。
 */

describe('INV-UI-1：UI 主题反色配对（门禁同源逻辑 ✓）', () => {
  it('内置主题的全部 scheme 过 4.5:1（深色 9.84 / 浅色 7.23 实测 ✓）', () => {
    const rows = evaluateBuiltInUiThemes(BUILT_IN_UI_THEMES);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const row of rows) {
      expect(row.ratio, `${row.scheme} 的反色配对`).not.toBeNull();
      expect(row.ok, `${row.scheme} = ${row.ratio}`).toBe(true);
    }
  });

  it('失调配对（浅底配浅字）必须让门变红 ✓', () => {
    // **真实事故形状** ✓：把深色主题的字档原样搬上浅色主题的近白面 ✗。
    const brokenTokens = {
      ...BUILT_IN_UI_THEMES[0]!.schemes.dark,
      primarySurfaceDeep: 'oklch(0.984 0.014 180.72)',
      primaryInkHighlight: 'oklch(0.855 0.138 181.071)',
    } as UiThemeTokens;
    const report = evaluateUiInvertPair('broken/light', brokenTokens);
    expect(report.ratio).not.toBeNull();
    expect(report.ratio!).toBeLessThan(UI_INVERT_PAIR_MIN);
    expect(report.ok).toBe(false);
  });

  it('不认识的色写法答 null ✗ 不假装知道 ✓', () => {
    expect(uiContrastRatio('rgb(1,2,3)', 'oklch(0.2 0 0)')).toBeNull();
  });
});

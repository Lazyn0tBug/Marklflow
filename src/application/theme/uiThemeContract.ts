import {WCAG_AA_CONTRAST_MIN} from './editorTypes';
import type {UiThemeDefinition, UiThemeTokens} from './types';

/**
 * **UI 主题的反色配对契约** ✓（INV-UI-1 ✓ 2027-01-02 ✓）：
 * 反色供效（`mf-invert` 族 ✓）的面与字必须过 WCAG **AA 4.5:1**（可及名文字档 ✓）。
 * 现役双主题实测 深色 **9.84** / 浅色 **7.23** ✓ 余量充足 ✓；
 * 门槛 4.5 ⇒⇒ 未来新主题的配对失调（浅底配浅字之类 ✗）在登记处被拦 ✓。
 * （快算注意 ✓：亮度必须用**线性** sRGB ✓ gamma 编码后的值算出来会虚低一倍多 ✗。）
 */

/** 反色配对：面 = `primarySurfaceDeep`，字 = `primaryInkHighlight`（`mf-invert` 唯一组合 ✓）。
 * 门槛 = 编辑区主题同一条 AA 线 ✓（`WCAG_AA_CONTRAST_MIN` 唯一出处 ✓ 不另抄一个 4.5 ✓）。 */
export const UI_INVERT_PAIR_MIN = WCAG_AA_CONTRAST_MIN;

const OKLCH_RE = /^oklch\(\s*([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)/;
const HEX_RE = /^#[0-9a-f]{6}$/i;

/** 线性 sRGB 通道的相对亮度（WCAG 2.1 ✓）。 */
function luminanceFromLinear(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** `oklch(L C H)` → 线性 sRGB（OKLab→逐通道 ✓ 标准 BAFFCAE 矩阵 ✓）；越界夹取 ✓。 */
function linearFromOklch(l: number, c: number, hDegrees: number): [number, number, number] {
  const a = c * Math.cos((hDegrees * Math.PI) / 180);
  const b = c * Math.sin((hDegrees * Math.PI) / 180);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ ** 3;
  const M = m_ ** 3;
  const S = s_ ** 3;
  const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
  return [
    clamp01(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S),
    clamp01(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S),
    clamp01(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S),
  ];
}

/** 亮度：认 `oklch()` 与 `#rrggbb` 两种写法 ✓；不认识答 `null` ✓ 不假装知道 ✓。 */
export function uiColorLuminance(raw: string): number | null {
  const value = raw.trim();
  const oklch = OKLCH_RE.exec(value);
  if (oklch) {
    const [r, g, b] = linearFromOklch(Number(oklch[1]), Number(oklch[2]), Number(oklch[3]));
    return luminanceFromLinear(r, g, b);
  }
  if (HEX_RE.test(value)) {
    const r = Number.parseInt(value.slice(1, 3), 16) / 255;
    const g = Number.parseInt(value.slice(3, 5), 16) / 255;
    const b = Number.parseInt(value.slice(5, 7), 16) / 255;
    const linear = (channel: number) =>
      channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return luminanceFromLinear(linear(r), linear(g), linear(b));
  }
  return null;
}

/** WCAG 对比度（1.0–21.0）；任一色不认识答 `null` ✓。 */
export function uiContrastRatio(foreground: string, background: string): number | null {
  const fg = uiColorLuminance(foreground);
  const bg = uiColorLuminance(background);
  if (fg === null || bg === null) return null;
  const lighter = Math.max(fg, bg);
  const darker = Math.min(fg, bg);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export interface UiInvertPairReport {
  readonly scheme: string;
  readonly face: string;
  readonly text: string;
  readonly ratio: number | null;
  readonly minimum: number;
  readonly ok: boolean;
}

/** 评一套令牌的反色配对 ✓（面/字从主题 schemes 的两份令牌各取 ✓）。 */
export function evaluateUiInvertPair(scheme: string, tokens: UiThemeTokens): UiInvertPairReport {
  const ratio = uiContrastRatio(tokens.primaryInkHighlight, tokens.primarySurfaceDeep);
  return {
    scheme,
    face: tokens.primarySurfaceDeep,
    text: tokens.primaryInkHighlight,
    ratio,
    minimum: UI_INVERT_PAIR_MIN,
    ok: ratio !== null && ratio >= UI_INVERT_PAIR_MIN,
  };
}

/** 全部内置主题 × 双 scheme 逐配对评 ✓（门禁与单测同用这一份 ✓）。 */
export function evaluateBuiltInUiThemes(
  themes: readonly UiThemeDefinition[],
): readonly UiInvertPairReport[] {
  const rows: UiInvertPairReport[] = [];
  for (const theme of themes) {
    for (const [scheme, tokens] of Object.entries(theme.schemes)) {
      rows.push(evaluateUiInvertPair(`${theme.id}/${scheme}`, tokens));
    }
  }
  return rows;
}

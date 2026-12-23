import {
  FORMULA_THEME_IDS,
  normalizeFormulaTheme,
  type FormulaThemeId,
} from '../model/formulaThemes';
import type {DocumentPaperTokens} from './documentPalettes';

/**
 * **公式（Formula）独立呈现色板（三角色文档呈现模型）** ✓：
 *
 * **模型**：与代码块色板（`codePalettes.ts`）、图形色板（`diagramThemes.ts`）并列，
 * 全部色值采用标准 `#rrggbb` 十六进制（零 `oklch()`，兼容流式预览、A4 Paged.js、离线 HTML / PDF / 图片导出 ✓）。
 * - `ink` 控制块级公式前景色；
 * - `inlineInk` 控制行内公式前景色，确保「深色板书」在浅色纸面中行内公式仍保持深墨清晰可读 ✓；
 * - `blockBg` / `blockBorder` / `blockPadding` 控制独立公式块底板与留白。
 */

export interface FormulaPaletteTokens {
  readonly ink: string;
  readonly inlineInk: string;
  readonly inlineBg: string;
  readonly inlinePadding: string;
  readonly blockBg: string;
  readonly blockBorder: string;
  readonly blockPadding: string;
}

export interface FormulaPalette {
  readonly id: FormulaThemeId;
  readonly label: string;
  readonly followPaperInk: boolean;
  readonly tokens: FormulaPaletteTokens;
}

export const FORMULA_PALETTE_CSS_VARS: Readonly<Record<keyof FormulaPaletteTokens, string>> = {
  ink: '--mf-formula-ink',
  inlineInk: '--mf-formula-inline-ink',
  inlineBg: '--mf-formula-inline-bg',
  inlinePadding: '--mf-formula-inline-padding',
  blockBg: '--mf-formula-block-bg',
  blockBorder: '--mf-formula-block-border',
  blockPadding: '--mf-formula-block-padding',
};

export const FORMULA_PALETTES: Readonly<Record<FormulaThemeId, FormulaPalette>> = {
  'document-ink': {
    id: 'document-ink',
    label: '跟随正文',
    followPaperInk: true,
    tokens: {
      ink: '#1f2937',
      inlineInk: '#1f2937',
      inlineBg: 'transparent',
      inlinePadding: '0',
      blockBg: 'transparent',
      blockBorder: 'transparent',
      blockPadding: '0',
    },
  },
  'academic-navy': {
    id: 'academic-navy',
    label: '学术蓝墨',
    followPaperInk: false,
    tokens: {
      ink: '#1e3a8a',
      inlineInk: '#1e3a8a',
      inlineBg: 'transparent',
      inlinePadding: '0',
      blockBg: '#f4f8fc',
      blockBorder: '#cfe0f5',
      blockPadding: '0.75em 1em',
    },
  },
  'soft-card': {
    id: 'soft-card',
    label: '浅灰卡片',
    followPaperInk: false,
    tokens: {
      ink: '#0f172a',
      inlineInk: '#0f172a',
      inlineBg: '#eef2f6',
      inlinePadding: '0.05em 0.28em',
      blockBg: '#f4f6f8',
      blockBorder: '#d7e0ea',
      blockPadding: '0.85em 1.1em',
    },
  },
  'dark-chalk': {
    id: 'dark-chalk',
    label: '深色板书',
    followPaperInk: false,
    tokens: {
      ink: '#f8fafc',
      inlineInk: '#1e293b',
      inlineBg: '#e2e8f0',
      inlinePadding: '0.05em 0.28em',
      blockBg: '#18202c',
      blockBorder: '#334155',
      blockPadding: '0.95em 1.15em',
    },
  },
};

export const FORMULA_PALETTE_LIST: readonly FormulaPalette[] = FORMULA_THEME_IDS.map(
  (id) => FORMULA_PALETTES[id],
);

export function resolveFormulaPalette(theme: string | undefined): FormulaPalette {
  return FORMULA_PALETTES[normalizeFormulaTheme(theme)];
}

export function formulaPaletteToCssVars(
  palette: FormulaPalette,
  paperTokens?: Pick<DocumentPaperTokens, 'ink'>,
): Record<string, string> {
  const effectiveInk = palette.followPaperInk && paperTokens ? paperTokens.ink : palette.tokens.ink;
  const effectiveInlineInk =
    palette.followPaperInk && paperTokens ? paperTokens.ink : palette.tokens.inlineInk;
  return {
    [FORMULA_PALETTE_CSS_VARS.ink]: effectiveInk,
    [FORMULA_PALETTE_CSS_VARS.inlineInk]: effectiveInlineInk,
    [FORMULA_PALETTE_CSS_VARS.inlineBg]: palette.tokens.inlineBg,
    [FORMULA_PALETTE_CSS_VARS.inlinePadding]: palette.tokens.inlinePadding,
    [FORMULA_PALETTE_CSS_VARS.blockBg]: palette.tokens.blockBg,
    [FORMULA_PALETTE_CSS_VARS.blockBorder]: palette.tokens.blockBorder,
    [FORMULA_PALETTE_CSS_VARS.blockPadding]: palette.tokens.blockPadding,
  };
}

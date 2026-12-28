import {
  LIGHT_PAPER_THEME_IDS,
  normalizePaperTheme,
  type PaperThemeId,
  type StoredPaperThemeId,
} from '../model/paperThemes';

/**
 * **文档浅色纸面独立色系表（§8H P2）** ✓：
 *
 * **模型**：文档纸面始终保持浅色系，与工作界面深/浅主题严格正交 ✓；
 * 全部色值采用标准 `#rrggbb` 十六进制（零 `oklch()`，兼容流式预览、A4 Paged.js、离线 HTML / PDF / 图片导出 ✓）。
 * 新增浅色纸面只需在此登记一份完整色系表并在 `LIGHT_PAPER_THEME_IDS` 放行，无需修改 `document.css` 与导出管线 ✓。
 */

export interface DocumentPaperTokens {
  readonly paper: string;
  readonly ink: string;
  readonly border: string;
  readonly muted: string;
  readonly quoteBg: string;
  readonly quoteInk: string;
  readonly tableHeadBg: string;
  readonly inlineCodeBg: string;
  readonly codeBg: string;
  readonly codeInk: string;
  readonly pageBreak: string;
  readonly diagnosticBorder: string;
  readonly diagnosticBg: string;
  readonly diagnosticInk: string;
}

export interface DocumentPaperPalette {
  readonly id: PaperThemeId;
  readonly label: string;
  readonly tokens: DocumentPaperTokens;
}

export const DOCUMENT_PAPER_CSS_VARS: Readonly<Record<keyof DocumentPaperTokens, string>> = {
  paper: '--mf-paper',
  ink: '--mf-doc-ink',
  border: '--mf-doc-border',
  muted: '--mf-doc-muted',
  quoteBg: '--mf-doc-quote-bg',
  quoteInk: '--mf-doc-quote-ink',
  tableHeadBg: '--mf-doc-table-head',
  inlineCodeBg: '--mf-doc-inline-code-bg',
  codeBg: '--mf-doc-code-bg',
  codeInk: '--mf-doc-code-ink',
  pageBreak: '--mf-doc-page-break',
  diagnosticBorder: '--mf-doc-diag-border',
  diagnosticBg: '--mf-doc-diag-bg',
  diagnosticInk: '--mf-doc-diag-ink',
};

export const DOCUMENT_PAPER_PALETTES: Readonly<Record<PaperThemeId, DocumentPaperPalette>> = {
  'clean-white': {
    id: 'clean-white',
    label: '纯白',
    tokens: {
      paper: '#ffffff',
      ink: '#1f2937',
      border: '#d1d5db',
      muted: '#5f6874',
      quoteBg: '#f0f7f5',
      quoteInk: '#37594f',
      tableHeadBg: '#f3f4f6',
      inlineCodeBg: '#f3f4f6',
      codeBg: '#f1f5f9',
      codeInk: '#1e293b',
      pageBreak: '#94a3b8',
      diagnosticBorder: '#b45309',
      diagnosticBg: '#fffbeb',
      diagnosticInk: '#78350f',
    },
  },
  'warm-paper': {
    id: 'warm-paper',
    label: '暖纸',
    tokens: {
      paper: '#fbf7ee',
      ink: '#2c251d',
      border: '#ddd4c3',
      muted: '#6d6254',
      quoteBg: '#f3ecdc',
      quoteInk: '#4a4033',
      tableHeadBg: '#f2ead9',
      inlineCodeBg: '#efe7d6',
      codeBg: '#f4efe4',
      codeInk: '#2d2720',
      pageBreak: '#b5a894',
      diagnosticBorder: '#b45309',
      diagnosticBg: '#fef3c7',
      diagnosticInk: '#78350f',
    },
  },
  'soft-gray': {
    id: 'soft-gray',
    label: '柔灰',
    tokens: {
      paper: '#f5f6f8',
      ink: '#1e242b',
      border: '#d3d8e0',
      muted: '#5a6470',
      quoteBg: '#eaeef3',
      quoteInk: '#334155',
      tableHeadBg: '#e7ebf0',
      inlineCodeBg: '#e5e9f0',
      codeBg: '#ebeff5',
      codeInk: '#1e293b',
      pageBreak: '#94a3b8',
      diagnosticBorder: '#b45309',
      diagnosticBg: '#fef7e0',
      diagnosticInk: '#78350f',
    },
  },
  'soft-sage': {
    id: 'soft-sage',
    label: '微青',
    tokens: {
      paper: '#f2f7f4',
      ink: '#1d2b24',
      border: '#c9dbd1',
      muted: '#536b5f',
      quoteBg: '#e5f0ea',
      quoteInk: '#2f4f42',
      tableHeadBg: '#e4efe8',
      inlineCodeBg: '#e1ede6',
      codeBg: '#e8f1ec',
      codeInk: '#1e332a',
      pageBreak: '#8aa699',
      diagnosticBorder: '#b45309',
      diagnosticBg: '#fef7e0',
      diagnosticInk: '#78350f',
    },
  },
};

export const DOCUMENT_PAPER_LIST: readonly DocumentPaperPalette[] = LIGHT_PAPER_THEME_IDS.map(
  (id) => DOCUMENT_PAPER_PALETTES[id],
);

/** 解析文档浅色纸面色系：历史 `'dark-slate'` 与非法值均安全归入 `'clean-white'`。 */
export function resolveDocumentPaperPalette(
  paperTheme: StoredPaperThemeId | string | undefined,
): DocumentPaperPalette {
  return DOCUMENT_PAPER_PALETTES[normalizePaperTheme(paperTheme)];
}

/** 将浅色纸面色系表转为内联 CSS 自定义属性（同时写 `--mf-ink` 以覆写宿主 `:root` 同名变量）。 */
export function paperPaletteToCssVars(tokens: DocumentPaperTokens): Record<string, string> {
  const vars: Record<string, string> = {
    '--mf-ink': tokens.ink,
  };
  for (const [key, cssVar] of Object.entries(DOCUMENT_PAPER_CSS_VARS) as Array<
    [keyof DocumentPaperTokens, string]
  >) {
    vars[cssVar] = tokens[key];
  }
  return vars;
}

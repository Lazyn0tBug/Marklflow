import css from '../../../src/styles/document.css?raw';
import {DEFAULT_THEME, type ThemeSpec} from '../model/document';
import type {DocumentFontOverrides, ExportDocumentFonts} from '../model/exportHtml';
import {themeSchema} from '../model/themeSchema';
import {documentColor, escapeHtml} from '../policy/htmlRules';
import {PAPER_SIZES} from '../model/paperSizes';
import {codePaletteToCssVars, resolveCodePalette} from './codePalettes';
import {paperPaletteToCssVars, resolveDocumentPaperPalette} from './documentPalettes';
import {formulaPaletteToCssVars, resolveFormulaPalette} from './formulaPalettes';

export const DOCUMENT_CSS = css;

const DEFAULT_DOCUMENT_FONT_STACKS = {
  sans: 'system-ui,"Microsoft YaHei","PingFang SC",sans-serif',
  serif: '"Noto Serif CJK SC","Songti SC",SimSun,serif',
  mono: 'Consolas,"Cascadia Code",monospace',
} as const;

const DEFAULT_DOCUMENT_PRIMARY_FONTS = {
  sans: 'Microsoft YaHei',
  serif: 'SimSun',
  mono: 'Consolas',
} as const;

const GENERIC_CSS_FONT_NAMES = new Set([
  'system-ui',
  '-apple-system',
  'blinkmacsystemfont',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
]);

/** 从 CSS 字体栈提取第一个具体（非通用族）字体名，用作 DOCX 等结构化导出器的兜底。 */
export function firstConcreteFontFromStack(stack: string | undefined, fallback: string): string {
  if (!stack) return fallback;
  for (const raw of stack.split(',')) {
    const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
    if (!cleaned) continue;
    if (GENERIC_CSS_FONT_NAMES.has(cleaned.toLowerCase())) continue;
    if (cleaned.length <= 64) return cleaned;
  }
  return fallback;
}

/** 解析当前文档在导出时对应的结构化正文/代码首选字体名（零子串猜测）。 */
export function resolveDocumentExportFonts(
  theme: ThemeSpec = DEFAULT_THEME,
  fonts?: DocumentFontOverrides,
): ExportDocumentFonts {
  const t = themeSchema.parse(theme);
  const bodyPrimary =
    t.fontFamily === 'serif'
      ? fonts?.primarySerif
      : t.fontFamily === 'mono'
        ? fonts?.primaryMono
        : fonts?.primarySans;
  const bodyStack =
    t.fontFamily === 'serif'
      ? (fonts?.serif ?? DEFAULT_DOCUMENT_FONT_STACKS.serif)
      : t.fontFamily === 'mono'
        ? (fonts?.mono ?? DEFAULT_DOCUMENT_FONT_STACKS.mono)
        : (fonts?.sans ?? DEFAULT_DOCUMENT_FONT_STACKS.sans);
  const bodyFallback = DEFAULT_DOCUMENT_PRIMARY_FONTS[t.fontFamily];
  const body =
    bodyPrimary && !GENERIC_CSS_FONT_NAMES.has(bodyPrimary.toLowerCase())
      ? bodyPrimary
      : firstConcreteFontFromStack(bodyStack, bodyFallback);

  const codeStack = fonts?.mono ?? DEFAULT_DOCUMENT_FONT_STACKS.mono;
  const code =
    fonts?.primaryMono && !GENERIC_CSS_FONT_NAMES.has(fonts.primaryMono.toLowerCase())
      ? fonts.primaryMono
      : firstConcreteFontFromStack(codeStack, DEFAULT_DOCUMENT_PRIMARY_FONTS.mono);

  return {body, code};
}

export function documentStyle(
  theme: ThemeSpec = DEFAULT_THEME,
  fonts?: DocumentFontOverrides,
): Record<string, string> {
  const t = themeSchema.parse(theme);
  const resolvedStacks = {
    sans: fonts?.sans ?? DEFAULT_DOCUMENT_FONT_STACKS.sans,
    serif: fonts?.serif ?? DEFAULT_DOCUMENT_FONT_STACKS.serif,
    mono: fonts?.mono ?? DEFAULT_DOCUMENT_FONT_STACKS.mono,
  };
  const palette = resolveDocumentPaperPalette(t.paperTheme);
  const codePalette = resolveCodePalette(t.codeTheme);
  const formulaPalette = resolveFormulaPalette(t.formulaTheme);
  return {
    '--mf-primary': documentColor(t.primaryColor),
    '--mf-size': t.fontSize + 'px',
    '--mf-leading': String(t.lineHeight),
    '--mf-font': resolvedStacks[t.fontFamily],
    '--mf-doc-code-font': resolvedStacks.mono,
    ...paperPaletteToCssVars(palette.tokens),
    ...codePaletteToCssVars(codePalette.tokens),
    ...formulaPaletteToCssVars(formulaPalette, palette.tokens),
    '--mf-paper-min-height': PAPER_SIZES[t.paperSize].heightMm + 'mm',
  };
}

export function documentStyleAttribute(theme: ThemeSpec, fonts?: DocumentFontOverrides): string {
  return escapeHtml(
    Object.entries(documentStyle(theme, fonts))
      .map(([k, v]) => k + ':' + v)
      .join(';'),
  );
}

export function variableStyleAttribute(variables: Readonly<Record<string, string>>): string {
  return escapeHtml(
    Object.entries(variables)
      .map(([key, value]) => key + ':' + value)
      .join(';'),
  );
}

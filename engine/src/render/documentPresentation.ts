import css from '../../../src/styles/document.css?raw';
import {DEFAULT_THEME, type ThemeSpec} from '../model/document';
import {themeSchema} from '../model/themeSchema';
import {documentColor, escapeHtml} from '../policy/htmlRules';
import {PAPER_SIZES} from '../model/paperSizes';
import {codePaletteToCssVars, resolveCodePalette} from './codePalettes';
import {paperPaletteToCssVars, resolveDocumentPaperPalette} from './documentPalettes';
import {formulaPaletteToCssVars, resolveFormulaPalette} from './formulaPalettes';
export const DOCUMENT_CSS = css;
export function documentStyle(theme: ThemeSpec = DEFAULT_THEME): Record<string, string> {
  const t = themeSchema.parse(theme);
  const fonts = {
    sans: 'system-ui,"Microsoft YaHei","PingFang SC",sans-serif',
    serif: '"Noto Serif CJK SC","Songti SC",SimSun,serif',
    mono: 'Consolas,"Cascadia Code",monospace',
  };
  const palette = resolveDocumentPaperPalette(t.paperTheme);
  const codePalette = resolveCodePalette(t.codeTheme);
  const formulaPalette = resolveFormulaPalette(t.formulaTheme);
  return {
    '--mf-primary': documentColor(t.primaryColor),
    '--mf-size': t.fontSize + 'px',
    '--mf-leading': String(t.lineHeight),
    '--mf-font': fonts[t.fontFamily],
    ...paperPaletteToCssVars(palette.tokens),
    ...codePaletteToCssVars(codePalette.tokens),
    ...formulaPaletteToCssVars(formulaPalette, palette.tokens),
    '--mf-paper-min-height': PAPER_SIZES[t.paperSize].heightMm + 'mm',
  };
}
export function documentStyleAttribute(theme: ThemeSpec): string {
  return escapeHtml(
    Object.entries(documentStyle(theme))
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

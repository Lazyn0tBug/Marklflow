import {describe, expect, it, vi} from 'vitest';
vi.mock('../../engine/src/render/htmlPaginator', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../engine/src/render/htmlPaginator')>();
  return {
    ...actual,
    paginatePreparedContent: vi.fn(async (input) => ({
      html: '<div class="pagedjs_page">PAGED</div>',
      css: `${input.presentation.css}\n.mf-doc{--mf-font:${input.presentation.variables['--mf-font']};--mf-doc-code-font:${input.presentation.variables['--mf-doc-code-font']}}`,
      total: 1,
    })),
  };
});
import {
  createNewDocument,
  documentStyle,
  generateExportHtml,
  generatePdfHtml,
  paginatePreparedContent,
  prepareExportContent,
  resolveDocumentExportFonts,
} from '@marklflow/engine';
import {resolveDocxTypographyFonts} from '@marklflow/engine/docx';
import {
  CUSTOM_FONT_PRESET_ID,
  DEFAULT_TYPOGRAPHY_PREFERENCES,
  toDocumentFontOverrides,
  type TypographyPreferences,
} from '@/src/application/theme/typography';

describe('document typography alignment across preview, HTML, PDF, and DOCX export (Phase 3)', () => {
  const customTypography: TypographyPreferences = {
    ...DEFAULT_TYPOGRAPHY_PREFERENCES,
    document: {
      ...DEFAULT_TYPOGRAPHY_PREFERENCES.document,
      sans: {presetId: CUSTOM_FONT_PRESET_ID, customFamily: 'MiSans'},
      serif: {presetId: CUSTOM_FONT_PRESET_ID, customFamily: 'Source Han Serif SC'},
      mono: {presetId: CUSTOM_FONT_PRESET_ID, customFamily: 'Maple Mono'},
    },
  };

  it('derives structured DocumentFontOverrides from TypographyPreferences', () => {
    const overrides = toDocumentFontOverrides(customTypography);
    expect(overrides.sans).toContain('"MiSans"');
    expect(overrides.serif).toContain('"Source Han Serif SC"');
    expect(overrides.mono).toContain('"Maple Mono"');
    expect(overrides.primarySans).toBe('MiSans');
    expect(overrides.primarySerif).toBe('Source Han Serif SC');
    expect(overrides.primaryMono).toBe('Maple Mono');
  });

  it('applies document font overrides to documentStyle and resolves structured export fonts', () => {
    const overrides = toDocumentFontOverrides(customTypography);
    const serifDoc = createNewDocument('Serif Export');
    serifDoc.markdown = '# Title\n\n`inline()`';
    serifDoc.theme.fontFamily = 'serif';

    const style = documentStyle(serifDoc.theme, overrides);
    expect(style['--mf-font']).toContain('"Source Han Serif SC"');
    expect(style['--mf-doc-code-font']).toContain('"Maple Mono"');

    const resolved = resolveDocumentExportFonts(serifDoc.theme, overrides);
    expect(resolved).toEqual({
      body: 'Source Han Serif SC',
      code: 'Maple Mono',
    });

    const monoDoc = createNewDocument('Mono Export');
    monoDoc.markdown = '# Mono';
    monoDoc.theme.fontFamily = 'mono';
    expect(resolveDocumentExportFonts(monoDoc.theme, overrides)).toEqual({
      body: 'Maple Mono',
      code: 'Maple Mono',
    });
  });

  it('propagates structured fonts into prepareExportContent, renderConfigVersion, HTML, PDF, and DOCX font resolution', async () => {
    const doc = createNewDocument('Typography Contract');
    doc.markdown = '# Heading\n\nBody text with `const x = 1`.';
    doc.theme.fontFamily = 'sans';
    const overrides = toDocumentFontOverrides(customTypography);

    const baselineArtifact = await prepareExportContent(doc, {mathMode: 'svg'});
    const customArtifact = await prepareExportContent(doc, {
      mathMode: 'svg',
      fonts: overrides,
    });

    expect(customArtifact.presentation.fonts).toEqual({
      body: 'MiSans',
      code: 'Maple Mono',
    });
    expect(customArtifact.presentation.variables['--mf-font']).toContain('"MiSans"');
    expect(customArtifact.presentation.variables['--mf-doc-code-font']).toContain('"Maple Mono"');
    expect(customArtifact.source.renderConfigVersion).not.toBe(
      baselineArtifact.source.renderConfigVersion,
    );

    // DOCX exporter reads structured presentation.fonts instead of substring-matching CSS strings.
    expect(resolveDocxTypographyFonts(customArtifact)).toEqual({
      body: 'MiSans',
      code: 'Maple Mono',
    });

    // Legacy artifact without presentation.fonts still falls back cleanly to concrete font names.
    const {fonts: _omitted, ...legacyPresentation} = customArtifact.presentation;
    const legacyArtifact = {
      ...customArtifact,
      presentation: legacyPresentation,
    };
    expect(resolveDocxTypographyFonts(legacyArtifact)).toEqual({
      body: 'MiSans',
      code: 'Maple Mono',
    });

    // Single-file HTML and PDF HTML embed both --mf-font and --mf-doc-code-font.
    const html = await generateExportHtml(customArtifact, {title: doc.meta.title});
    expect(html).toContain('--mf-font:');
    expect(html).toContain('MiSans');
    expect(html).toContain('--mf-doc-code-font:');
    expect(html).toContain('Maple Mono');

    const pdfHtml = await generatePdfHtml(customArtifact, {title: doc.meta.title});
    expect(paginatePreparedContent).toHaveBeenCalledWith(customArtifact, undefined, {
      priority: 'export',
    });
    expect(pdfHtml).toContain('--mf-font:');
    expect(pdfHtml).toContain('MiSans');
    expect(pdfHtml).toContain('--mf-doc-code-font:');
    expect(pdfHtml).toContain('Maple Mono');
  });
});

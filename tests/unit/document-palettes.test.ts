import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {
  createNewDocument,
  DOCUMENT_CSS,
  DOCUMENT_PAPER_CSS_VARS,
  DOCUMENT_PAPER_LIST,
  DOCUMENT_PAPER_PALETTES,
  documentStyle,
  generateExportHtml,
  pageCss,
  prepareExportContent,
  resolveDocumentPaperPalette,
} from '@marklflow/engine';
import {
  DEFAULT_THEME,
  LIGHT_PAPER_THEME_IDS,
  normalizePaperTheme,
  themeSchema,
} from '@marklflow/engine/model';
import {buildSvg} from '../../engine/src/export/imageCapture';

/**
 * 文档浅色纸面色系表与 `document.css` 语义变量化验收单测（§8H P2）。
 */

function hexLuminance(hex: string): number {
  const raw = hex.slice(1);
  const channels = [0, 2, 4].map((offset) => {
    const srgb = Number.parseInt(raw.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

describe('文档浅色纸面色系表（§8H P2）', () => {
  it('全部纸面方案均使用标准 #rrggbb 十六进制，并严格保持浅底深字高对比', () => {
    expect(DOCUMENT_PAPER_LIST.map((p) => p.id)).toEqual([...LIGHT_PAPER_THEME_IDS]);
    for (const palette of DOCUMENT_PAPER_LIST) {
      for (const value of Object.values(palette.tokens)) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
        expect(value).not.toContain('oklch(');
      }
      // 浅色纸面背景亮度必须 > 0.85，正文墨色亮度必须 < 0.15
      expect(hexLuminance(palette.tokens.paper), `${palette.id} paper luminance`).toBeGreaterThan(
        0.85,
      );
      expect(hexLuminance(palette.tokens.ink), `${palette.id} ink luminance`).toBeLessThan(0.15);
    }
  });

  it('themeSchema 放行全部浅色方案并向后兼容历史 dark-slate，渲染时自动归入浅色系 clean-white', () => {
    for (const id of LIGHT_PAPER_THEME_IDS) {
      expect(themeSchema.safeParse({...DEFAULT_THEME, paperTheme: id}).success).toBe(true);
    }
    expect(themeSchema.safeParse({...DEFAULT_THEME, paperTheme: 'dark-slate'}).success).toBe(true);
    expect(themeSchema.safeParse({...DEFAULT_THEME, paperTheme: 'midnight'}).success).toBe(false);

    expect(normalizePaperTheme('dark-slate')).toBe('clean-white');
    expect(normalizePaperTheme(undefined)).toBe('clean-white');
    expect(resolveDocumentPaperPalette('dark-slate').id).toBe('clean-white');

    const legacyStyle = documentStyle({...DEFAULT_THEME, paperTheme: 'dark-slate'});
    expect(legacyStyle['--mf-paper']).toBe(DOCUMENT_PAPER_PALETTES['clean-white'].tokens.paper);
    expect(legacyStyle['--mf-doc-ink']).toBe(DOCUMENT_PAPER_PALETTES['clean-white'].tokens.ink);
    expect(legacyStyle['--mf-ink']).toBe(DOCUMENT_PAPER_PALETTES['clean-white'].tokens.ink);
  });

  it('document.css 消费每一项纸面语义变量且兜底值与 clean-white 逐项一致', () => {
    const clean = DOCUMENT_PAPER_PALETTES['clean-white'].tokens;
    for (const [key, cssVar] of Object.entries(DOCUMENT_PAPER_CSS_VARS) as Array<
      [keyof typeof clean, string]
    >) {
      expect(DOCUMENT_CSS, `DOCUMENT_CSS should reference ${cssVar}`).toContain(`var(${cssVar}`);
      expect(DOCUMENT_CSS, `DOCUMENT_CSS fallback for ${cssVar}`).toContain(clean[key]);
    }
    // 外壳不写死 #fff，避免在暖纸/柔灰/微青方案下出现白边
    expect(DOCUMENT_CSS).toMatch(/\.mf-document-shell\s*\{[^}]*background:\s*transparent/);
  });

  it('暖纸与微青方案通过 documentStyle 注入并随单文件 HTML 导出保持一致', async () => {
    for (const paperTheme of ['warm-paper', 'soft-gray', 'soft-sage'] as const) {
      const doc = createNewDocument(`纸面-${paperTheme}`);
      doc.theme = {...doc.theme, paperTheme};
      doc.markdown = '# 标题\n\n> 引用\n\n| 列 |\n| --- |\n| 值 |\n\n`inline`';
      const style = documentStyle(doc.theme);
      const expected = DOCUMENT_PAPER_PALETTES[paperTheme].tokens;
      expect(style['--mf-paper']).toBe(expected.paper);
      expect(style['--mf-doc-quote-bg']).toBe(expected.quoteBg);
      expect(style['--mf-doc-table-head']).toBe(expected.tableHeadBg);
      expect(style['--mf-doc-inline-code-bg']).toBe(expected.inlineCodeBg);

      const html = await generateExportHtml(await prepareExportContent(doc));
      expect(html).toContain(`--mf-paper:${expected.paper}`);
      expect(html).toContain(`--mf-doc-quote-bg:${expected.quoteBg}`);
      expect(html).not.toContain('oklch(');
    }
  });

  it('图片导出 buildSvg 保留 mf-pagination 宿主类名，使分页纸张底色与代码块换行规则生效', () => {
    const page = document.createElement('div');
    page.className = 'pagedjs_page';
    page.innerHTML =
      '<div class="pagedjs_sheet"><article class="mf-doc"><p>暖纸</p></article></div>';

    const prevBodyClass = document.body.className;
    try {
      document.body.className = '';
      const defaultSvg = buildSvg(
        page,
        '.mf-pagination .pagedjs_sheet{background:#fbf7ee}',
        400,
        600,
      );
      expect(defaultSvg).toContain('class="mf-pagination"');
      expect(defaultSvg).toContain('background:#fbf7ee');

      document.body.className = 'custom-host';
      const mergedSvg = buildSvg(page, '', 400, 600);
      expect(mergedSvg).toContain('class="custom-host mf-pagination"');

      document.body.className = 'mf-pagination';
      const inheritedSvg = buildSvg(page, '', 400, 600);
      expect(inheritedSvg).toContain('class="mf-pagination"');
      expect(inheritedSvg).not.toContain('mf-pagination mf-pagination');
    } finally {
      document.body.className = prevBodyClass;
    }
  });

  it('分页样式与预览样式表不强覆写 --mf-paper 为纯白，确保分页预览保留所选纸面色系', () => {
    const pagedCss = pageCss(DEFAULT_THEME.margins, 'A4', {printHidesUI: false});
    expect(pagedCss).not.toContain('--mf-paper:#fff');
    expect(pagedCss).not.toContain('--mf-paper: #fff');

    const previewCss = readFileSync('src/styles/preview.css', 'utf8');
    expect(previewCss).toMatch(/\.mf-pagination\s+\.pagedjs_sheet\s*\{[^}]*var\(--mf-paper/);
    expect(previewCss).not.toMatch(/\.mf-pagination\s+\.pagedjs_sheet\s*\{[^}]*background:\s*#fff/);
  });
});

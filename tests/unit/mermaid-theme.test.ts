import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

const native = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn<(id: string, code: string, host: Element) => Promise<{svg: string}>>(),
}));

vi.mock('mermaid', () => ({default: native}));

import {
  createNewDocument,
  DOCUMENT_CSS,
  prepareExportContent,
  renderDocument,
  renderMermaidDiagram,
} from '@marklflow/engine';
import {
  DEFAULT_MERMAID_THEME,
  DEFAULT_THEME,
  MERMAID_THEME_IDS,
  MERMAID_THEME_OPTIONS,
  normalizeMermaidTheme,
  themeSchema,
} from '@marklflow/engine/model';
import {RenderConfigVersion} from '@/src/application/tasks/previewIdentity';
import {sharedDom} from '@/src/platform/web/sharedDom';

/**
 * Mermaid 图表主题接入与缓存版本联动验收单测（§8H P4）。
 */

const SAMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><defs><path id="m1" d="M0 0L4 4"/></defs><rect fill="#112233" width="20" height="20"/><use href="#m1"/></svg>';

beforeEach(() => {
  native.initialize.mockReset();
  native.render.mockReset();
  native.render.mockResolvedValue({svg: SAMPLE_SVG});
});

afterEach(() => {
  expect(document.querySelectorAll('[data-mermaid-host]')).toHaveLength(0);
  expect(sharedDom.snapshot()).toEqual({active: undefined, waiting: [], blocked: false});
});

describe('Mermaid 图表主题模型与 Schema 兼容性（§8H P4）', () => {
  it('themeSchema 兼容缺省 mermaidTheme 并自动回落 default，合法枚举放行、非法值拒收', () => {
    expect(MERMAID_THEME_OPTIONS.map((item) => item.id)).toEqual([...MERMAID_THEME_IDS]);

    const {mermaidTheme: _omitted, ...legacyTheme} = DEFAULT_THEME;
    expect(_omitted).toBe(DEFAULT_MERMAID_THEME);
    const parsedLegacy = themeSchema.safeParse(legacyTheme);
    expect(parsedLegacy.success).toBe(true);
    if (parsedLegacy.success) expect(parsedLegacy.data.mermaidTheme).toBe('default');

    for (const id of MERMAID_THEME_IDS) {
      expect(themeSchema.safeParse({...DEFAULT_THEME, mermaidTheme: id}).success).toBe(true);
    }
    expect(themeSchema.safeParse({...DEFAULT_THEME, mermaidTheme: 'neon'}).success).toBe(false);

    expect(normalizeMermaidTheme(undefined)).toBe('default');
    expect(normalizeMermaidTheme('unknown')).toBe('default');
    expect(normalizeMermaidTheme('forest')).toBe('forest');
  });
});

describe('Mermaid 图表主题透传、清理恢复与自包含 SVG 校验（§8H P4）', () => {
  it('renderMermaidDiagram 按传入主题初始化并在清理阶段恢复默认主题', async () => {
    for (const theme of ['default', 'neutral', 'forest', 'dark'] as const) {
      native.initialize.mockClear();
      const html = await renderMermaidDiagram('graph LR; A-->B', theme);
      expect(html).toContain('<svg');
      expect(native.initialize).toHaveBeenCalledTimes(2);
      expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({
        theme,
        securityLevel: 'strict',
        htmlLabels: false,
      });
      // 清理阶段恢复为 default，防止跨文档/跨任务状态泄漏
      expect(native.initialize.mock.calls[1]?.[0]).toMatchObject({
        theme: 'default',
      });
    }
  });

  it('兼容旧布尔入参（true→dark、false→default），失败路径同样恢复默认主题', async () => {
    await renderMermaidDiagram('graph LR; A-->B', true);
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'dark'});
    expect(native.initialize.mock.calls[1]?.[0]).toMatchObject({theme: 'default'});

    native.initialize.mockClear();
    native.render.mockRejectedValueOnce(new Error('mermaid boom'));
    await expect(renderMermaidDiagram('bad', 'forest')).rejects.toThrow('mermaid boom');
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'forest'});
    expect(native.initialize.mock.calls[1]?.[0]).toMatchObject({theme: 'default'});
  });

  it('renderDocument 透传 mermaidTheme，dark 主题附带 mf-diagram-dark 卡片类且保持自包含 SVG', async () => {
    const markdown = '```mermaid\ngraph TD\n  A --> B\n```';

    const forest = await renderDocument(markdown, 'mathml', undefined, {mermaidTheme: 'forest'});
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'forest'});
    expect(forest.diagnostics).toHaveLength(0);
    expect(forest.html).not.toContain('mf-diagram-dark');
    expect(forest.html).toContain('<svg');

    native.initialize.mockClear();
    const dark = await renderDocument(markdown, 'mathml', undefined, {mermaidTheme: 'dark'});
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'dark'});
    expect(dark.diagnostics).toHaveLength(0);
    expect(dark.html).toContain('class="mf-diagram mf-diagram-dark"');
    expect(DOCUMENT_CSS).toContain('.mf-doc .mf-diagram-dark');

    // 验证自包含 SVG ID 作用域改写仍正常工作
    const root = document.createElement('div');
    root.innerHTML = dark.html;
    const href = root.querySelector('use')?.getAttribute('href');
    expect(href).toMatch(/^#mf_svg_/);
    expect(root.querySelector('path')?.id).toBe(href?.slice(1));
  });

  it('prepareExportContent 透传 doc.theme.mermaidTheme 并联动导出与预览缓存版本递增', async () => {
    const doc = createNewDocument('Mermaid 主题导出');
    doc.markdown = '# 图表\n\n```mermaid\ngraph LR\n  A --> B\n```\n';

    const version = new RenderConfigVersion({
      theme: doc.theme,
      mathMode: doc.options.mathMode,
    });
    const v1 = version.value;

    const firstExport = await prepareExportContent(doc);
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'default'});

    native.initialize.mockClear();
    doc.theme = {...doc.theme, mermaidTheme: 'neutral'};
    const v2 = version.update({theme: doc.theme, mathMode: doc.options.mathMode});
    expect(v2).toBe(v1 + 1);

    const secondExport = await prepareExportContent(doc);
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'neutral'});
    expect(secondExport.source.renderConfigVersion).not.toBe(
      firstExport.source.renderConfigVersion,
    );

    // 同一配置重复更新不递增版本号
    expect(version.update({theme: doc.theme, mathMode: doc.options.mathMode})).toBe(v2);
  });
});

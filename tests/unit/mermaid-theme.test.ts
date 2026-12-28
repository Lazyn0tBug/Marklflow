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
  DEFAULT_DIAGRAM_THEME,
  DEFAULT_FORMULA_THEME,
  DEFAULT_THEME,
  DIAGRAM_THEME_IDS,
  DIAGRAM_THEME_OPTIONS,
  FORMULA_THEME_IDS,
  FORMULA_THEME_OPTIONS,
  normalizeDiagramTheme,
  normalizeFormulaTheme,
  themeSchema,
} from '@marklflow/engine/model';
import {RenderConfigVersion} from '@/src/application/tasks/previewIdentity';
import {sharedDom} from '@/src/platform/web/sharedDom';

/**
 * 图示主题（Mermaid / Graphviz 共享）与公式角色槽位、历史 mermaidTheme 归一及缓存版本联动验收单测。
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

describe('图示与公式主题模型、Schema 校验与历史 mermaidTheme 归一', () => {
  it('themeSchema 放行合法枚举、拒收非法值，并兼容历史 mermaidTheme 迁移与优先级', () => {
    expect(DIAGRAM_THEME_OPTIONS.map((item) => item.id)).toEqual([...DIAGRAM_THEME_IDS]);
    expect(FORMULA_THEME_IDS).toEqual(['document-ink', 'academic-navy', 'soft-card', 'dark-chalk']);
    expect(FORMULA_THEME_OPTIONS.map((item) => item.id)).toEqual([...FORMULA_THEME_IDS]);

    const {
      diagramTheme: _omittedDiagram,
      formulaTheme: _omittedFormula,
      ...bareTheme
    } = DEFAULT_THEME;
    expect(_omittedDiagram).toBe(DEFAULT_DIAGRAM_THEME);
    expect(_omittedFormula).toBe(DEFAULT_FORMULA_THEME);

    // 1. 两者均缺省时回落默认
    const parsedBare = themeSchema.safeParse(bareTheme);
    expect(parsedBare.success).toBe(true);
    if (parsedBare.success) {
      expect(parsedBare.data.diagramTheme).toBe('default');
      expect(parsedBare.data.formulaTheme).toBe('document-ink');
      expect('mermaidTheme' in parsedBare.data).toBe(false);
    }

    // 2. 历史存储仅含 mermaidTheme 时自动迁移到 diagramTheme
    const parsedLegacy = themeSchema.safeParse({...bareTheme, mermaidTheme: 'forest'});
    expect(parsedLegacy.success).toBe(true);
    if (parsedLegacy.success) {
      expect(parsedLegacy.data.diagramTheme).toBe('forest');
      expect('mermaidTheme' in parsedLegacy.data).toBe(false);
    }

    // 3. diagramTheme 与历史 mermaidTheme 同时存在时以 diagramTheme 为准
    const parsedBoth = themeSchema.safeParse({
      ...bareTheme,
      diagramTheme: 'neutral',
      mermaidTheme: 'forest',
    });
    expect(parsedBoth.success).toBe(true);
    if (parsedBoth.success) {
      expect(parsedBoth.data.diagramTheme).toBe('neutral');
      expect('mermaidTheme' in parsedBoth.data).toBe(false);
    }

    // 4. 合法枚举放行、非法值拒收
    for (const id of DIAGRAM_THEME_IDS) {
      expect(themeSchema.safeParse({...DEFAULT_THEME, diagramTheme: id}).success).toBe(true);
    }
    for (const id of FORMULA_THEME_IDS) {
      expect(themeSchema.safeParse({...DEFAULT_THEME, formulaTheme: id}).success).toBe(true);
    }
    expect(themeSchema.safeParse({...DEFAULT_THEME, diagramTheme: 'neon'}).success).toBe(false);
    expect(themeSchema.safeParse({...bareTheme, mermaidTheme: 'neon'}).success).toBe(false);
    expect(themeSchema.safeParse({...DEFAULT_THEME, formulaTheme: 'sepia'}).success).toBe(false);

    // 5. 归一化函数安全回落默认
    expect(normalizeDiagramTheme(undefined)).toBe('default');
    expect(normalizeDiagramTheme('unknown')).toBe('default');
    expect(normalizeDiagramTheme('forest')).toBe('forest');
    expect(normalizeFormulaTheme(undefined)).toBe('document-ink');
    expect(normalizeFormulaTheme('unknown')).toBe('document-ink');
    expect(normalizeFormulaTheme('dark-chalk')).toBe('dark-chalk');
  });
});

describe('图示主题透传（Mermaid + Graphviz）、清理恢复与自包含 SVG 校验', () => {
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
      if (theme === 'dark') {
        expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({
          theme: 'dark',
          themeVariables: expect.objectContaining({
            darkMode: true,
            primaryTextColor: '#f9fafb',
            textColor: '#f9fafb',
            edgeLabelBackground: '#141923',
          }),
        });
      }
      // 清理阶段恢复为 default，防止跨文档/跨任务状态泄漏
      expect(native.initialize.mock.calls[1]?.[0]).toMatchObject({
        theme: 'default',
      });
    }
  });

  it('深色图形下自动修复黑字沉底、浅色自定义节点白字发虚与暗色连线不可见问题', async () => {
    const lowContrastSvg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 120">',
      '  <defs><marker id="arr"><path d="M0 0 L6 3 L0 6" fill="#000000"/></marker></defs>',
      '  <path id="edge-link" class="flowchart-link" fill="none" stroke="#000000" d="M10 60 L120 60"/>',
      '  <text id="canvas-title" x="10" y="20" fill="#000000">暗画布黑字</text>',
      '  <g class="node"><rect fill="#1f2937" width="80" height="30"/><text id="dark-node-text" fill="rgb(0, 0, 0)">暗节点黑字</text></g>',
      '  <g class="node"><rect fill="#fef3c7" width="80" height="30"/><text id="light-node-text" fill="#f9fafb">浅节点白字</text></g>',
      '</svg>',
    ].join('');
    native.render.mockResolvedValueOnce({svg: lowContrastSvg});

    const html = await renderMermaidDiagram('graph LR; A-->B', 'dark');
    const wrap = document.createElement('div');
    wrap.innerHTML = html;

    // 暗画布与暗节点上的黑字自动提亮为高对比浅色
    expect(wrap.querySelector('#canvas-title')?.getAttribute('fill')).toBe('#f9fafb');
    expect(wrap.querySelector('#dark-node-text')?.getAttribute('fill')).toBe('#f9fafb');
    // 作者自定义浅黄节点上的白字自动翻转为深墨色
    expect(wrap.querySelector('#light-node-text')?.getAttribute('fill')).toBe('#0f172a');
    // 暗色连线与箭头自动提亮
    expect(wrap.querySelector('#edge-link')?.getAttribute('stroke')).toBe('#9ca3af');
    expect(wrap.querySelector('marker path')?.getAttribute('fill')).toBe('#9ca3af');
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

  it('renderDocument 透传 diagramTheme 至 Mermaid 与 DOT，dark 主题统一附带 mf-diagram-dark', async () => {
    const markdown = [
      '```mermaid',
      'graph TD',
      '  A --> B',
      '```',
      '',
      '```dot',
      'A -> B',
      '```',
    ].join('\n');

    const forest = await renderDocument(markdown, 'mathml', undefined, {diagramTheme: 'forest'});
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'forest'});
    expect(forest.diagnostics).toHaveLength(0);
    expect(forest.html).not.toContain('mf-diagram-dark');
    expect(forest.html).toContain('#ecfdf5');

    native.initialize.mockClear();
    const dark = await renderDocument(markdown, 'mathml', undefined, {diagramTheme: 'dark'});
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'dark'});
    expect(dark.diagnostics).toHaveLength(0);
    expect(DOCUMENT_CSS).toContain('.mf-doc .mf-diagram-dark');
    expect(DOCUMENT_CSS).toContain('--mf-formula-ink');

    // 验证 Mermaid 与 DOT 的 figure 均携带 mf-diagram-dark 且自包含 SVG ID 作用域改写正常
    const root = document.createElement('div');
    root.innerHTML = dark.html;
    const figures = [...root.querySelectorAll('figure.mf-diagram')];
    expect(figures).toHaveLength(2);
    for (const fig of figures) {
      expect(fig.classList.contains('mf-diagram-dark')).toBe(true);
    }
    expect(dark.html).toContain('#1f2937');
    const href = root.querySelector('use')?.getAttribute('href');
    expect(href).toMatch(/^#mf_svg_/);
    expect(root.querySelector('path')?.id).toBe(href?.slice(1));
  });

  it('prepareExportContent 透传 doc.theme.diagramTheme 并联动导出与预览缓存版本递增', async () => {
    const doc = createNewDocument('图示主题导出');
    doc.markdown = '# 图表\n\n```mermaid\ngraph LR\n  A --> B\n```\n\n```dot\nA -> B\n```\n';

    const version = new RenderConfigVersion({
      theme: doc.theme,
      mathMode: doc.options.mathMode,
    });
    const v1 = version.value;

    const firstExport = await prepareExportContent(doc);
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'default'});

    native.initialize.mockClear();
    doc.theme = {...doc.theme, diagramTheme: 'neutral'};
    const v2 = version.update({theme: doc.theme, mathMode: doc.options.mathMode});
    expect(v2).toBe(v1 + 1);

    const secondExport = await prepareExportContent(doc);
    expect(native.initialize.mock.calls[0]?.[0]).toMatchObject({theme: 'neutral'});
    expect(secondExport.html).toContain('#f5f5f5');
    expect(secondExport.source.renderConfigVersion).not.toBe(
      firstExport.source.renderConfigVersion,
    );

    // 同一配置重复更新不递增版本号
    expect(version.update({theme: doc.theme, mathMode: doc.options.mathMode})).toBe(v2);
  });

  it('单行独立 $$...$$ 升级为块级公式以承载公式色板卡片，行内 $...$ 与混排 $$...$$ 保持行内呈现', async () => {
    const {INITIAL_SAMPLE_MARKDOWN} = await import('@marklflow/engine/model');
    const {mathExpressions} = await import('@marklflow/engine/parse');
    const {documentStyle, parseMarkdownToHtml} = await import('@marklflow/engine');

    const sampleExprs = mathExpressions(INITIAL_SAMPLE_MARKDOWN, true);
    const displayExprs = sampleExprs.filter((item) => item.display);
    expect(displayExprs.length).toBe(4);
    expect(displayExprs.map((item) => item.value)).toContain('e^{i\\pi} + 1 = 0');

    const edgeMarkdown = [
      '\ufeff$$e^{i\\pi} + 1 = 0$$',
      '',
      '$x + 1$',
      '',
      '文中混排 $$y = 2$$ 不升格。',
    ].join('\n');
    const edgeExprs = mathExpressions(edgeMarkdown, true);
    expect(edgeExprs.map((item) => item.display)).toEqual([true, false, false]);

    const html = parseMarkdownToHtml(edgeMarkdown, {
      preparedMath: (value, display) =>
        display
          ? `<math display="block"><mi>${value}</mi></math>`
          : `<span class="markflow-inline-math"><math><mi>${value}</mi></math></span>`,
    });
    expect(html).toContain('<div class="mf-math"');
    expect(html).toContain('<span class="markflow-inline-math"');

    const darkChalkVars = documentStyle({...DEFAULT_THEME, formulaTheme: 'dark-chalk'});
    expect(darkChalkVars['--mf-formula-ink']).toBe('#f8fafc');
    expect(darkChalkVars['--mf-formula-block-bg']).toBe('#18202c');
    expect(darkChalkVars['--mf-formula-inline-ink']).toBe('#1e293b');
    expect(darkChalkVars['--mf-formula-inline-bg']).toBe('#e2e8f0');
    expect(DOCUMENT_CSS).toContain('--mf-formula-inline-bg');
    expect(DOCUMENT_CSS).toContain('--mf-formula-inline-padding');
  });
});

// @vitest-environment jsdom
import {describe, expect, it} from 'vitest';
import {
  createDiagramRegistry,
  parseDotToGraph,
  renderDocument,
  renderDotToSVG,
  type DiagramEngineAdapter,
} from '@marklflow/engine';
import {
  DIAGRAM_ENGINE_IDS,
  DIAGRAM_THEME_IDS,
  DIAGRAM_THEME_PALETTES,
  diagramThemeToPlantUmlSkinparams,
} from '@marklflow/engine/model';

describe('图形渲染（Graphviz / PlantUML / 可扩展引擎）与统一色板映射', () => {
  it('keeps DOT default attribute statements out of the node list', () => {
    const graph = parseDotToGraph(
      'digraph G {\n node [shape=box, fillcolor="#f0fdf4", color="#16a34a"];\n edge [color="#0d9488"];\n A -> B;\n}',
    );
    expect([...graph.nodes.keys()]).toEqual(['A', 'B']);
    expect(graph.edges).toEqual([{from: 'A', to: 'B', color: '#0d9488'}]);
  });

  it('leaves unspecified fillcolor and color undefined in parseDotToGraph so diagramTheme can supply defaults', () => {
    const graph = parseDotToGraph('digraph G {\n A -> B;\n}');
    expect(graph.nodes.get('A')?.fillcolor).toBeUndefined();
    expect(graph.nodes.get('A')?.color).toBeUndefined();
    expect(graph.edges[0]?.color).toBeUndefined();
  });

  it('reads a node stroke from color, not from fillcolor', () => {
    const graph = parseDotToGraph(
      'digraph G {\n A [label="A", fillcolor="#e0f2fe", color="#0284c7"];\n}',
    );
    expect(graph.nodes.get('A')).toMatchObject({fillcolor: '#e0f2fe', color: '#0284c7'});
    const svg = renderDotToSVG(
      'digraph G {\n A [label="A", fillcolor="#e0f2fe", color="#0284c7"];\n}',
    );
    expect(svg).toContain('stroke="#0284c7"');
    expect(svg).not.toContain('stroke="#e0f2fe"');
  });

  it('applies DOT node defaults to nodes without their own attributes', () => {
    const graph = parseDotToGraph(
      'digraph G {\n node [fillcolor="#f0fdf4", color="#16a34a"];\n A [label="A"];\n B [label="B", color="#0284c7"];\n}',
    );
    expect(graph.nodes.get('A')).toMatchObject({fillcolor: '#f0fdf4', color: '#16a34a'});
    expect(graph.nodes.get('B')).toMatchObject({fillcolor: '#f0fdf4', color: '#0284c7'});
  });

  it('maps all four diagram themes to full SVG palette, unique marker ids, and semantic .mf-diagram wrapper without Tailwind classes', () => {
    const dot = [
      'digraph G {',
      '  A [label="主标题\\n副说明"];',
      '  B [label="目标节点"];',
      '  A -> B [label="连线"];',
      '}',
    ].join('\n');

    const markerIds = new Set<string>();
    for (const theme of DIAGRAM_THEME_IDS) {
      const palette = DIAGRAM_THEME_PALETTES[theme];
      const html = renderDotToSVG(dot, theme);

      expect(html).toContain(`fill="${palette.nodeFill}"`);
      expect(html).toContain(`stroke="${palette.nodeEdge}"`);
      expect(html).toContain(`fill="${palette.nodeInk}"`);
      expect(html).toContain(`fill="${palette.nodeSubInk}"`);
      expect(html).toContain(`stroke="${palette.edgeStroke}"`);
      expect(html).toContain(`fill="${palette.labelBg}"`);
      expect(html).toContain(`fill="${palette.labelInk}"`);

      // 唯一 marker id，且箭头填色跟随 edgeStroke
      const markerMatch = html.match(/<marker id="(mf-dot-arrow-\d+)"/);
      expect(markerMatch?.[1]).toBeTruthy();
      const markerId = markerMatch![1]!;
      expect(markerIds.has(markerId)).toBe(false);
      markerIds.add(markerId);
      expect(html).toContain(`marker-end="url(#${markerId})"`);
      expect(html).toContain(`<polygon points="0 0, 8 3, 0 6" fill="${palette.edgeStroke}" />`);

      // 语义容器无残留 Tailwind 工具类
      expect(html).not.toMatch(/\b(?:bg-neutral-|border-neutral-|dark:)/);
      if (theme === 'dark') {
        expect(html).toContain('class="mf-diagram mf-diagram-dark"');
      } else {
        expect(html).toContain('class="mf-diagram"');
        expect(html).not.toContain('mf-diagram-dark');
      }
    }
  });

  it('gives explicit author DOT colors strict precedence over diagramTheme palette', () => {
    const dot = [
      'digraph G {',
      '  edge [color="#ef4444"];',
      '  A [label="自定义", fillcolor="#fef3c7", color="#d97706"];',
      '  B [label="跟随主题"];',
      '  A -> B;',
      '}',
    ].join('\n');

    const html = renderDotToSVG(dot, 'dark');
    const darkPalette = DIAGRAM_THEME_PALETTES.dark;
    // 作者显式属性保留，浅黄自定义节点在深色主题下自动翻转文字为深墨色，未自定义节点仍保持浅色字
    expect(html).toContain('fill="#fef3c7"');
    expect(html).toContain('stroke="#d97706"');
    expect(html).toContain('stroke="#ef4444"');
    expect(html).toContain('fill="#0f172a"');
    // 未显式声明属性的节点仍跟随 dark 主题兜底
    expect(html).toContain(`fill="${darkPalette.nodeFill}"`);
    expect(html).toContain(`stroke="${darkPalette.nodeEdge}"`);
    expect(html).toContain(`fill="${darkPalette.nodeInk}"`);
  });

  it('projects all four diagram themes to PlantUML skinparams and covers mermaid/graphviz/plantuml engine ids', () => {
    expect(DIAGRAM_ENGINE_IDS).toEqual(['mermaid', 'graphviz', 'plantuml']);

    for (const theme of DIAGRAM_THEME_IDS) {
      const palette = DIAGRAM_THEME_PALETTES[theme];
      const skin = diagramThemeToPlantUmlSkinparams(theme).join('\n');
      expect(skin).toContain('skinparam backgroundColor transparent');
      expect(skin).toContain(`skinparam defaultFontColor ${palette.nodeInk}`);
      expect(skin).toContain(`skinparam arrowColor ${palette.edgeStroke}`);
      expect(skin).toContain(`skinparam classBackgroundColor ${palette.nodeFill}`);
      expect(skin).toContain(`skinparam classBorderColor ${palette.nodeEdge}`);
      expect(skin).toContain(`skinparam noteBackgroundColor ${palette.labelBg}`);
      expect(skin).toContain(`skinparam noteFontColor ${palette.labelInk}`);
    }
  });

  it('resolves built-in and custom PlantUML adapters through createDiagramRegistry and renders with unified diagramTheme and dark contrast adaptation', async () => {
    const receivedThemes: string[] = [];
    const receivedSkinparams: string[] = [];
    const plantUmlAdapter: DiagramEngineAdapter = {
      id: 'plantuml',
      label: 'PlantUML',
      fences: ['plantuml', 'puml'],
      async render(source, context) {
        receivedThemes.push(context.diagramTheme);
        receivedSkinparams.push(context.plantUmlSkinparams.join('\n'));
        // 故意输出落在暗画布上的黑字，验证统一深色文字对比度自适应
        return `<svg viewBox="0 0 120 40" data-puml-theme="${context.diagramTheme}"><rect fill="${context.palette.nodeFill}" stroke="${context.palette.nodeEdge}" width="120" height="40" /><text fill="#000000">${source.trim()}</text></svg>`;
      },
    };

    const registry = createDiagramRegistry([plantUmlAdapter]);
    expect(registry.resolveFence('mermaid')?.id).toBe('mermaid');
    expect(registry.resolveFence('dot')?.id).toBe('graphviz');
    expect(registry.resolveFence('graphviz')?.id).toBe('graphviz');
    expect(registry.resolveFence('plantuml')?.id).toBe('plantuml');
    expect(registry.resolveFence('puml')?.id).toBe('plantuml');

    const md = '# 图形示例\n\n```plantuml\nAlice -> Bob: Hello\n```\n';

    // 1. 注册 PlantUML 适配器时：走统一 .mf-diagram 语义容器、同步 dark 主题与 PlantUML skinparams、自适应黑字为高对比浅色并清理 data-diagram-code
    const renderedWithAdapter = await renderDocument(md, 'mathml', undefined, {
      diagramTheme: 'dark',
      diagramAdapters: [plantUmlAdapter],
    });
    expect(receivedThemes).toEqual(['dark']);
    expect(receivedSkinparams[0]).toContain(
      `skinparam arrowColor ${DIAGRAM_THEME_PALETTES.dark.edgeStroke}`,
    );
    expect(renderedWithAdapter.diagnostics).toEqual([]);
    expect(renderedWithAdapter.html).toContain('class="mf-diagram mf-diagram-dark"');
    expect(renderedWithAdapter.html).toContain(`fill="${DIAGRAM_THEME_PALETTES.dark.nodeFill}"`);
    expect(renderedWithAdapter.html).toContain(`fill="${DIAGRAM_THEME_PALETTES.dark.nodeInk}"`);
    expect(renderedWithAdapter.html).not.toContain('fill="#000000"');
    expect(renderedWithAdapter.html).toContain('Alice -&gt; Bob: Hello');
    expect(renderedWithAdapter.html).not.toContain('data-diagram-code');

    // 2. 未注册 PlantUML 适配器时：平滑降级为普通代码块，不报渲染错误
    const renderedFallback = await renderDocument(md, 'mathml', undefined, {
      diagramTheme: 'dark',
    });
    expect(renderedFallback.diagnostics).toEqual([]);
    expect(renderedFallback.html).toContain('class="mf-code"');
    expect(renderedFallback.html).toContain('language-plantuml');
    expect(renderedFallback.html).not.toContain('data-diagram-code');
  });
});

import {describe, expect, it} from 'vitest';
import {parseDotToGraph, renderDotToSVG} from '@marklflow/engine';
import {DIAGRAM_THEME_IDS, DIAGRAM_THEME_PALETTES} from '@marklflow/engine/model';

describe('Graphviz DOT 解析与图示观感色板映射', () => {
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
    // 作者显式属性保留
    expect(html).toContain('fill="#fef3c7"');
    expect(html).toContain('stroke="#d97706"');
    expect(html).toContain('stroke="#ef4444"');
    // 未显式声明属性的节点仍跟随 dark 主题兜底
    expect(html).toContain(`fill="${darkPalette.nodeFill}"`);
    expect(html).toContain(`stroke="${darkPalette.nodeEdge}"`);
  });
});

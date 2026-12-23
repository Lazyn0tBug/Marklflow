/**
 * MarkFlow (墨流) Graphviz DOT 渲染器
 * 将 DOT 语言转换为自包含、高保真 SVG 矢量图
 * 无需安装系统级 graphviz dot 工具，纯前端离线解析
 */
import {
  adaptiveNodeInksForFill,
  normalizeDiagramTheme,
  resolveDiagramPalette,
  type DiagramThemeId,
} from '../model/diagramThemes';
import {escapeHtml} from '../policy/htmlRules';

let dotMarkerSeq = 0;

export interface DotNode {
  id: string;
  label: string;
  shape?: string;
  fillcolor?: string;
  color?: string;
}

export interface DotEdge {
  from: string;
  to: string;
  label?: string;
  color?: string;
}

export interface DotGraph {
  title?: string;
  rankdir: 'TB' | 'LR' | 'BT' | 'RL';
  nodes: Map<string, DotNode>;
  edges: DotEdge[];
}

/** DOT 属性是 `key=value` 列表；值可带引号或裸写。键名整体匹配，`fillcolor` 不会被读成 `color`。 */
function parseDotAttributes(attrs: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  for (const match of attrs.matchAll(
    /([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*("([^"]*)"|'([^']*)'|[^\s,]+)/g,
  )) {
    parsed[match[1]!.toLowerCase()] = match[3] ?? match[4] ?? match[2]!;
  }
  return parsed;
}

export function parseDotToGraph(dotSource: string): DotGraph {
  const graph: DotGraph = {
    rankdir: 'TB',
    nodes: new Map(),
    edges: [],
  };

  // `node [...]` 与 `edge [...]` 是默认属性声明，对声明之后出现的节点同样生效。
  const defaultNode: Record<string, string> = {};
  const defaultEdge: Record<string, string> = {};
  const nodeAttributes = new Map<string, Record<string, string>>();

  const lines = dotSource.split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('#') || line.startsWith('/*')) {
      continue;
    }

    // 检测 rankdir
    const rankMatch = line.match(/rankdir\s*=\s*(LR|TB|BT|RL)/i);
    if (rankMatch?.[1]) {
      const rank = rankMatch[1].toUpperCase();
      if (rank === 'TB' || rank === 'LR' || rank === 'BT' || rank === 'RL') graph.rankdir = rank;
    }

    // 检测边关系: NodeA -> NodeB [label="..."]
    const edgeMatch = line.match(/([a-zA-Z0-9_]+)\s*->\s*([a-zA-Z0-9_]+)(?:\s*\[(.*?)\])?/);
    if (edgeMatch?.[1] && edgeMatch[2]) {
      const from = edgeMatch[1];
      const to = edgeMatch[2];
      const attrs = parseDotAttributes(edgeMatch[3] ?? '');

      graph.edges.push({
        from,
        to,
        ...(attrs.label === undefined ? {} : {label: attrs.label.replace(/\\n/g, ' ')}),
        ...(attrs.color === undefined ? {} : {color: attrs.color}),
      });

      if (!graph.nodes.has(from)) {
        graph.nodes.set(from, {id: from, label: from});
      }
      if (!graph.nodes.has(to)) {
        graph.nodes.set(to, {id: to, label: to});
      }
      continue;
    }

    // 检测节点定义: NodeA [label="...", fillcolor="...", color="..."]
    const nodeMatch = line.match(/^([a-zA-Z0-9_]+)\s*\[(.*?)\]/);
    if (nodeMatch?.[1] && nodeMatch[2] !== undefined) {
      const id = nodeMatch[1];
      const attrs = parseDotAttributes(nodeMatch[2]);
      const keyword = id.toLowerCase();
      // `node [...]` 与 `edge [...]` 是默认属性声明，不是图节点。
      if (keyword === 'node') {
        Object.assign(defaultNode, attrs);
        continue;
      }
      if (keyword === 'edge') {
        Object.assign(defaultEdge, attrs);
        continue;
      }
      if (keyword === 'graph' || keyword === 'strict') continue;
      nodeAttributes.set(id, attrs);
      graph.nodes.set(id, {
        id,
        label: attrs.label?.replace(/\\n/g, '\n') ?? id,
      });
    }
  }

  // 显式属性优先，其次是 DOT 默认属性声明；未声明的配色保持 undefined，由渲染阶段按图示观感色组兜底。
  for (const node of graph.nodes.values()) {
    const attrs = nodeAttributes.get(node.id) ?? {};
    const fillcolor = attrs.fillcolor ?? defaultNode.fillcolor;
    const color = attrs.color ?? defaultNode.color;
    if (fillcolor !== undefined) node.fillcolor = fillcolor;
    if (color !== undefined) node.color = color;
    node.shape = attrs.shape ?? defaultNode.shape ?? 'box';
  }
  for (const edge of graph.edges) {
    if (edge.color === undefined && defaultEdge.color !== undefined) edge.color = defaultEdge.color;
  }

  return graph;
}

/**
 * 将解析后的 DotGraph 布局并输出为美观响应式的 SVG
 */
export function renderDotToSVG(dotSource: string, diagramTheme?: DiagramThemeId): string {
  try {
    const resolvedTheme = normalizeDiagramTheme(diagramTheme);
    const palette = resolveDiagramPalette(resolvedTheme);
    const graph = parseDotToGraph(dotSource);
    const nodeList = Array.from(graph.nodes.values());
    if (nodeList.length === 0) {
      return `<div class="mf-diagnostic markflow-dot-error">未检测到有效的 DOT 节点定义</div>`;
    }

    const isLR = graph.rankdir === 'LR';
    const nodeWidth = 160;
    const nodeHeight = 54;
    const gapX = isLR ? 100 : 40;
    const gapY = isLR ? 40 : 80;

    // 简单分层拓扑计算
    const levels: Map<string, number> = new Map();
    // 寻找入度为 0 的根节点
    const inDegrees: Map<string, number> = new Map();
    for (const n of nodeList) inDegrees.set(n.id, 0);
    for (const e of graph.edges) {
      inDegrees.set(e.to, (inDegrees.get(e.to) || 0) + 1);
    }

    // BFS 赋层级
    const queue: string[] = [];
    for (const [id, deg] of inDegrees.entries()) {
      if (deg === 0) {
        levels.set(id, 0);
        queue.push(id);
      }
    }
    const firstNode = nodeList[0];
    if (queue.length === 0 && firstNode) {
      levels.set(firstNode.id, 0);
      queue.push(firstNode.id);
    }

    while (queue.length > 0) {
      const curr = queue.shift();
      if (curr === undefined) break;
      const currLvl = levels.get(curr) || 0;
      for (const e of graph.edges) {
        if (e.from === curr) {
          if (!levels.has(e.to)) {
            levels.set(e.to, currLvl + 1);
            queue.push(e.to);
          }
        }
      }
    }

    // 兜底补全层级
    for (const n of nodeList) {
      if (!levels.has(n.id)) levels.set(n.id, 0);
    }

    // 分组
    const levelGroups: Map<number, DotNode[]> = new Map();
    for (const n of nodeList) {
      const lvl = levels.get(n.id) || 0;
      const group = levelGroups.get(lvl) ?? [];
      group.push(n);
      levelGroups.set(lvl, group);
    }

    const nodePositions: Map<string, {x: number; y: number}> = new Map();
    const sortedLevels = Array.from(levelGroups.keys()).sort((a, b) => a - b);

    let maxDimX = 0;
    let maxDimY = 0;

    for (const lvl of sortedLevels) {
      const nodesInLvl = levelGroups.get(lvl);
      if (!nodesInLvl) throw new Error('DOT 布局分组缺失');
      for (const [i, node] of nodesInLvl.entries()) {
        let x: number, y: number;
        if (isLR) {
          x = 40 + lvl * (nodeWidth + gapX);
          y = 40 + i * (nodeHeight + gapY);
        } else {
          x = 40 + i * (nodeWidth + gapX);
          y = 40 + lvl * (nodeHeight + gapY);
        }
        nodePositions.set(node.id, {x, y});
        maxDimX = Math.max(maxDimX, x + nodeWidth + 40);
        maxDimY = Math.max(maxDimY, y + nodeHeight + 40);
      }
    }

    // 生成 SVG 内容（每张图使用唯一 marker id，避免同页多张 DOT 图箭头定义冲突）
    const markerId = `mf-dot-arrow-${++dotMarkerSeq}`;
    let edgesSvg = '';
    for (const e of graph.edges) {
      const p1 = nodePositions.get(e.from);
      const p2 = nodePositions.get(e.to);
      if (!p1 || !p2) continue;

      let startX: number, startY: number, endX: number, endY: number;
      if (isLR) {
        startX = p1.x + nodeWidth;
        startY = p1.y + nodeHeight / 2;
        endX = p2.x;
        endY = p2.y + nodeHeight / 2;
      } else {
        startX = p1.x + nodeWidth / 2;
        startY = p1.y + nodeHeight;
        endX = p2.x + nodeWidth / 2;
        endY = p2.y;
      }

      const ctrlX1 = isLR ? (startX + endX) / 2 : startX;
      const ctrlY1 = isLR ? startY : (startY + endY) / 2;
      const ctrlX2 = isLR ? (startX + endX) / 2 : endX;
      const ctrlY2 = isLR ? endY : (startY + endY) / 2;

      const pathData = `M ${startX} ${startY} C ${ctrlX1} ${ctrlY1}, ${ctrlX2} ${ctrlY2}, ${endX} ${endY}`;
      const edgeColor = escapeHtml(e.color || palette.edgeStroke);

      edgesSvg += `
        <path d="${pathData}" fill="none" stroke="${edgeColor}" stroke-width="2" marker-end="url(#${markerId})" />
      `;

      if (e.label) {
        const midX = (startX + endX) / 2;
        const midY = (startY + endY) / 2 - 8;
        edgesSvg += `
          <rect x="${midX - e.label.length * 4 - 4}" y="${midY - 10}" width="${e.label.length * 8 + 8}" height="16" fill="${palette.labelBg}" rx="3" opacity="0.9"/>
          <text x="${midX}" y="${midY + 2}" font-size="11" fill="${palette.labelInk}" text-anchor="middle" font-family="sans-serif">${escapeHtml(e.label)}</text>
        `;
      }
    }

    let nodesSvg = '';
    for (const node of nodeList) {
      const pos = nodePositions.get(node.id);
      if (!pos) throw new Error('DOT 节点布局缺失');
      const strokeColor = escapeHtml(node.color || palette.nodeEdge);
      const rawBgColor = node.fillcolor || palette.nodeFill;
      const bgColor = escapeHtml(rawBgColor);
      const {ink: textInk, subInk: textSubInk} = adaptiveNodeInksForFill(rawBgColor, palette);
      const lines = node.label.split('\n');

      nodesSvg += `
        <g class="graph-node" transform="translate(${pos.x}, ${pos.y})">
          <rect width="${nodeWidth}" height="${nodeHeight}" rx="6" fill="${bgColor}" stroke="${strokeColor}" stroke-width="1.5" filter="drop-shadow(0 2px 4px rgba(0,0,0,0.05))"/>
          ${lines
            .map((l, idx) => {
              const yOffset =
                lines.length === 1
                  ? nodeHeight / 2 + 4
                  : (nodeHeight / (lines.length + 1)) * (idx + 1) + 4;
              const isSub = idx > 0;
              return `<text x="${nodeWidth / 2}" y="${yOffset}" font-size="${isSub ? 10 : 12}" font-weight="${isSub ? '400' : '600'}" fill="${isSub ? textSubInk : textInk}" text-anchor="middle" font-family="sans-serif">${escapeHtml(l)}</text>`;
            })
            .join('')}
        </g>
      `;
    }

    const containerClass = resolvedTheme === 'dark' ? 'mf-diagram mf-diagram-dark' : 'mf-diagram';

    return `
      <div class="${containerClass}">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${maxDimX} ${maxDimY}" width="${maxDimX}" height="${maxDimY}" style="max-width:100%; height:auto;">
          <defs>
            <marker id="${markerId}" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="${palette.edgeStroke}" />
            </marker>
          </defs>
          ${edgesSvg}
          ${nodesSvg}
        </svg>
      </div>
    `;
  } catch (err) {
    return `<div class="mf-diagnostic markflow-dot-error">Graphviz 解析失败: ${escapeHtml(String(err))}</div>`;
  }
}

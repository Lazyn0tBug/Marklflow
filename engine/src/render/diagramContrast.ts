import {
  adaptDiagramInkForBackdrop,
  DARK_DIAGRAM_CANVAS_BG,
  diagramColorLuminance,
  parseDiagramColorRgb,
  type DiagramThemePalette,
} from '../model/diagramThemes';

/**
 * **结构化 SVG 元素最小面** ✓：同时兼容浏览器活 `Element` 与引擎 `DomElement`，
 * 使 Mermaid 与自定义图形引擎（如 PlantUML）共享同一份深色对比度自适应逻辑 ✓。
 */
export interface ContrastSvgElement {
  readonly localName: string;
  readonly parentElement: ContrastSvgElement | null;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  closest(selector: string): ContrastSvgElement | null;
  querySelectorAll(selector: string): Iterable<ContrastSvgElement>;
}

const SHAPE_TAGS = new Set(['rect', 'polygon', 'circle', 'ellipse', 'path']);

function readEffectiveFill(el: ContrastSvgElement): string | null {
  const attr = el.getAttribute('fill');
  if (attr && parseDiagramColorRgb(attr)) return attr;
  const style = el.getAttribute('style');
  if (!style) return null;
  const match = style.match(/(?:^|;)\s*fill\s*:\s*([^;]+)/i);
  if (match?.[1] && parseDiagramColorRgb(match[1])) return match[1].trim();
  return null;
}

/**
 * 向上查找承载 `<text>` / `<tspan>` 的最近不透明图形底色；
 * 未找到独立图形底板时，回落至深色卡片画布底色 `DARK_DIAGRAM_CANVAS_BG`。
 */
function resolveBackdropFillForText(el: ContrastSvgElement): string {
  let cursor = el.parentElement;
  for (let depth = 0; depth < 4 && cursor; depth++) {
    const tag = cursor.localName.toLowerCase();
    if (tag === 'svg') break;
    if (tag === 'g') {
      // 只检查当前分组下的直接图形或前景底板，忽略 defs / marker / 文本节点
      for (const candidate of cursor.querySelectorAll('rect,polygon,circle,ellipse,path')) {
        if (candidate.closest('defs,marker')) continue;
        // 优先同一分组或直接子容器中的实体背景形状（排除连线路径）
        const cls = (candidate.getAttribute('class') ?? '').toLowerCase();
        if (cls.includes('flowchart-link') || cls.includes('edge-pattern')) continue;
        if (candidate.parentElement !== cursor && candidate.parentElement?.parentElement !== cursor)
          continue;
        const fill = readEffectiveFill(candidate);
        if (fill) return fill;
      }
    }
    cursor = cursor.parentElement;
  }
  return DARK_DIAGRAM_CANVAS_BG;
}

/**
 * **深色图形 SVG 文字与连线对比度自适应** ✓：
 * 1. 遍历所有 `<text>` 与 `<tspan>`，按所在底板色（节点/标签底色或深色画布底色）检查 WCAG 对比度；
 *    低于 4.5 时自动抬升为清晰浅色或（在作者自定义浅色节点上）切回深墨色 ✓；
 * 2. 对直接落在深色画布上的纯黑/极暗连线（`fill="none"`）与箭头 `<marker>` 自动抬升至 `palette.edgeStroke` ✓。
 */
export function adaptDarkDiagramSvgContrast(
  svgRoot: ContrastSvgElement,
  palette: DiagramThemePalette,
): void {
  for (const textEl of svgRoot.querySelectorAll('text,tspan')) {
    if (textEl.closest('defs')) continue;
    const backdrop = resolveBackdropFillForText(textEl);
    const ownFill =
      readEffectiveFill(textEl) ??
      (textEl.localName.toLowerCase() === 'tspan' && textEl.parentElement
        ? readEffectiveFill(textEl.parentElement)
        : null);
    const adapted = adaptDiagramInkForBackdrop(ownFill, backdrop, {
      minContrast: 4.5,
      lightInk: palette.nodeInk,
      darkInk: '#0f172a',
    });
    if (adapted !== ownFill) {
      textEl.setAttribute('fill', adapted);
    }
  }

  for (const el of svgRoot.querySelectorAll('path,line,polyline,polygon')) {
    if (el.closest('defs')) {
      // 仅提亮 marker 里的极暗箭头填充/描边，不碰 clipPath 等定义
      if (el.closest('marker')) {
        const fillRgb = parseDiagramColorRgb(el.getAttribute('fill'));
        if (fillRgb && diagramColorLuminance(fillRgb) < 0.12) {
          el.setAttribute('fill', palette.edgeStroke);
        }
        const strokeRgb = parseDiagramColorRgb(el.getAttribute('stroke'));
        if (strokeRgb && diagramColorLuminance(strokeRgb) < 0.12) {
          el.setAttribute('stroke', palette.edgeStroke);
        }
      }
      continue;
    }

    const tag = el.localName.toLowerCase();
    if (!SHAPE_TAGS.has(tag) && tag !== 'line' && tag !== 'polyline') continue;
    const fillAttr = (el.getAttribute('fill') ?? '').trim().toLowerCase();
    const isStrokedConnector =
      tag === 'line' || tag === 'polyline' || fillAttr === 'none' || !fillAttr;
    if (!isStrokedConnector) continue;

    const strokeRgb = parseDiagramColorRgb(el.getAttribute('stroke'));
    if (strokeRgb && diagramColorLuminance(strokeRgb) < 0.12) {
      el.setAttribute('stroke', palette.edgeStroke);
    }
  }
}

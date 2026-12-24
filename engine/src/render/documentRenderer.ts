import {throwIfAborted} from './renderCancellation';
import {enginePorts} from '../export/enginePorts';
import {mathExpressionsFromTree, parseMarkdownSyntax} from '../parse/markdown';
import {parseMarkdownDocument} from './markdownHtml';
import {prepareMath} from './mathRender';
import type {DomScheduling} from './domScheduling';
import {
  createDiagramRenderContext,
  createDiagramRegistry,
  renderDotDiagram,
  type DiagramEngineAdapter,
} from './diagramRender';
import {adaptDarkDiagramSvgContrast} from './diagramContrast';
import {renderMermaidDiagram, mermaidError} from './mermaidRender';
import {normalizeDiagramTheme, type DiagramThemeId} from '../model/diagramThemes';
import {sanitizeDocumentHtml, escapeHtml, rewriteFragments} from './htmlPolicy';
export interface RenderDiagnostic {
  nodeId: string;
  message: string;
  severity: 'error' | 'warning';
  contentKind?: 'author-mathml';
}
export interface DocumentArtifact {
  html: string;
  diagnostics: RenderDiagnostic[];
}
/** **结构化 SVG 作用域元素面** ✓：同时兼容引擎 `DomElement` 与宿主活 `Element`，不点名 `HTMLElement` 全局 ✓。 */
export interface SvgScopeElement {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  readonly parentElement: SvgScopeElement | null;
  closest(selector: string): SvgScopeElement | null;
  querySelectorAll(selector: string): Iterable<SvgScopeElement>;
  readonly attributes:
    | Iterable<{readonly name: string; readonly value: string}>
    | (() => readonly {readonly name: string; readonly value: string}[]);
}
/** **结构化 SVG 作用域容器面** ✓：同时兼容 `DomContainer` 与宿主活 `HTMLElement` ✓。 */
export interface SvgScopeRoot {
  querySelectorAll(selector: string): Iterable<SvgScopeElement>;
}
let sequence = 0;
export {throwIfAborted} from './renderCancellation';
function elementAttributes(
  el: SvgScopeElement,
): readonly {readonly name: string; readonly value: string}[] {
  return typeof el.attributes === 'function' ? el.attributes() : [...el.attributes];
}
export function uniqueSvgIds(root: SvgScopeRoot): void {
  for (const svg of root.querySelectorAll('svg')) {
    if (svg.parentElement?.closest('svg')) continue;
    const prefix = 'mf_svg_' + ++sequence + '_';
    const ids = new Map<string, string>();
    for (const el of [svg, ...svg.querySelectorAll('[id]')]) {
      const id = el.getAttribute('id');
      if (id) {
        ids.set(id, prefix + ids.size);
        el.setAttribute('id', ids.get(id)!);
      }
    }
    for (const el of [svg, ...svg.querySelectorAll('*')])
      for (const attr of elementAttributes(el)) {
        const value = rewriteFragments(attr.value, ids, attr.name);
        if (value !== attr.value) el.setAttribute(attr.name, value);
      }
  }
}
/** **作者 MathML 的记录载体** ✓：孤儿片段会被净化抹掉 ✓ ⇒⇒ 事实以数据属性留在 canonical html ✓
 * ⇒⇒ DOCX 审读据此按行报告 ✓（`hidden` ✓ ⇒⇒ 不进视口、不影响导出观感 ✓）⇒⇒④。
 * **其余诊断不在此** ✓：聚合披露住应用面（状态台/消息区 ✓）⇒⇒ 视口与导出保持纯文档 ✓（2026-12-23 设计 ✓）。
 */
function renderAuthorMathmlCarrier(diagnostics: readonly RenderDiagnostic[]): string {
  const entries = diagnostics.filter((d) => d.contentKind === 'author-mathml');
  if (!entries.length) return '';
  return (
    '<div hidden data-mf-author-mathml-registry="true" role="presentation">' +
    entries
      .map(
        (d) =>
          '<li data-mf-author-mathml="true" data-line="' +
          escapeHtml(d.nodeId.slice(5)) +
          '">' +
          escapeHtml(d.nodeId + '：' + d.message) +
          '</li>',
      )
      .join('') +
    '</div>'
  );
}
export async function renderDocument(
  markdown: string,
  mode: 'mathml' | 'svg',
  signal?: AbortSignal,
  scheduling: Omit<DomScheduling, 'signal'> & {
    retainMathML?: boolean;
    diagramTheme?: DiagramThemeId;
    diagramAdapters?: readonly DiagramEngineAdapter[];
  } = {},
): Promise<DocumentArtifact> {
  throwIfAborted(signal);
  const options = {...scheduling, ...(signal ? {signal} : {})};
  const diagramTheme = normalizeDiagramTheme(scheduling.diagramTheme);
  const hostAdapters = enginePorts().diagramAdapters?.() ?? [];
  const mergedAdapters =
    scheduling.diagramAdapters && scheduling.diagramAdapters.length > 0
      ? [...hostAdapters, ...scheduling.diagramAdapters]
      : hostAdapters;
  const diagramRegistry = createDiagramRegistry(mergedAdapters);
  const hasCustomGraphviz = mergedAdapters.some(
    (adapter) => adapter.id.trim().toLowerCase() === 'graphviz',
  );
  const diagramContext = createDiagramRenderContext(diagramTheme, options);
  // **V2 单次语法解析复用** ✓（§8B V2 / §8H P1 ✓）：同一份 MDAST 既用于提取带源码位置的公式，又直接进入 HTML 转换，省去一次全文解析 ✓。
  const syntaxTree = parseMarkdownSyntax(markdown);
  const preparedMath = await prepareMath(
    mathExpressionsFromTree(syntaxTree, true),
    mode,
    options,
    scheduling.retainMathML ?? false,
  );
  throwIfAborted(signal);
  const parsed = parseMarkdownDocument(markdown, {
    mathMode: mode,
    preparedMath,
    mathSemantics: scheduling.retainMathML ?? false,
    parsedTree: syntaxTree,
    ...(mergedAdapters.length > 0 ? {diagramAdapters: mergedAdapters} : {}),
  });
  const stage = enginePorts().dom.parseHtml(parsed.html);
  const diagnostics: RenderDiagnostic[] = [...parsed.diagnostics];
  for (const el of stage.querySelectorAll(
    '[data-mermaid-code],[data-dot-code],[data-diagram-code]',
  )) {
    throwIfAborted(signal);
    const mermaidCode = el.getAttribute('data-mermaid-code');
    const dotCode = el.getAttribute('data-dot-code');
    const customCode = el.getAttribute('data-diagram-code');
    const isMermaid = mermaidCode !== null;
    const isDot = dotCode !== null;
    const engineId = el.getAttribute('data-mf-diagram') ?? '';
    const source = decodeURIComponent(
      (isMermaid ? mermaidCode : isDot ? dotCode : customCode) ?? '',
    );
    try {
      if (isMermaid) {
        el.innerHTML = await renderMermaidDiagram(source, diagramTheme, options);
      } else if (isDot) {
        const customGraphviz = hasCustomGraphviz
          ? diagramRegistry.resolveEngine('graphviz')
          : undefined;
        if (customGraphviz) {
          el.innerHTML = sanitizeDocumentHtml(await customGraphviz.render(source, diagramContext));
          if (diagramTheme === 'dark') {
            for (const svg of el.querySelectorAll('svg')) {
              adaptDarkDiagramSvgContrast(svg, diagramContext.palette);
            }
          }
        } else {
          el.innerHTML = await renderDotDiagram(source, {...options, diagramTheme});
        }
      } else {
        const adapter = diagramRegistry.resolveEngine(engineId);
        if (!adapter) {
          throw new Error('未注册图形渲染适配器：' + (engineId || 'unknown'));
        }
        el.innerHTML = sanitizeDocumentHtml(await adapter.render(source, diagramContext));
        if (diagramTheme === 'dark') {
          for (const svg of el.querySelectorAll('svg')) {
            adaptDarkDiagramSvgContrast(svg, diagramContext.palette);
          }
        }
      }
      if (diagramTheme === 'dark') {
        const currentClass = el.getAttribute('class') ?? 'mf-diagram';
        if (!currentClass.split(/\s+/).includes('mf-diagram-dark')) {
          el.setAttribute('class', currentClass + ' mf-diagram-dark');
        }
      }
    } catch (error) {
      throwIfAborted(signal);
      diagnostics.push({
        nodeId: 'line-' + (el.getAttribute('data-line') ?? ''),
        message: String(error),
        severity: 'error',
      });
      el.innerHTML = isMermaid
        ? mermaidError(source, error)
        : '<pre class="mf-diagnostic">' +
          escapeHtml(
            (isDot ? 'DOT' : engineId || '图形') + ' 无法渲染：' + String(error) + '\n' + source,
          ) +
          '</pre>';
    }
    el.removeAttribute('data-mermaid-code');
    el.removeAttribute('data-dot-code');
    el.removeAttribute('data-diagram-code');
  }
  throwIfAborted(signal);
  const root = enginePorts().dom.parseHtml(sanitizeDocumentHtml(stage.innerHTML));
  uniqueSvgIds(root);
  for (const use of root.querySelectorAll('svg use')) {
    const href = use.getAttribute('href') || use.getAttribute('xlink:href');
    let svg = use.closest('svg');
    // Numbered MathJax equations use nested SVGs sharing definitions in the outer graphic.
    while (svg?.parentElement?.closest('svg')) svg = svg.parentElement.closest('svg');
    if (
      !href?.startsWith('#') ||
      !Array.from(svg?.querySelectorAll('[id]') || []).some(
        (el) => el.getAttribute('id') === href.slice(1),
      )
    )
      diagnostics.push({
        nodeId: use.closest('[data-line]')?.getAttribute('data-line') || 'svg',
        message: 'SVG字形引用缺失或不是自包含引用',
        severity: 'error',
      });
  }
  // **诊断不进文档 html** ✓（2026-12-23 设计 ✓）：横幅与占位都由应用面承担 ✓
  // ⇒⇒ 视口与导出保持纯文档 ✓；引擎只交出**结构化诊断** ✓ ⇒⇒ 状态台与消息区消费 ✓ ⇒⇒④。
  for (const image of root.querySelectorAll('img:not([src])'))
    diagnostics.push({
      nodeId: image.getAttribute('data-line') || 'image',
      message: '图片来源被拒绝或缺失',
      severity: 'error',
    });
  for (const el of root.querySelectorAll('.markflow-dot-error,[data-mjx-error],merror'))
    diagnostics.push({
      nodeId: el.closest('[data-line]')?.getAttribute('data-line') || 'unknown',
      message: el.textContent || '渲染失败',
      severity: 'error',
    });
  return {html: renderAuthorMathmlCarrier(diagnostics) + root.innerHTML, diagnostics};
}
export function assertArtifact(artifact: DocumentArtifact): void {
  if (artifact.diagnostics.some((d) => d.severity === 'error'))
    throw new Error(artifact.diagnostics.map((d) => d.nodeId + ': ' + d.message).join('\n'));
}

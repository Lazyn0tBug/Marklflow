import {throwIfAborted} from './renderCancellation';
import {enginePorts} from '../export/enginePorts';
import {mathExpressionsFromTree, parseMarkdownSyntax} from '../parse/markdown';
import {parseMarkdownDocument} from './markdownHtml';
import {prepareMath} from './mathRender';
import type {DomScheduling} from './domScheduling';
import {renderDotDiagram} from './diagramRender';
import {renderMermaidDiagram, mermaidError} from './mermaidRender';
import {normalizeMermaidTheme, type MermaidThemeId} from '../model/mermaidThemes';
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
function renderDiagnosticNotice(diagnostics: readonly RenderDiagnostic[]): string {
  if (!diagnostics.length) return '';
  return (
    '<aside class="mf-diagnostic" role="note">' +
    '<strong>内容兼容性提示</strong><ul>' +
    diagnostics
      .map(
        (d) =>
          '<li' +
          (d.contentKind === 'author-mathml'
            ? ' data-mf-author-mathml="true" data-line="' + escapeHtml(d.nodeId.slice(5)) + '"'
            : '') +
          '>' +
          escapeHtml(d.nodeId + '：' + d.message) +
          '</li>',
      )
      .join('') +
    '</ul></aside>'
  );
}
export async function renderDocument(
  markdown: string,
  mode: 'mathml' | 'svg',
  signal?: AbortSignal,
  scheduling: Omit<DomScheduling, 'signal'> & {
    retainMathML?: boolean;
    mermaidTheme?: MermaidThemeId;
  } = {},
): Promise<DocumentArtifact> {
  throwIfAborted(signal);
  const options = {...scheduling, ...(signal ? {signal} : {})};
  const mermaidTheme = normalizeMermaidTheme(scheduling.mermaidTheme);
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
  });
  const stage = enginePorts().dom.parseHtml(parsed.html);
  const diagnostics: RenderDiagnostic[] = [...parsed.diagnostics];
  for (const el of stage.querySelectorAll('[data-mermaid-code],[data-dot-code]')) {
    throwIfAborted(signal);
    const mermaidCode = el.getAttribute('data-mermaid-code');
    const dotCode = el.getAttribute('data-dot-code');
    const isMermaid = mermaidCode !== null;
    const source = decodeURIComponent((isMermaid ? mermaidCode : dotCode) ?? '');
    try {
      el.innerHTML = await (isMermaid
        ? renderMermaidDiagram(source, mermaidTheme, options)
        : renderDotDiagram(source, options));
      if (isMermaid && mermaidTheme === 'dark') {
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
          escapeHtml('DOT 无法渲染：' + String(error) + '\n' + source) +
          '</pre>';
    }
    el.removeAttribute('data-mermaid-code');
    el.removeAttribute('data-dot-code');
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
  for (const image of root.querySelectorAll('img:not([src])')) {
    // **原位占位** ✓：无 src 且 alt 为空的 img 会塌缩成不可见 ✓ ⇒⇒ 那是"数据不丢失"的反面 ✓
    // ⇒⇒ 给 alt 与类名 ✓ ⇒⇒ 读到的是"这里缺了一张图与原因" ✓（与公式的行内错误同一待遇 ✓）
    // ⇒⇒ 预览与导出同一份 html ✓ ⇒⇒ **看到什么就导出什么** ✓ ⇒⇒④
    const line = image.getAttribute('data-line') || 'image';
    image.setAttribute('alt', '图片来源被拒绝或缺失');
    image.setAttribute('class', 'mf-image-missing');
    diagnostics.push({nodeId: line, message: '图片来源被拒绝或缺失', severity: 'error'});
  }
  for (const el of root.querySelectorAll('.markflow-dot-error,[data-mjx-error],merror'))
    diagnostics.push({
      nodeId: el.closest('[data-line]')?.getAttribute('data-line') || 'unknown',
      message: el.textContent || '渲染失败',
      severity: 'error',
    });
  return {html: renderDiagnosticNotice(diagnostics) + root.innerHTML, diagnostics};
}
export function assertArtifact(artifact: DocumentArtifact): void {
  if (artifact.diagnostics.some((d) => d.severity === 'error'))
    throw new Error(artifact.diagnostics.map((d) => d.nodeId + ': ' + d.message).join('\n'));
}

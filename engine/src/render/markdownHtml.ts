import {enginePorts} from '../export/enginePorts';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import {SKIP, visit} from 'unist-util-visit';
import type {Root} from 'mdast';
import type {Element} from 'hast';
import {unpreparedMath, type PreparedMath} from './mathRender';
import {highlightCode} from './codeHighlight';
import type {DiagramEngineAdapter} from './diagramRender';
import {
  escapeHtml,
  sanitizeDocumentHtml,
  inspectAuthorHtml,
  rewriteFragments,
  type ContentDiagnostic,
} from './htmlPolicy';
export interface ParseOptions {
  mathSemantics?: boolean;
  mathMode?: 'mathml' | 'svg';
  isDark?: boolean;
  startLineIndex?: number;
  preparedMath?: PreparedMath;
  /**
   * **复用的单次语法解析树** ✓（§8B V2 / §8H P1 ✓）：由 `parseMarkdownSyntax(markdown)` 产出（已含 BOM 偏移归一 ✓）。
   * 传入时本函数直接在其上执行转换并生成 HTML，不再对全文二次解析；调用方不再继续使用该可变树引用 ✓。
   */
  parsedTree?: Root;
  /** **可扩展图形引擎适配器** ✓：用于识别 PlantUML 等外部注入图形围栏，默认仅内置 Mermaid 与 DOT ✓。 */
  diagramAdapters?: readonly DiagramEngineAdapter[];
}
import {
  createMarkdownReader,
  createHeadingId,
  parseMarkdownSyntax,
  textOf,
} from '../parse/markdown';
import {readFrontMatterFrom} from '../parse/frontMatter';
export function parseMarkdownDocument(
  markdown: string,
  options: ParseOptions = {},
): {html: string; diagnostics: ContentDiagnostic[]} {
  const diagnostics: ContentDiagnostic[] = [];
  const offset = options.startLineIndex || 0,
    nonce = enginePorts().createRenderNonce();
  // `parseMarkdownSyntax` 已将 BOM 偏移归一到原始编辑器文本坐标，无需再次加 1。
  const originalOffset = (value: number | undefined) => value;
  const math = options.preparedMath ?? ((value: string) => unpreparedMath(value));
  const extraDiagramFences = new Map<string, DiagramEngineAdapter>();
  for (const adapter of options.diagramAdapters ?? []) {
    for (const fence of adapter.fences) {
      extraDiagramFences.set(fence.trim().toLowerCase(), adapter);
    }
  }
  const syntaxTree = options.parsedTree ?? parseMarkdownSyntax(markdown);
  const processor = createMarkdownReader()
    .use(() => (tree: Root) => {
      // **YAML 头读不懂的行** ⇒⇒ 一条提示 ⇒⇒ 是 warning ⇒⇒ 不挡预览、不挡导出 ⇒④
      for (const note of readFrontMatterFrom(tree).notes)
        diagnostics.push({
          nodeId: 'line-' + (note.line + offset),
          message: note.message,
          severity: 'warning',
        });
      visit(tree, 'html', (node) => {
        diagnostics.push(
          ...inspectAuthorHtml(node.value, (node.position?.start.line || 1) + offset),
        );
      });
      visit(tree, 'listItem', (node) => {
        if (typeof node.checked === 'boolean') {
          const state = node.checked ? '☑ 已完成：' : '☐ 未完成：';
          const first = node.children[0];
          if (first?.type === 'paragraph') first.children.unshift({type: 'text', value: state});
          node.checked = null;
        }
      });
      visit(tree, 'paragraph', (node, index, parent) => {
        const first = node.children[0];
        if (
          node.children.length === 1 &&
          first?.type === 'text' &&
          first.value.trim() === '---pagebreak---' &&
          parent &&
          index !== undefined
        ) {
          parent.children[index] = {
            type: 'html',
            value: '<div class="mf-page-break" role="separator" aria-label="分页"></div>',
            position: node.position,
          };
        }
      });
    })
    .use(remarkRehype, {
      allowDangerousHtml: true,
      handlers: {
        heading(state, node) {
          const line = node.position!.start.line + offset,
            id = createHeadingId(line - 1, textOf(node));
          const result: Element = {
            type: 'element',
            tagName: 'h' + node.depth,
            properties: {id, dataHeadingId: id, dataLine: line, dataMfOrigin: nonce},
            children: state.all(node),
          };
          state.patch(node, result);
          return result;
        },
        code(_state, node) {
          const lang = (node.lang || 'plaintext').toLowerCase(),
            line = node.position!.start.line + offset;
          const position =
            'data-mf-origin="' +
            nonce +
            '" data-line="' +
            line +
            '" data-source-end="' +
            (node.position!.end.line + offset) +
            '"';
          const customDiagram = extraDiagramFences.get(lang);
          const html =
            lang === 'mermaid'
              ? '<figure class="mf-diagram" ' +
                position +
                ' data-mf-diagram="mermaid" data-mermaid-code="' +
                encodeURIComponent(node.value) +
                '"><figcaption>Mermaid 渲染中</figcaption></figure>'
              : /^(dot|graphviz)$/.test(lang)
                ? '<figure class="mf-diagram" ' +
                  position +
                  ' data-mf-diagram="dot" data-dot-code="' +
                  encodeURIComponent(node.value) +
                  '"><figcaption>DOT 渲染中</figcaption></figure>'
                : customDiagram
                  ? '<figure class="mf-diagram" ' +
                    position +
                    ' data-mf-diagram="' +
                    escapeHtml(customDiagram.id) +
                    '" data-diagram-code="' +
                    encodeURIComponent(node.value) +
                    '"><figcaption>' +
                    escapeHtml(customDiagram.label) +
                    ' 渲染中</figcaption></figure>'
                  : '<pre class="mf-code" ' +
                    position +
                    '><code class="language-' +
                    escapeHtml(lang) +
                    '">' +
                    highlightCode(node.value, lang) +
                    '\n</code></pre>';
          return {type: 'raw' as const, value: html, position: node.position!};
        },
        math(_state, node) {
          return {
            type: 'raw' as const,
            value:
              '<div class="mf-math" data-mf-origin="' +
              nonce +
              '" data-line="' +
              (node.position!.start.line + offset) +
              '" data-source-end="' +
              (node.position!.end.line + offset) +
              '"' +
              (options.mathSemantics
                ? ' data-mf-math-id="math-' +
                  originalOffset(node.position?.start.offset) +
                  '" data-mf-tex="' +
                  escapeHtml(node.value) +
                  '"'
                : '') +
              '>' +
              math(node.value, true, originalOffset(node.position?.start.offset)) +
              '</div>',
            position: node.position!,
          };
        },
        inlineMath(_state, node) {
          const content = math(node.value, false, originalOffset(node.position?.start.offset));
          return {
            type: 'raw' as const,
            value: options.mathSemantics
              ? '<span data-mf-origin="' +
                nonce +
                '" data-mf-math-id="math-' +
                originalOffset(node.position?.start.offset) +
                '" data-mf-tex="' +
                escapeHtml(node.value) +
                '" data-line="' +
                (node.position!.start.line + offset) +
                '" data-source-end="' +
                (node.position!.end.line + offset) +
                '">' +
                content +
                '</span>'
              : content,
            position: node.position!,
          };
        },
      },
    })
    .use(rehypeRaw)
    .use(() => (tree) => {
      const authorIds = new Map<string, string>();
      visit(tree, 'element', (node: Element) => {
        if (node.properties.id && node.properties.dataMfOrigin !== nonce)
          authorIds.set(
            String(node.properties.id),
            'mf_author_' + encodeURIComponent(String(node.properties.id)),
          );
      });
      const generatedNodes = new WeakSet<Element>();
      visit(tree as import('hast').Root, 'element', (node: Element, _index, parent) => {
        const trusted = node.properties.dataMfOrigin === nonce;
        const generated = trusted || (parent?.type === 'element' && generatedNodes.has(parent));
        if (generated) generatedNodes.add(node);
        if (!trusted && node.properties.id)
          node.properties.id = authorIds.get(String(node.properties.id))!;
        for (const [key, value] of Object.entries(node.properties)) {
          if (typeof value !== 'string' || key === 'id') continue;
          node.properties[key] = rewriteFragments(value, authorIds, key);
        }
        for (const key of Object.keys(node.properties))
          if (
            key.startsWith('data') &&
            (!trusted ||
              ![
                'dataLine',
                'dataSourceEnd',
                'dataHeadingId',
                'dataMermaidCode',
                'dataDotCode',
                'dataDiagramCode',
                'dataMfMathId',
                'dataMfDiagram',
                'dataMfTex',
              ].includes(key))
          )
            delete node.properties[key];
        // Injected markup carries the source position of its host, so rehypeRaw anchors it instead of guessing.
        // Synthesized nodes (footnotes, wrappers) have no source position at all, so source mapping simply skips them.
        const start = node.position?.start;
        if (!generated && start) {
          const sourceOffset = originalOffset(start.offset),
            opening = markdown.slice(sourceOffset),
            prefix = '<' + node.tagName;
          if (
            opening.slice(0, prefix.length).toLowerCase() === prefix &&
            /[\s/>]/.test(opening[prefix.length] ?? '')
          )
            node.properties.dataMfAuthorHtml = 'true';
          node.properties.dataLine = start.line + offset;
          const end = node.position?.end;
          if (end) node.properties.dataSourceEnd = end.line + offset;
        }
        if (node.tagName === 'table') node.properties.className = ['mf-table'];
      });
      visit(
        tree as import('hast').Root,
        'element',
        (node: Element, index: number | undefined, parent) => {
          if (node.tagName === 'table' && parent && index !== undefined) {
            parent.children[index] = {
              type: 'element',
              tagName: 'div',
              properties: {className: ['mf-table-scroll']},
              children: [node],
            };
            return SKIP;
          }
        },
      );
    })
    .use(rehypeStringify);
  const hast = processor.runSync(syntaxTree);
  return {html: sanitizeDocumentHtml(String(processor.stringify(hast))), diagnostics};
}
export function parseMarkdownToHtml(markdown: string, options: ParseOptions = {}): string {
  return parseMarkdownDocument(markdown, options).html;
}
export function parseInline(text: string, mathMode: 'mathml' | 'svg' = 'mathml'): string {
  return parseMarkdownToHtml(text, {mathMode}).replace(/^<p[^>]*>([\s\S]*)<\/p>\s*$/, '$1');
}

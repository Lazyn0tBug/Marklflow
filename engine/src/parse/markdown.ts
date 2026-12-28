import {unified} from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkFrontmatter from 'remark-frontmatter';
import {visit} from 'unist-util-visit';
import type {Root, RootContent} from 'mdast';
export interface HeadingItem {
  id: string;
  level: number;
  text: string;
  line: number;
}
export interface SourceRange {
  start: {line: number; column: number; offset: number};
  end: {line: number; column: number; offset: number};
}
export interface SemanticBlock {
  nodeId: string;
  kind: RootContent['type'];
  sourceRange: SourceRange;
}
function promoteStandaloneDisplayMath(tree: Root, markdown: string): void {
  visit(tree, 'paragraph', (node, index, parent) => {
    if (!parent || index === undefined || node.children.length !== 1) return;
    const onlyChild = node.children[0];
    if (!onlyChild || onlyChild.type !== 'inlineMath') return;
    const startOffset = onlyChild.position?.start.offset;
    const endOffset = onlyChild.position?.end.offset;
    if (startOffset === undefined || endOffset === undefined || endOffset - startOffset < 4) return;
    const raw = markdown.slice(startOffset, endOffset);
    if (!raw.startsWith('$$') || !raw.endsWith('$$')) return;
    parent.children[index] = {
      type: 'math',
      meta: null,
      value: onlyChild.value,
      position: onlyChild.position ?? node.position,
    } as RootContent;
  });
}

export function parseMarkdownSyntax(markdown: string): Root {
  const tree = createMarkdownReader().parse(markdown);
  // remark strips an initial BOM; restore offsets/columns to the original editor text.
  if (markdown.startsWith('\ufeff'))
    visit(tree, (node) => {
      if (node.position)
        for (const point of [node.position.start, node.position.end]) {
          if (point.offset !== undefined) point.offset++;
          if (point.line === 1) point.column++;
        }
    });
  promoteStandaloneDisplayMath(tree, markdown);
  return tree;
}
export function analyzeMarkdown(markdown: string) {
  const tree = parseMarkdownSyntax(markdown);
  const blocks: SemanticBlock[] = tree.children.map((node) => {
    const p = node.position;
    if (!p || p.start.offset === undefined || p.end.offset === undefined)
      throw new Error('Markdown节点缺少源码范围');
    return {
      nodeId: `node-${node.type}-${p.start.offset}-${p.end.offset}`,
      kind: node.type,
      sourceRange: {
        start: {line: p.start.line, column: p.start.column, offset: p.start.offset},
        end: {line: p.end.line, column: p.end.column, offset: p.end.offset},
      },
    };
  });
  return {schemaVersion: 1 as const, tree, blocks};
}
export function createHeadingId(lineIndex: number, text: string): string {
  const clean = text.replace(/[*_\x60~[\]]/g, '').replace(/\$(.*?)\$/g, '$1');
  return (
    'heading_' +
    lineIndex +
    '_' +
    encodeURIComponent(clean.slice(0, 24).toLowerCase().replace(/\s+/g, '-'))
  );
}
export function textOf(node: RootContent): string {
  if ('value' in node) return String(node.value);
  return 'children' in node ? node.children.map((c) => textOf(c as RootContent)).join('') : '';
}
/**
 * **YAML 头由解析器认** ⇒⇒ 开头两条 `---` 之间成一个 `yaml` 节点 ⇒⇒ 不再被读成分隔线加二级标题 ⇒④
 * ⇒⇒ 它仍是一个源码块（有范围）⇒⇒ 源码映射照样连续 ⇒⇒ 转 HTML 时被跳过（mdast-util-to-hast 的 yaml: ignore）⇒④
 * ⇒⇒ 只认 YAML ⇒⇒ 不认 TOML（`+++`）⇒④
 */
export const createMarkdownReader = () =>
  unified().use(remarkParse).use(remarkFrontmatter, ['yaml']).use(remarkGfm).use(remarkMath);
/**
 * **文档有多少行** ✓ ⇒⇒ 换算行与像素时用它 ✓ ⇒⇒⇒④
 *
 * **为什么与大纲同源** ⇒⇒ 它是文档的形状 ⇒⇒ 形状只有一处算 ⇒⇒⇒④
 *
 * **空文档没有行** ✓ ⇒⇒ 没有内容就没有行 ⇒⇒⇒④
 */
export function countLines(markdown: string): number {
  return markdown.length === 0 ? 0 : markdown.split('\n').length;
}
export function extractOutline(markdown: string): HeadingItem[] {
  const tree = parseMarkdownSyntax(markdown),
    out: HeadingItem[] = [];
  visit(tree, 'heading', (n) => {
    const text = textOf(n),
      line = n.position!.start.line;
    out.push({id: createHeadingId(line - 1, text), level: n.depth, text, line});
  });
  return out;
}
export function generateMarkdownTable(cols: number = 3, rows: number = 3): string {
  const safeCols = Math.max(1, Math.min(cols, 12));
  const safeRows = Math.max(1, Math.min(rows, 20));

  const headerCols = Array.from({length: safeCols}, (_, i) => `表头 ${i + 1}`);
  const alignCols = Array.from({length: safeCols}, () => ':---');
  const headerLine = `| ${headerCols.join(' | ')} |`;
  const alignLine = `| ${alignCols.join(' | ')} |`;
  const dataLines = Array.from({length: Math.max(1, safeRows - 1)}, (_, r) => {
    const rowCols = Array.from({length: safeCols}, (_, c) => `数据 ${r + 1}-${c + 1}`);
    return `| ${rowCols.join(' | ')} |`;
  });

  return `\n${headerLine}\n${alignLine}\n${dataLines.join('\n')}\n`;
}

/** **从已解析语法树提取公式节点** ✓（§8B V2 / §8H P1 ✓）：与渲染管线共享单次 `parseMarkdownSyntax` 产物，避免全文二次解析 ✓。 */
export function mathExpressionsFromTree(
  tree: Root,
  withPositions = false,
): {value: string; display: boolean; sourceOffset?: number}[] {
  const out: {value: string; display: boolean; sourceOffset?: number}[] = [];
  visit(tree, (node) => {
    if (node.type === 'math' || node.type === 'inlineMath')
      out.push({
        value: node.value,
        display: node.type === 'math',
        ...(withPositions ? {sourceOffset: node.position!.start.offset!} : {}),
      });
  });
  return out;
}

export function mathExpressions(
  markdown: string,
  withPositions = false,
): {value: string; display: boolean; sourceOffset?: number}[] {
  return mathExpressionsFromTree(parseMarkdownSyntax(markdown), withPositions);
}

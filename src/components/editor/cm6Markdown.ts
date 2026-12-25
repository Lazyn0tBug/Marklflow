import {markdown, markdownLanguage} from '@codemirror/lang-markdown';
import {LanguageDescription} from '@codemirror/language';
import {RangeSetBuilder, type Extension, type Text} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import {
  MARKFLOW_CM_DIRECTIVE_CLASS,
  MARKFLOW_CM_FRONTMATTER_CLASS,
  MARKFLOW_CM_INLINE_CODE_CLASS,
  MARKFLOW_CM_MATH_CLASS,
} from './cm6Theme';

const CODE_LANGUAGES: readonly LanguageDescription[] = [
  LanguageDescription.of({
    name: 'JavaScript',
    alias: ['js', 'jsx', 'mjs', 'cjs', 'javascript'],
    load: async () => (await import('@codemirror/lang-javascript')).javascript({jsx: true}),
  }),
  LanguageDescription.of({
    name: 'TypeScript',
    alias: ['ts', 'tsx', 'mts', 'cts', 'typescript'],
    load: async () =>
      (await import('@codemirror/lang-javascript')).javascript({typescript: true, jsx: true}),
  }),
  LanguageDescription.of({
    name: 'JSON',
    alias: ['json', 'jsonc'],
    load: async () => (await import('@codemirror/lang-json')).json(),
  }),
  LanguageDescription.of({
    name: 'HTML',
    alias: ['html', 'htm', 'xml', 'svg'],
    load: async () => (await import('@codemirror/lang-html')).html(),
  }),
  LanguageDescription.of({
    name: 'CSS',
    alias: ['css', 'scss'],
    load: async () => (await import('@codemirror/lang-css')).css(),
  }),
  LanguageDescription.of({
    name: 'Python',
    alias: ['py', 'python'],
    load: async () => (await import('@codemirror/lang-python')).python(),
  }),
  LanguageDescription.of({
    name: 'Rust',
    alias: ['rs', 'rust'],
    load: async () => (await import('@codemirror/lang-rust')).rust(),
  }),
];

const mathMark = Decoration.mark({class: MARKFLOW_CM_MATH_CLASS});
const directiveMark = Decoration.mark({class: MARKFLOW_CM_DIRECTIVE_CLASS});
const frontmatterMark = Decoration.mark({class: MARKFLOW_CM_FRONTMATTER_CLASS});
const inlineCodeMark = Decoration.mark({class: MARKFLOW_CM_INLINE_CODE_CLASS});

const PAGEBREAK_LINE_RE = /^\s*(?:---pagebreak---|<!--\s*pagebreak\s*-->)\s*$/i;
const FENCE_OPEN_RE = /^\s{0,3}(`{3,}|~{3,})/;

interface MarkSpan {
  from: number;
  to: number;
  deco: Decoration;
}

/**
 * 计算文首 YAML Frontmatter 占用的最后一行号（1-based）；无有效闭合 frontmatter 时返回 0。
 */
function findFrontmatterEndLine(doc: Text): number {
  if (doc.lines < 2) return 0;
  const first = doc.line(1).text.trim();
  if (first !== '---') return 0;
  const limit = Math.min(doc.lines, 200);
  for (let n = 2; n <= limit; n++) {
    const text = doc.line(n).text.trim();
    if (text === '---' || text === '...') return n;
  }
  return 0;
}

/**
 * 线性扫描单行中的行内代码、行内公式（`$...$`）与单行块公式（`$$...$$`），
 * 跳过反引号包裹区与转义 `\$`，零回溯风险。
 */
function scanInlineMarks(lineText: string, lineFrom: number, out: MarkSpan[]): void {
  const len = lineText.length;
  let i = 0;

  while (i < len) {
    const ch = lineText[i];

    // 转义字符直接跳过下一字符
    if (ch === '\\') {
      i += 2;
      continue;
    }

    // 反引号行内代码：优先消耗，内部 `$` 不当作公式
    if (ch === '`') {
      let tickCount = 1;
      while (i + tickCount < len && lineText[i + tickCount] === '`') tickCount++;
      const delimiter = '`'.repeat(tickCount);
      const closeIndex = lineText.indexOf(delimiter, i + tickCount);
      if (closeIndex !== -1) {
        const end = closeIndex + tickCount;
        out.push({from: lineFrom + i, to: lineFrom + end, deco: inlineCodeMark});
        i = end;
        continue;
      }
      i += tickCount;
      continue;
    }

    // 单行 $$ ... $$ 块公式
    if (ch === '$' && lineText[i + 1] === '$') {
      let close = i + 2;
      let found = -1;
      while (close < len - 1) {
        if (lineText[close] === '\\') {
          close += 2;
          continue;
        }
        if (lineText[close] === '$' && lineText[close + 1] === '$') {
          found = close;
          break;
        }
        close++;
      }
      if (found > i + 2) {
        out.push({from: lineFrom + i, to: lineFrom + found + 2, deco: mathMark});
        i = found + 2;
        continue;
      }
      i += 2;
      continue;
    }

    // 行内公式 $...$（遵循 Pandoc/LaTeX 规则：起 $ 后不为空白、终 $ 前不为空白且后不接数字）
    if (ch === '$') {
      const next = lineText[i + 1];
      if (next && !/\s/.test(next) && next !== '$') {
        let j = i + 1;
        let found = -1;
        while (j < len) {
          if (lineText[j] === '\\') {
            j += 2;
            continue;
          }
          if (lineText[j] === '$' && lineText[j + 1] !== '$') {
            const prev = lineText[j - 1];
            const after = lineText[j + 1];
            if (prev && !/\s/.test(prev) && !(after && /\d/.test(after))) {
              found = j;
              break;
            }
          }
          j++;
        }
        if (found > i + 1) {
          out.push({from: lineFrom + i, to: lineFrom + found + 1, deco: mathMark});
          i = found + 1;
          continue;
        }
      }
    }

    i++;
  }
}

/**
 * 构建 MarkFlow 自定义扩展语法装饰（YAML Frontmatter、分页指令、`$$...$$`、`$...$` 与行内代码底色）。
 */
export function buildMarkflowDecorations(view: EditorView): DecorationSet {
  const doc = view.state.doc;
  const frontmatterEnd = findFrontmatterEndLine(doc);
  const spans: MarkSpan[] = [];

  // 收集当前视口覆盖到的最大行号，以 O(visible) 追踪围栏代码与多行公式状态
  let maxVisibleLine = 0;
  const visibleLineIntervals: Array<{startLine: number; endLine: number}> = [];
  for (const range of view.visibleRanges) {
    const startLine = doc.lineAt(range.from).number;
    const endLine = doc.lineAt(range.to).number;
    visibleLineIntervals.push({startLine, endLine});
    if (endLine > maxVisibleLine) maxVisibleLine = endLine;
  }

  if (maxVisibleLine === 0) return Decoration.none;

  const isVisible = (lineNo: number): boolean =>
    visibleLineIntervals.some((it) => lineNo >= it.startLine && lineNo <= it.endLine);

  let fenceChar: '`' | '~' | null = null;
  let fenceLen = 0;
  let inBlockMath = false;

  for (let lineNo = 1; lineNo <= maxVisibleLine; lineNo++) {
    const line = doc.line(lineNo);
    const text = line.text;
    const trimmed = text.trim();
    const visible = isVisible(lineNo);

    if (frontmatterEnd > 0 && lineNo <= frontmatterEnd) {
      if (visible && line.from < line.to) {
        spans.push({from: line.from, to: line.to, deco: frontmatterMark});
      }
      continue;
    }

    // 围栏代码块状态机：围栏内不触发公式/分页指令高亮
    if (fenceChar) {
      const closeMatch = text.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (closeMatch && closeMatch[1]![0] === fenceChar && closeMatch[1]!.length >= fenceLen) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    const openMatch = text.match(FENCE_OPEN_RE);
    if (openMatch && !inBlockMath) {
      const marker = openMatch[1]!;
      fenceChar = marker[0] as '`' | '~';
      fenceLen = marker.length;
      continue;
    }

    // 多行块级公式 $$ ... $$
    if (inBlockMath) {
      if (visible && line.from < line.to) {
        spans.push({from: line.from, to: line.to, deco: mathMark});
      }
      if (trimmed === '$$' || (trimmed.endsWith('$$') && !trimmed.endsWith('\\$$'))) {
        inBlockMath = false;
      }
      continue;
    }

    if (trimmed === '$$') {
      inBlockMath = true;
      if (visible && line.from < line.to) {
        spans.push({from: line.from, to: line.to, deco: mathMark});
      }
      continue;
    }

    if (!visible) continue;

    // MarkFlow 分页指令（---pagebreak--- / <!-- pagebreak -->）
    if (PAGEBREAK_LINE_RE.test(text)) {
      if (line.from < line.to) {
        spans.push({from: line.from, to: line.to, deco: directiveMark});
      }
      continue;
    }

    // 行内代码与公式扫描
    if (text.includes('$') || text.includes('`')) {
      scanInlineMarks(text, line.from, spans);
    }
  }

  spans.sort((a, b) => a.from - b.from || a.to - b.to);
  const builder = new RangeSetBuilder<Decoration>();
  let lastTo = -1;
  for (const span of spans) {
    if (span.from < span.to && span.from >= lastTo) {
      builder.add(span.from, span.to, span.deco);
      lastTo = span.to;
    }
  }
  return builder.finish();
}

export const markflowExtensionsHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildMarkflowDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildMarkflowDecorations(update.view);
      }
    }
  },
  {
    decorations: (plugin) => plugin.decorations,
  },
);

export const markflowMarkdownExtension: Extension = [
  markdown({
    base: markdownLanguage,
    codeLanguages: [...CODE_LANGUAGES],
  }),
  markflowExtensionsHighlighter,
];

import {HighlightStyle, syntaxHighlighting} from '@codemirror/language';
import type {Extension} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {tags} from '@lezer/highlight';

/**
 * MarkFlow CodeMirror 6 视觉主题与语法高亮样式。
 *
 * 铁律：零硬编码色值。全部颜色与排版参数仅消费 `--mf-editor-*`、`--mf-syntax-*`、
 * `--mf-editor-font`、`--mf-editor-line-height` 与 `--mf-code-size` CSS 变量，
 * 切换编辑区主题或字号时无需重建编辑器实例即可实时生效。
 */

export const MARKFLOW_CM_MATH_CLASS = 'mf-cm-math';
export const MARKFLOW_CM_DIRECTIVE_CLASS = 'mf-cm-directive';
export const MARKFLOW_CM_FRONTMATTER_CLASS = 'mf-cm-frontmatter';
export const MARKFLOW_CM_INLINE_CODE_CLASS = 'mf-cm-inline-code';

const markflowEditorTheme: Extension = EditorView.theme({
  '&': {
    height: '100%',
    width: '100%',
    backgroundColor: 'var(--mf-editor-bg)',
    color: 'var(--mf-editor-ink)',
    fontFamily: 'var(--mf-editor-font, var(--font-mono))',
    fontSize: 'var(--mf-code-size)',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    overflow: 'auto',
    overflowY: 'scroll',
    fontFamily: 'inherit',
    lineHeight: 'var(--mf-editor-line-height, 1.65)',
    letterSpacing: 'normal',
    wordSpacing: 'normal',
    textIndent: '0',
    textTransform: 'none',
    textAlign: 'start',
  },
  '.cm-content': {
    padding: '1ch',
    minHeight: '100%',
    caretColor: 'var(--mf-editor-caret, var(--mf-editor-ink))',
  },
  '.cm-line': {
    padding: '0',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--mf-editor-caret, var(--mf-editor-ink))',
    borderLeftWidth: '2px',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--mf-editor-active-line)',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--mf-editor-gutter)',
    color: 'var(--mf-editor-muted)',
    borderRight: '1px solid var(--mf-editor-border, var(--mf-edge))',
    fontFamily: 'var(--mf-editor-font, var(--font-mono))',
    fontSize: '0.75rem',
    minWidth: '0',
    userSelect: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 0.25rem',
    minWidth: '0',
    textAlign: 'right',
    whiteSpace: 'nowrap',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--mf-editor-gutter)',
    color: 'var(--mf-editor-gutter-active)',
  },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, ::selection':
    {
      backgroundColor: 'var(--mf-editor-selection)',
    },
  '.cm-placeholder': {
    color: 'var(--mf-editor-muted)',
  },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
    backgroundColor: 'var(--mf-editor-selection)',
    outline: 'none',
  },
  // **查找的全部匹配** ✓（CI-34 后新增的查找条 ✓）：与选区同族但更淡 ✓
  // ⇒⇒ 当前匹配由**选区**呈现 ✓ 两层视觉分开 ✓（`color-mix` 取自同一变量 ✓ 零硬编码 ✓）。
  '.cm-findMatch': {
    backgroundColor: 'color-mix(in srgb, var(--mf-editor-selection) 55%, transparent)',
  },
  [`.${MARKFLOW_CM_MATH_CLASS}`]: {
    color: 'var(--mf-syntax-math)',
  },
  [`.${MARKFLOW_CM_DIRECTIVE_CLASS}`]: {
    color: 'var(--mf-syntax-directive)',
    fontWeight: '600',
  },
  [`.${MARKFLOW_CM_FRONTMATTER_CLASS}`]: {
    color: 'var(--mf-syntax-directive)',
  },
  [`.${MARKFLOW_CM_INLINE_CODE_CLASS}`]: {
    backgroundColor: 'var(--mf-syntax-code-bg)',
    color: 'var(--mf-syntax-code-ink)',
    borderRadius: '3px',
  },
});

const markflowHighlightStyle: HighlightStyle = HighlightStyle.define([
  // Markdown 结构：保持等高行距（不放大标题字号），仅以色阶与字重区分层次
  {
    tag: [
      tags.heading,
      tags.heading1,
      tags.heading2,
      tags.heading3,
      tags.heading4,
      tags.heading5,
      tags.heading6,
    ],
    color: 'var(--mf-syntax-heading)',
    fontWeight: '700',
  },
  {
    tag: tags.strong,
    color: 'var(--mf-syntax-strong)',
    fontWeight: '700',
  },
  {
    tag: tags.emphasis,
    color: 'var(--mf-syntax-emphasis)',
    fontStyle: 'italic',
  },
  {
    tag: tags.strikethrough,
    color: 'var(--mf-editor-muted)',
    textDecoration: 'line-through',
  },
  {
    tag: tags.quote,
    color: 'var(--mf-syntax-quote)',
  },
  {
    tag: tags.link,
    color: 'var(--mf-syntax-link)',
    textDecoration: 'underline',
  },
  {
    tag: tags.url,
    color: 'var(--mf-syntax-url)',
    textDecoration: 'underline',
  },
  {
    tag: tags.list,
    color: 'var(--mf-syntax-list-marker)',
  },
  {
    tag: tags.monospace,
    color: 'var(--mf-syntax-code-ink)',
  },
  {
    tag: [tags.processingInstruction, tags.meta, tags.contentSeparator],
    color: 'var(--mf-syntax-punctuation)',
  },
  // 围栏代码块语言词法
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    color: 'var(--mf-syntax-comment)',
    fontStyle: 'italic',
  },
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.definitionKeyword,
      tags.moduleKeyword,
      tags.modifier,
      tags.operatorKeyword,
    ],
    color: 'var(--mf-syntax-keyword)',
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.character, tags.regexp],
    color: 'var(--mf-syntax-string)',
  },
  {
    tag: [tags.number, tags.integer, tags.float, tags.bool, tags.null, tags.atom],
    color: 'var(--mf-syntax-number)',
  },
  {
    tag: [tags.typeName, tags.className, tags.namespace, tags.macroName, tags.labelName],
    color: 'var(--mf-syntax-type)',
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.propertyName),
      tags.definition(tags.variableName),
      tags.tagName,
    ],
    color: 'var(--mf-syntax-function)',
  },
  {
    tag: [tags.attributeName, tags.propertyName],
    color: 'var(--mf-syntax-emphasis)',
  },
  {
    tag: tags.operator,
    color: 'var(--mf-syntax-operator)',
  },
  {
    tag: [
      tags.punctuation,
      tags.bracket,
      tags.brace,
      tags.squareBracket,
      tags.angleBracket,
      tags.separator,
    ],
    color: 'var(--mf-syntax-punctuation)',
  },
]);

export const markflowThemeExtension: Extension = [
  markflowEditorTheme,
  syntaxHighlighting(markflowHighlightStyle),
];

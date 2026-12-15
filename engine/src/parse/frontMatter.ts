import type {Root} from 'mdast';
import {EXIT, visit} from 'unist-util-visit';
import {DOCUMENT_TITLE_MAX} from '../model/documentSchema';
import {parseMarkdownSyntax, textOf} from './markdown';
/**
 * **YAML 头（front matter）** ⇒⇒ 文档开头两条 `---` 包住的那一段 ⇒⇒ 是文档的资料 ⇒⇒ 不是正文 ⇒④
 * ⇒⇒ 认出它的是解析器（`remark-frontmatter`）⇒⇒ 预览与导出都不显示 ⇒⇒ 原文一字不动 ⇒④
 * ⇒⇒ 这里只读**四个键** ⇒⇒ title / author / date / lang ⇒⇒ 别的键留在原文里 ⇒⇒ 不用 ⇒④
 * ⇒⇒ 只读**单行的普通值** ⇒⇒ 不是完整的 YAML 解析器 ⇒⇒ 读不了的给一条提示 ⇒⇒ 不挡导出 ⇒④
 */
export interface FrontMatterFields {
  title?: string;
  author?: string;
  date?: string;
  lang?: string;
}
export interface FrontMatterNote {
  /** 原文里的行号（从 1 起）⇒⇒ 与预览的 data-line 同一套 ⇒④ */
  line: number;
  message: string;
}
export interface FrontMatterReading {
  present: boolean;
  fields: FrontMatterFields;
  notes: FrontMatterNote[];
}
const KNOWN = ['title', 'author', 'date', 'lang'] as const;
type KnownKey = (typeof KNOWN)[number];
const KEY_LINE = /^([A-Za-z_][\w-]*)[ \t]*:(?:[ \t]+(.*))?$/;
/** 语言标签只收 BCP 47 的常见形状 ⇒⇒ `zh-CN`、`en`、`ja-JP` ⇒④ */
const LANG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
function unquote(raw: string): string | undefined {
  const value = raw.trim();
  if (value.length >= 2 && value[0] === value[value.length - 1] && /^["']$/.test(value[0]!))
    return value.slice(1, -1);
  // **不带引号的值** ⇒⇒ ` #` 之后是注释 ⇒⇒ 引号、块标记、流式集合都不是单行普通值 ⇒④
  const plain = value.replace(/[ \t]+#.*$/, '').trim();
  if (!plain || /^["'|>[{&*!]/.test(plain)) return undefined;
  return plain;
}
function limitOf(key: KnownKey): number {
  return key === 'lang' ? 35 : key === 'date' ? 64 : DOCUMENT_TITLE_MAX;
}
/** 从已经解析好的树里读 ⇒⇒ 调用方手里有树就不必再解析一遍 ⇒④ */
export function readFrontMatterFrom(tree: Root): FrontMatterReading {
  const first = tree.children[0];
  if (first?.type !== 'yaml') return {present: false, fields: {}, notes: []};
  const fields: FrontMatterFields = {},
    notes: FrontMatterNote[] = [],
    // **值从开头那条 `---` 的下一行算起** ⇒⇒ 行号对回原文 ⇒④
    firstLine = (first.position?.start.line ?? 1) + 1;
  first.value.split(/\r\n|\r|\n/).forEach((text, index) => {
    const line = firstLine + index;
    if (!text.trim() || /^\s*#/.test(text) || /^[ \t]/.test(text) || /^-([ \t]|$)/.test(text))
      return;
    const match = KEY_LINE.exec(text);
    if (!match) {
      notes.push({line, message: 'YAML 头第 ' + line + ' 行读不懂，已忽略'});
      return;
    }
    const key = match[1]!.toLowerCase();
    if (!(KNOWN as readonly string[]).includes(key)) return;
    const known = key as KnownKey,
      value = match[2] === undefined ? undefined : unquote(match[2]);
    if (value === undefined) {
      notes.push({line, message: 'YAML 头的 ' + known + ' 不是单行文字，已忽略'});
      return;
    }
    if (value.length > limitOf(known) || (known === 'lang' && !LANG.test(value))) {
      notes.push({line, message: 'YAML 头的 ' + known + ' 取值不合用，已忽略'});
      return;
    }
    if (fields[known] !== undefined) {
      notes.push({line, message: 'YAML 头的 ' + known + ' 写了不止一次，用第一次的'});
      return;
    }
    fields[known] = value;
  });
  return {present: true, fields, notes};
}
export function readFrontMatter(markdown: string): FrontMatterReading {
  return readFrontMatterFrom(parseMarkdownSyntax(markdown));
}
/**
 * **文档用什么标题** ⇒⇒ 一处定 ⇒⇒ 导出对话框的预设名、PDF 的 `<title>`、Word 的文档属性都从这里来 ⇒④
 * ⇒⇒ 顺序：YAML 头的 title ＞ 文档容器的标题 ＞ 第一个一级标题 ＞ 空（调用方给兜底名）⇒④
 * ⇒⇒ 导出对话框里手改的名字在这之上 ⇒⇒ 那由对话框自己管 ⇒④
 */
export function documentTitle(markdown: string, containerTitle: string): string {
  const tree = parseMarkdownSyntax(markdown),
    fromYaml = readFrontMatterFrom(tree).fields.title?.trim();
  if (fromYaml) return fromYaml;
  if (containerTitle.trim()) return containerTitle.trim();
  let heading = '';
  visit(tree, 'heading', (node) => {
    if (node.depth !== 1) return;
    heading = textOf(node).trim();
    return EXIT;
  });
  return heading;
}

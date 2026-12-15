import {expect, it} from 'vitest';
import {analyzeMarkdown, extractOutline} from '@marklflow/engine/src/parse/markdown';
import {documentTitle, readFrontMatter} from '@marklflow/engine/src/parse/frontMatter';
import {
  summarizeMarkdown,
  validateMarkdownSummary,
} from '@marklflow/engine/src/parse/markdownSummary';
import {parseMarkdownDocument} from '@marklflow/engine/src/render/markdownHtml';

const HEAD = '---\ntitle: "季度报告"\nauthor: 石井\ndate: 2026-12-13\nlang: ja-JP\n---\n';

it('reads the YAML header as one source block, not a rule plus a heading', () => {
  const source = HEAD + '\n# 正文标题\n\n内容\n',
    analysis = analyzeMarkdown(source);
  expect(analysis.blocks[0]!.kind).toBe('yaml');
  expect(analysis.blocks[0]!.sourceRange.start.offset).toBe(0);
  expect(analysis.blocks.map((block) => block.kind)).not.toContain('thematicBreak');
  // **大纲里不再多出一个「title: …」的二级标题** ⇒⇒⇒④
  expect(extractOutline(source).map((heading) => heading.text)).toEqual(['正文标题']);
  // **源码映射仍然连续** ⇒⇒ YAML 头自己是一块 ⇒⇒⇒④
  const summary = summarizeMarkdown(source);
  expect(validateMarkdownSummary(summary, source)).toEqual(summary);
});

it('keeps the header out of the rendered page', () => {
  const {html, diagnostics} = parseMarkdownDocument(HEAD + '\n正文\n');
  expect(html).not.toContain('季度报告');
  expect(html).not.toContain('<hr');
  expect(html).toContain('正文');
  expect(diagnostics).toEqual([]);
});

it('reads only the four keys, as single-line values', () => {
  const reading = readFrontMatter(
    "---\n# 注释\ntitle: '带引号的标题'\nauthor: 石井 # 行尾注释\ntags:\n- a\n- b\nextra: 不用\n---\n正文\n",
  );
  expect(reading.present).toBe(true);
  expect(reading.fields).toEqual({title: '带引号的标题', author: '石井'});
  expect(reading.notes).toEqual([]);
});

it('notes what it cannot read without blocking anything', () => {
  const source =
    '---\ntitle: |\n  多行\nlang: 中文\nauthor: 甲\nauthor: 乙\n这一行不是键值\n---\n正文\n';
  const reading = readFrontMatter(source);
  expect(reading.fields).toEqual({author: '甲'});
  expect(reading.notes.map((note) => note.line)).toEqual([2, 4, 6, 7]);
  const {diagnostics} = parseMarkdownDocument(source);
  expect(diagnostics.map((d) => d.severity)).toEqual(['warning', 'warning', 'warning', 'warning']);
  expect(diagnostics[0]!.nodeId).toBe('line-2');
});

it('only counts a header at the very start of the document', () => {
  expect(readFrontMatter('正文\n\n---\ntitle: x\n---\n').present).toBe(false);
  expect(readFrontMatter('﻿' + HEAD + '正文\n').fields.title).toBe('季度报告');
});

it('picks the title: YAML, then the container, then the first level-one heading', () => {
  expect(documentTitle(HEAD + '# 正文标题\n', '文件名')).toBe('季度报告');
  expect(documentTitle('# 正文标题\n', '文件名')).toBe('文件名');
  expect(documentTitle('## 二级\n\n# 正文标题\n', '  ')).toBe('正文标题');
  expect(documentTitle('没有标题\n', '')).toBe('');
});

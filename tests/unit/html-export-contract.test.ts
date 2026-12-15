import {it, expect} from 'vitest';
import {generateExportHtml} from '@marklflow/engine/src/export/htmlExporter';
import {encodeEditableSource} from '@marklflow/engine/src/export/sourceAttachment';
import {prepareExportContent} from '@marklflow/engine/src/export/exportContent';
import {createNewDocument, extractPayloadFromHtml} from '@marklflow/engine/src/storage/storage';
import corpus from '../fixtures/export-source/html-corpus.json' with {type: 'json'};

/**
 * **HTML 生成层的层用例** ✓ ⇒⇒
 *
 * **这一层是什么** ⇒⇒ 冻结产物 ⇒⇒ 一份自包含的 HTML 文档 ✓ ⇒⇒⇒④
 *
 * **样本是共用的那一份** ⇒⇒ 与流程用例**同一份** ⇒⇒⇒④
 * ⇒⇒⇒④（D6 ✓ ⇒⇒ `INV-TEST-3` ✓）⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §6（U6b ✓）⇒⇒⇒④
 */

async function artifactOf() {
  const doc = createNewDocument('HTML 样本');
  doc.markdown = corpus.markdown;
  return {doc, artifact: await prepareExportContent(doc, {mathMode: 'svg'})};
}

it('INV-ART-HTML-1/INV-ART-HTML-4 is a complete HTML document with the text inside', async () => {
  const {artifact} = await artifactOf();
  const html = await generateExportHtml(artifact);
  // **契约 `INV-ART-HTML-1`** ⇒⇒ 是完整的 HTML 文档 ⇒⇒ doctype ✓ lang ✓ charset ✓ title ✓ ⇒⇒⇒④
  expect(html.startsWith('<!doctype html>')).toBe(true);
  expect(html).toContain('<html lang="zh-CN">');
  expect(html).toContain('<meta charset="utf-8">');
  expect(html).toContain('<title>');
  // **契约 `INV-ART-HTML-4`** ⇒⇒ 正文文本在产物里 ⇒⇒⇒④
  const root = document.createElement('html');
  root.innerHTML = html;
  const article = root.querySelector('article');
  expect(article).not.toBeNull();
  for (const text of corpus.expectedText)
    expect(article?.textContent, '产物里没有「' + text + '」').toContain(text);
});

it('INV-ART-HTML-2/INV-ART-HTML-3 carries the source payload only when it is asked for', async () => {
  const {doc, artifact} = await artifactOf();
  // **契约 `INV-ART-HTML-3`** ⇒⇒ 轻量那份**不带**源载荷 ⇒⇒⇒④
  const plain = await generateExportHtml(artifact);
  expect(plain).not.toContain('markflow-source-payload');
  // **契约 `INV-ART-HTML-2`** ⇒⇒ 可编辑那份**带**源载荷 ⇒⇒ 且能解回原文 ⇒⇒⇒④
  const payload = await encodeEditableSource(doc, artifact);
  const editable = await generateExportHtml(artifact, {editablePayload: payload});
  const root = document.createElement('html');
  root.innerHTML = editable;
  const script = root.querySelector('#markflow-source-payload');
  expect(script, '没有源载荷').not.toBeNull();
  expect(script?.textContent).toBe(payload);
  // **载荷解回来就是原文** ⇒⇒ 那是"可再编辑"的根据 ⇒⇒⇒④
  // ⇒⇒⇒④ 用**应用自己的解码函数** ⇒⇒ 那才是真的往返 ⇒⇒⇒④
  expect(extractPayloadFromHtml(editable)?.markdown).toBe(corpus.markdown);
});

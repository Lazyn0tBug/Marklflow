import {test, expect} from './fixtures';
import {readFile} from 'node:fs/promises';
import corpus from '../fixtures/export-source/html-corpus.json' with {type: 'json'};
import {sourceEditor} from './editor';

/**
 * **HTML 产物的流程用例** ✓ ⇒⇒
 *
 * **只断言产物的契约** ✓ ⇒⇒ 不重复过程 ✓ ⇒⇒⇒④（`INV-TEST-1` ✓）⇒⇒⇒④
 *
 * **样本是共用的那一份** ⇒⇒ 与生成层的层用例**同一份** ⇒⇒⇒④
 * ⇒⇒⇒④（D6 ✓ ⇒⇒ `INV-TEST-3` ✓）⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §7（U6b ✓）⇒⇒⇒④
 */

// **走浏览器的下载那条路** ✓ ⇒⇒ 不装假的选择器 ✓ ⇒⇒ 交回的是真字节 ✓ ⇒⇒⇒④
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

async function exportHtml(page: import('./fixtures').Page, withPayload: boolean) {
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: 'HTML 网页'}).check();
  const payload = page.getByRole('checkbox', {name: /带源载荷/});
  if ((await payload.isChecked()) !== withPayload) await payload.setChecked(withPayload);
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  return await download;
}

test('exports an editable HTML document that carries the source back', async ({page}, info) => {
  await page.goto('/');
  await sourceEditor(page).fill(corpus.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  const download = await exportHtml(page, true);
  const path = info.outputPath('editable.markflow.html');
  await download.saveAs(path);
  const html = (await readFile(path)).toString('utf-8');
  // **契约 `INV-ART-HTML-1`** ⇒⇒ 是完整的 HTML 文档 ⇒⇒⇒④
  expect(html.startsWith('<!doctype html>')).toBe(true);
  expect(html).toContain('<html lang="zh-CN">');
  expect(html).toContain('<meta charset="utf-8">');
  expect(html).toContain('<title>');
  // **契约 `INV-ART-HTML-2`** ⇒⇒ 带源载荷 ⇒⇒⇒④
  expect(html).toContain('markflow-source-payload');
  // **契约 `INV-ART-HTML-4`** ⇒⇒ 正文文本在产物里 ⇒⇒⇒④
  for (const text of corpus.expectedText)
    expect(html, '产物里没有「' + text + '」').toContain(text);
  // **后缀是产物契约里的那个** ⇒⇒⇒④
  expect(download.suggestedFilename()).toMatch(/\.markflow\.html$/);
});

test('exports a reading HTML document without the source payload', async ({page}, info) => {
  await page.goto('/');
  await sourceEditor(page).fill(corpus.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  const download = await exportHtml(page, false);
  const path = info.outputPath('reading.html');
  await download.saveAs(path);
  const html = (await readFile(path)).toString('utf-8');
  // **契约 `INV-ART-HTML-3`** ⇒⇒ 轻量那份**不带**源载荷 ⇒⇒⇒④
  expect(html).not.toContain('markflow-source-payload');
  // **契约 `INV-ART-HTML-1` 与 `-4`** ⇒⇒ 仍是完整的文档且有正文 ⇒⇒⇒④
  expect(html.startsWith('<!doctype html>')).toBe(true);
  for (const text of corpus.expectedText)
    expect(html, '产物里没有「' + text + '」').toContain(text);
  expect(download.suggestedFilename()).toMatch(/\.html$/);
});

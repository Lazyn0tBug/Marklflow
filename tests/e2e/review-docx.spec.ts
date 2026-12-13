import {test, expect} from './fixtures';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';
import corpus from '../fixtures/export-source/docx-corpus.json' with {type: 'json'};
test('preserves mixed text, list starts, bookmarks, page breaks and A4 in DOCX', async ({
  page,
}, info) => {
  await page.goto('/');
  await expect(page.locator('textarea').first()).toBeVisible();
  // **样本是共用的那一份** ⇒⇒ 与生成层的层用例同一份 ⇒⇒ ⇒④（D6 ✓ ⇒⇒ `INV-TEST-3` ✓）⇒⇒ ⇒④
  await page.locator('textarea').first().fill(corpus.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /Word 原生文档/}).check();
  // **同意在选格式时就摆出来** ⇒⇒ 勾上之后一次点完 ⇒⇒（设计 §4.5.4）⇒⇒ ⇒④
  await page.getByRole('checkbox', {name: '接受图片静态化及语义重排'}).check();
  const event = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const file = info.outputPath('semantic.docx');
  await (await event).saveAs(file);
  const bytes = await readFile(file);
  const zip = await JSZip.loadAsync(bytes);
  // **契约 `INV-ART-DOCX-1`** ⇒⇒ 是 ZIP ⇒⇒ 且含那两个部件 ⇒⇒ ⇒④
  expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  expect(Object.keys(zip.files)).toContain('[Content_Types].xml');
  expect(Object.keys(zip.files)).toContain('word/document.xml');
  const xml = await zip.file('word/document.xml')!.async('string');
  const numbering = await zip.file('word/numbering.xml')!.async('string');
  // **契约 `INV-ART-DOCX-2`** ⇒⇒ 正文文本在里面 ⇒⇒ ⇒④
  for (const value of corpus.expectedText)
    expect(xml, '正文里没有「' + value + '」').toContain(value);
  expect(xml).toContain('w:bookmarkStart');
  expect(xml).toContain('w:anchor=');
  expect(xml).toContain('w:gridSpan w:val="2"');
  expect(xml).toContain('w:type="page"');
  expect(xml).toContain('w:w="11906"');
  expect(xml).toContain('w:h="16838"');
  expect(numbering).toContain('<w:start w:val="3"');
  expect(numbering).toContain('<w:start w:val="0"');
  expect(numbering).toContain('<w:start w:val="-2"');
  const names = [...xml.matchAll(/<w:bookmarkStart[^>]*w:name="([^"]+)"/g)].map(
    (match) => match[1],
  );
  for (const link of xml.matchAll(/<w:hyperlink[^>]*w:anchor="([^"]+)"/g))
    expect(names).toContain(link[1]);
  // **契约 `INV-ART-DOCX-3`** ⇒⇒ 公式降级成图片 ⇒⇒ 包里有 media 下的图 ⇒⇒ ⇒④
  const media = Object.keys(zip.files).filter((name) => name.startsWith('word/media/'));
  expect(media.length, '降级成图片却没有 media').toBeGreaterThan(0);
});

// Exercise the existing download path; picker capability is covered separately.
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

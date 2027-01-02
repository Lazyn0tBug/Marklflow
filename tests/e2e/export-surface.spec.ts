import {test, expect, type Page} from './fixtures';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';
import corpus from '../fixtures/export-source/docx-corpus.json' with {type: 'json'};
import {sourceEditor} from './editor';

/**
 * **一份富文档跑遍所有导出目标** ✓ ⇒⇒
 *
 * **为什么要有这一组** ⇒⇒ 别的端到端**每条各用各的简单文档** ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 真文档的形状（公式 ✓、表格 ✓、跨列 ✓、锚点 ✓、有序列表起点 ✓、
 * ⇒⇒⇒④ 分页符 ✓、内联 HTML ✓）⇒⇒ **从没被所有目标跑过** ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 那些形状里藏着"只在真文档上才坏"的地方 ⇒⇒⇒④
 *
 * **这一组是流程用例** ⇒⇒ 用户点导出 ⇒⇒ 产物满足**产物契约** ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 断的是契约（编号引在旁边 ✓）⇒⇒ 不重复过程 ✓ ⇒⇒⇒④
 *
 * **PDF 不在这一组** ⇒⇒ 它交给**系统打印窗口** ⇒⇒ 端到端驱动不了那个窗口 ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 那一条在 `tests/e2e/pdf-export.spec.ts` 与 `web-pdf-delivery.spec.ts` 里 ✓ ⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §7 ✓ ⇒⇒⇒④
 */

// **走浏览器的下载那条路** ✓ ⇒⇒ 不装假的选择器 ⇒⇒ 交回的是真字节 ✓ ⇒⇒⇒④
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

/**
 * 打开导出框、选中目标、（可改组内的开关）、导出，交回那次下载 ✓。
 *
 * **改开关要在导出之前** ✓ ⇒⇒ 否则会先导出一份不该导的 ✓ ⇒⇒⇒④
 */
async function exportTarget(
  page: Page,
  target: string | RegExp,
  options: {payload?: boolean; bundle?: boolean; imageScope?: 'whole' | 'pages'} = {},
) {
  await page.goto('/');
  await sourceEditor(page).fill(corpus.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: target}).check();
  // **图目标合并后**（2026-12-17 ✓）⇒⇒ 范围是目标下的第二级选项 ✓。
  if (options.imageScope)
    await page.locator(`input[name="export-image-scope"][value="${options.imageScope}"]`).check();
  if (options.payload === false) {
    const payload = page.getByRole('checkbox', {name: /带源载荷/});
    if (await payload.isChecked()) await payload.setChecked(false);
  }
  if (options.bundle) await page.getByRole('checkbox', {name: /连图片与资源一起打包/}).check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  return await download;
}

test('the editable HTML export carries the rich document and its source back', async ({
  page,
}, info) => {
  const download = await exportTarget(page, 'HTML 网页（推荐）');
  const file = info.outputPath('rich.markflow.html');
  await download.saveAs(file);
  const html = (await readFile(file)).toString('utf-8');
  // **契约 `INV-ART-HTML-1` / `INV-ART-HTML-2` / `INV-ART-HTML-4`** ⇒⇒ 完整文档 ✓、带源载荷 ✓、正文在里面 ✓ ⇒⇒⇒④
  expect(html.startsWith('<!doctype html>')).toBe(true);
  expect(html).toContain('markflow-source-payload');
  for (const text of corpus.expectedText)
    expect(html, '产物里没有「' + text + '」').toContain(text);
});

test('the reading HTML export keeps the rich document without the source payload', async ({
  page,
}, info) => {
  const download = await exportTarget(page, 'HTML 网页（推荐）', {payload: false});
  const file = info.outputPath('rich.html');
  await download.saveAs(file);
  const html = (await readFile(file)).toString('utf-8');
  // **契约 `INV-ART-HTML-3` / `INV-ART-HTML-4`** ⇒⇒ 不带源载荷 ✓、正文还在 ✓ ⇒⇒⇒④
  expect(html).not.toContain('markflow-source-payload');
  for (const text of corpus.expectedText)
    expect(html, '产物里没有「' + text + '」').toContain(text);
});

test('the Markdown export is the source verbatim', async ({page}, info) => {
  const download = await exportTarget(page, /^Markdown 源/);
  const file = info.outputPath('rich.md');
  await download.saveAs(file);
  // **契约 `INV-ART-MD-1`** ⇒⇒ 逐字 ⇒⇒⇒④
  expect((await readFile(file)).toString('utf-8')).toBe(corpus.markdown);
});

test('the Markdown bundle carries the source and its manifest', async ({page}, info) => {
  const download = await exportTarget(page, /^Markdown 源/, {bundle: true});
  const file = info.outputPath('rich.zip');
  await download.saveAs(file);
  const bytes = await readFile(file);
  // **契约 `INV-ART-ZIP-1`** ⇒⇒ 是 ZIP ✓ ⇒⇒⇒④
  expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const zip = await JSZip.loadAsync(bytes);
  // **契约 `INV-ART-MDB-1` / `INV-ART-MDB-2`** ⇒⇒ document.md ✓、manifest.json ✓ ⇒⇒⇒④
  expect(Object.keys(zip.files)).toContain('document.md');
  expect(Object.keys(zip.files)).toContain('manifest.json');
  const source = await zip.file('document.md')!.async('string');
  for (const text of corpus.expectedText)
    expect(source, '包里没有「' + text + '」').toContain(text);
});

test('the Word export keeps the rich document and degrades the formula into an image', async ({
  page,
}, info) => {
  await page.goto('/');
  await sourceEditor(page).fill(corpus.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /Word 原生文档/}).check();
  // **降级要人同意** ⇒⇒ 勾上才放行 ✓ ⇒⇒⇒④
  await page.getByRole('checkbox', {name: '接受图片静态化及语义重排'}).check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const file = info.outputPath('rich.docx');
  await (await download).saveAs(file);
  const zip = await JSZip.loadAsync(await readFile(file));
  // **契约 `INV-ART-DOCX-1` / `INV-ART-DOCX-2` / `INV-ART-DOCX-3`** ⇒⇒ 两个部件 ✓、正文在里面 ✓、降级成图片 ✓ ⇒⇒⇒④
  expect(Object.keys(zip.files)).toContain('[Content_Types].xml');
  const xml = await zip.file('word/document.xml')!.async('string');
  for (const text of corpus.expectedText) expect(xml, '正文里没有「' + text + '」').toContain(text);
  const media = Object.keys(zip.files).filter((name) => name.startsWith('word/media/'));
  expect(media.length, '公式降级了却没有 media').toBeGreaterThan(0);
});

test('the whole-image export keeps the rich document on one sheet', async ({page}, info) => {
  const download = await exportTarget(page, '导出图', {imageScope: 'whole'});
  const file = info.outputPath('rich.png');
  await download.saveAs(file);
  const bytes = await readFile(file);
  // **契约 `INV-ART-PNG-1`** ⇒⇒ 是 PNG ✓ ⇒⇒⇒④
  expect(bytes.subarray(0, 8)).toEqual(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );
  // **不是白图** ⇒⇒ 那份文档真的画上去了 ✓ ⇒⇒⇒④
  expect(bytes.length).toBeGreaterThan(1000);
});

test('the paged-image export packs the rich document in page order', async ({page}, info) => {
  const download = await exportTarget(page, '导出图', {imageScope: 'pages'});
  const file = info.outputPath('rich-pages.zip');
  await download.saveAs(file);
  const bytes = await readFile(file);
  // **契约 `INV-ART-ZIP-1`** ⇒⇒ 是 ZIP ✓ ⇒⇒⇒④
  expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const zip = await JSZip.loadAsync(bytes);
  const names = Object.keys(zip.files).sort();
  // **契约 `INV-ART-ZIP-2`** ⇒⇒ 条目名与页序 ✓ ⇒⇒⇒④
  expect(names.length).toBeGreaterThan(0);
  expect(names[0]).toMatch(/_001\.png$/);
  const first = await zip.file(names[0]!)!.async('nodebuffer');
  // **契约 `INV-ART-PNG-1`** ⇒⇒ 里面还是 PNG ✓ ⇒⇒⇒④
  expect(first.subarray(0, 8)).toEqual(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );
});

test('the AVIF export either yields real AVIF bytes or says plainly that it cannot', async ({
  page,
}, info) => {
  await page.goto('/');
  await sourceEditor(page).fill(corpus.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: '导出图', exact: true}).check();
  await page.locator('input[name="export-image-scope"][value="whole"]').check();
  await page.getByRole('radio', {name: /AVIF/}).check();
  // **两条路竞速** ⇒⇒ 编出来了 ⇒⇒ 有下载 ✓；编不出 ⇒⇒ 有那句提示 ✓ ⇒⇒⇒④
  // ⇒⇒⇒④ ⇒⇒ 不用等满下载超时 ⇒⇒ 用例不白等 ✓ ⇒⇒⇒④
  const raced = Promise.race([
    page
      .waitForEvent('download', {timeout: 25000})
      .then((file) => ({kind: 'download' as const, file})),
    page
      .getByText(/export-avif-unsupported/)
      .waitFor({timeout: 25000})
      .then(() => ({kind: 'refused' as const})),
  ]);
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const outcome = await raced;
  if (outcome.kind === 'download') {
    const path = info.outputPath('rich.avif');
    await outcome.file.saveAs(path);
    const bytes = await readFile(path);
    // **契约 `INV-ART-AVIF-1`** ⇒⇒ 是真 AVIF ✓ ⇒⇒⇒④
    const head = new TextDecoder().decode(bytes.subarray(0, 64));
    expect(head.slice(4, 8), '不是 ftyp 盒').toBe('ftyp');
    expect(head, '没有 avif 品牌').toContain('avif');
  } else {
    // **契约 `INV-ART-AVIF-2`** ⇒⇒ 编不出就**明说** ⇒⇒ 绝不产出改了后缀的 PNG ✓ ⇒⇒⇒④
    await expect(page.getByText(/export-avif-unsupported/)).toBeVisible();
  }
});

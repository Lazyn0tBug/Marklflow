import {test, expect, type Page} from './fixtures';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';

/**
 * **图片导出** ✓ ⇒⇒ 两张卡各走**字节类**那条交付路 ✓ ⇒⇒ ⇒⇒
 *
 * **与 PDF 同一份分页结果** ✓ ⇒⇒ 这里断言的是**产物本身**（PNG 的魔数 ✓、ZIP 里的页图 ✓）
 * ⇒⇒ 而不是一个"生成成功"的提示 ✓ ⇒⇒ ⇒⇒
 */

/** 打开导出对话框 ⇒ ⇒ 选中那张卡 ⇒ ⇒ 导出 ⇒ ⇒ 交回那次下载 ✓。 */
async function exportWith(page: Page, card: string) {
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('button', {name: card}).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  return download;
}

/** PNG 的魔数 ✓ ⇒⇒ 断言的是**真的 PNG** ✓ ⇒⇒ 而不是后缀像 PNG ✓ ⇒⇒ ⇒⇒ */
const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG 的宽高 ✓ ⇒⇒ 从 IHDR 里读 ✓ ⇒⇒ 断言的是**画布有多大** ✓ ⇒⇒ ⇒⇒ */
function pngSize(bytes: Buffer): {width: number; height: number} {
  return {width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
}

// 走浏览器的下载那条路 ✓（不装假的选择器 ✓）⇒ ⇒ 交回的是真字节 ✓。
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

test('exports the whole document as one PNG through the common workbench entry', async ({
  page,
}, info) => {
  await page.goto('/');
  await page.locator('textarea').fill('# IMAGE_SOURCE\n\n' + '中文正文。\n\n'.repeat(60));
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  const download = await exportWith(page, '导出图（整篇一张）');
  const path = info.outputPath('whole.png');
  await (await download).saveAs(path);
  const bytes = await readFile(path);
  expect(bytes.subarray(0, 8)).toEqual(pngMagic);
  expect(bytes.length).toBeGreaterThan(1000);
  // **整篇一张是合成的那张** ⇒ ⇒ 高度超过一页（A4 在 96dpi 下约 1123px ✓）⇒ ⇒ ⇒⇒
  expect(pngSize(bytes).height).toBeGreaterThan(1300);
});

test('exports one PNG per page in a ZIP with page-ordered names', async ({page}, info) => {
  await page.goto('/');
  await page.locator('textarea').fill('# IMAGE_PAGES\n\n' + '中文正文。\n\n'.repeat(400));
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  const download = await exportWith(page, '导出分页图（每页一张）');
  const path = info.outputPath('pages.zip');
  await (await download).saveAs(path);
  const zip = await JSZip.loadAsync(await readFile(path));
  const names = Object.keys(zip.files).sort();
  expect(names.length).toBeGreaterThan(1);
  expect(names[0]).toMatch(/_001\.png$/);
  expect(names[1]).toMatch(/_002\.png$/);
  const first = await zip.file(names[0]!)!.async('nodebuffer');
  expect(first.subarray(0, 8)).toEqual(pngMagic);
});

test('disables the whole-image card and names the limit when the document is too long', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .locator('textarea')
    .fill('# LONG_DOCUMENT\n\n' + '这一段足够长，长到一页放不下，于是会有很多页。\n\n'.repeat(400));
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  const card = page.getByRole('button', {name: '导出图（整篇一张）'});
  // **超五页即禁用** ✓ ⇒ ⇒ 界面**先说清楚** ⇒ ⇒ 而不是等导出时才失败 ✓ ⇒ ⇒ ⇒⇒
  await expect(card).toBeDisabled({timeout: 60000});
  await expect(page.getByText(/整篇一张限 5 页/)).toBeVisible();
});

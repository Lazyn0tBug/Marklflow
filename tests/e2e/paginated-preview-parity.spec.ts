import {test, expect} from './fixtures';
import {readFile} from 'node:fs/promises';
import corpus from '../fixtures/export-source/image-corpus.json' with {type: 'json'};
import {sourceEditor} from './editor';

/**
 * **预览与导出图是同一份分页** ✓ ⇒⇒
 *
 * **这一条量的是"跨路"** ✓ ⇒⇒ 预览里的页 **与** 导出图截出来的那张 **是同一张纸** ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 三条路（预览 / 导出图 / PDF）因此是同一份分页 ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ **契约 `INV-PAGE-5`** ✓ ⇒⇒⇒④
 *
 * **为什么值得单独一条** ⇒⇒ 预览与导出图走**两处代码**（预览的 A4 视图 ✓、捕获层 ✓）⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 各自都对 ⇒⇒ 合起来仍可能不是同一份 ⇒⇒⇒④ ⇒⇒ 这一条量的是那件事 ✓ ⇒⇒⇒④
 *
 * **出处**：`docs/design/contracts/paginated-pages.json` ✓ ⇒⇒⇒④
 */

// **走浏览器的下载那条路** ✓ ⇒⇒ 不装假的选择器 ⇒⇒ 交回的是真字节 ✓ ⇒⇒⇒④
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

test('INV-PAGE-5 the previewed page and the exported image are the same sheet of paper', async ({
  page,
}, info) => {
  await page.goto('/');
  await sourceEditor(page).fill(corpus.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');

  // **预览那一侧** ⇒⇒ A4 视图里那些页的盒子 ⇒⇒⇒④
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
    {timeout: 60000},
  );
  // **量布局不量视觉** ✓：显示级适宽（§7.2）把页缩进视口 ⇒⇒ boundingBox 量到的是缩后的 ⇒⇒ 纸还是 offsetWidth/Height 那张 ✓。
  const previewed = await page
    .locator('.pagedjs_page')
    .first()
    .evaluate((el: HTMLElement) => ({width: el.offsetWidth, height: el.offsetHeight}));
  // **契约 `INV-PAGE-2`** ⇒⇒ 每一页的纸张尺寸 == 文档设定的那张纸 ⇒⇒⇒④
  expect(previewed!.width).toBeGreaterThan(700);
  expect(previewed!.width).toBeLessThan(900);
  expect(previewed!.height).toBeGreaterThan(1000);
  expect(previewed!.height).toBeLessThan(1200);

  // **导出图那一侧** ⇒⇒ 截出来的那张 PNG 的宽高 ⇒⇒⇒④
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: '导出图', exact: true}).check();
  await page.locator('input[name="export-image-scope"][value="whole"]').check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const file = info.outputPath('parity.png');
  await (await download).saveAs(file);
  const bytes = await readFile(file);
  // **PNG 的 IHDR 里就是那张纸的宽高** ⇒⇒⇒④
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20);
  // **契约 `INV-PAGE-5`** ⇒⇒ 两处量出来的相等 ⇒⇒⇒④
  expect(Math.round(width), '导出的图与预览的页宽度不同').toBe(Math.round(previewed!.width));
  expect(Math.round(height), '导出的图与预览的页高度不同').toBe(Math.round(previewed!.height));
});

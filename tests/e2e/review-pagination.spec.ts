import {test, expect} from './fixtures';
import {pathToFileURL} from 'node:url';
import {sourceEditor} from './editor';
test('the paper size follows the document and changes the pagination', async ({page}) => {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  await sourceEditor(page).fill('# 纸张\n\n' + '段落内容，要撑满好几页才看得出差别。'.repeat(200));
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-page-count]')).toBeVisible();
  const a4 = Number(await page.locator('[data-page-count]').getAttribute('data-page-count'));
  // **页数说明钉在底部状态栏** ✓（2026-12-20 验收反馈）⇒⇒ 栏与内容块说同一份总数 ✓。
  await expect(page.locator('[data-pagination-total]')).toBeVisible();
  expect(
    Number(await page.locator('[data-pagination-total]').getAttribute('data-pagination-total')),
  ).toBe(a4);
  // 设置里换一张更小的纸 ⇒⇒ 页数变多 ✓（设计 §7 ✓）。
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await page.getByLabel('纸张大小').selectOption('B5');
  await page.getByRole('button', {name: '完成', exact: true}).click();
  await expect
    .poll(async () =>
      Number(await page.locator('[data-page-count]').getAttribute('data-page-count')),
    )
    .toBeGreaterThan(a4);
});

test('keeps long table/code text and container layout in A4 pages', async ({
  page,
  context,
}, info) => {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  const fence = String.fromCharCode(96).repeat(3);
  const md = [
    '# 分页边界',
    '',
    '<div class="mf-columns"><section>卡片A</section><section>卡片B</section></div>',
    '',
    '| 行 | 内容 |',
    '| --- | --- |',
    ...Array.from({length: 90}, (_, i) => '| ' + i + ' | 表格标记_' + i + ' |'),
    '',
    '---pagebreak---',
    '',
    fence + 'text',
    ...Array.from({length: 140}, (_, i) => 'CODE_LINE_' + i + ' ' + 'code '.repeat(12)),
    fence,
    '',
    '## 末尾',
    'FINAL_REVIEW_END',
  ].join('\n');
  await sourceEditor(page).fill(md);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
    {timeout: 60000},
  );
  await expect(page.getByRole('button', {name: '编辑器', exact: true})).toBeVisible();
  const pages = page.locator('.pagedjs_pages');
  for (const value of ['表格标记_89', 'CODE_LINE_139', 'FINAL_REVIEW_END'])
    await expect(pages).toContainText(value);
  const columns = pages.locator('.mf-columns').first();
  await expect(columns).toHaveCSS('grid-template-columns', /^[^ ]+$/);
  expect(await page.locator('[data-page-count]').getAttribute('data-page-count')).not.toBe('1');
  await page.setViewportSize({width: 1280, height: 1500});
  await page.getByRole('button', {name: '编辑器', exact: true}).click();
  await page.getByRole('button', {name: '大纲', exact: true}).click();
  await page
    .locator('.pagedjs_page')
    .first()
    .screenshot({path: info.outputPath('a4-table-first.png')});
  await page
    .locator('.pagedjs_page')
    .last()
    .screenshot({path: info.outputPath('a4-last.png')});
  await page.getByRole('button', {name: '导出', exact: true}).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存'}).click();
  const file = info.outputPath('long-document.html');
  await (await event).saveAs(file);
  const recipient = await context.newPage();
  await context.setOffline(true);
  await recipient.goto(pathToFileURL(file).href);
  await expect(recipient.locator('article')).toContainText('FINAL_REVIEW_END');
  await recipient.pdf({
    path: info.outputPath('long-document.pdf'),
    format: 'A4',
    printBackground: true,
  });
});

// 未解析的图片引用在分页预览里降级照排（与流式同尺），不整场判负：
// 资产管线对 pending/unavailable 引用故意保留原 src（本地资源支持 §2/§6：单条失败不整档失败），
// 分页就绪等待按 `degraded` 口径跳过坏图；导出链仍走 `required` 门禁（不产出缺图文件）。
test('an unresolved image reference degrades in the paged preview instead of failing it', async ({
  page,
}) => {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  await sourceEditor(page).fill('# 裂图分页\n\n![missing](missing-ref.png)\n\n末段文字仍要排上。');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
    {timeout: 60000},
  );
  await expect(page.locator('.pagedjs_pages')).toContainText('末段文字仍要排上。');
  await expect(page.getByText('排版失败')).toHaveCount(0);
});

// 2026-12-16 实单：页盒是物理毫米，面板窄于纸宽时页右缘初始就在视口外 ⇒⇒
// 显示级适宽把整页收进视口；分页布局仍按物理尺寸发生（§7.2 ✓）。
test('the paginated page fits the preview width without horizontal overflow', async ({page}) => {
  await page.setViewportSize({width: 1100, height: 900});
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  await sourceEditor(page).fill('# 适宽\n\n' + '适宽探针段落。'.repeat(150));
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
    {timeout: 60000},
  );
  const geo = await page.evaluate(() => {
    const container = document.querySelector('.mf-pagination')!;
    const sheet = container.querySelector<HTMLElement>('.pagedjs_page')!;
    return {
      scrollW: container.scrollWidth,
      clientW: container.clientWidth,
      sheetVisualW: sheet.getBoundingClientRect().width,
      sheetLayoutW: sheet.offsetWidth,
    };
  });
  // 页盒仍是物理宽（≈794px，分页布局不动 ✓）⇒⇒ 视觉宽收进视口、无横向溢出 ✓。
  expect(geo.sheetLayoutW).toBeGreaterThan(700);
  expect(geo.sheetVisualW).toBeLessThanOrEqual(geo.clientW);
  expect(geo.scrollW).toBeLessThanOrEqual(geo.clientW + 1);
  // 宽视口下不放大：fit 恒 ≤ 1（物理阅读尺寸不 upscale ✓）。
  await page.setViewportSize({width: 1920, height: 1000});
  await page.waitForTimeout(300);
  const wide = await page.evaluate(() => {
    const container = document.querySelector('.mf-pagination')!;
    const sheet = container.querySelector<HTMLElement>('.pagedjs_page')!;
    return {visualW: sheet.getBoundingClientRect().width, layoutW: sheet.offsetWidth};
  });
  expect(wide.visualW).toBeLessThanOrEqual(wide.layoutW + 1);
});

// Exercise the existing download path; picker capability is covered separately.
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

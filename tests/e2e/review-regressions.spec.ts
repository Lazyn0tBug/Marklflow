import {test, expect, recordDialogs, type Page} from './fixtures';
import {sourceEditor} from './editor';
async function ready(page: Page, markdown: string) {
  await sourceEditor(page).fill(markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
}
test('isolates TeX definitions across repeated document revisions', async ({page}) => {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  const md = '# 宏隔离\n\n$\\newcommand{\\mfReview}{7}\\mfReview$';
  await ready(page, md);
  await expect(page.locator('.mf-doc math')).toContainText('7');
  await ready(page, md + '\n\n新修订');
  await expect(page.locator('.mf-doc math')).toContainText('7');
  await sourceEditor(page).fill('# 无宏定义\n\n$\\mfReview$');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'error');
});
test('blocks corrupt SVG images instead of exporting a blank figure', async ({page}) => {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  await ready(
    page,
    '# SVG图片\n\n<svg width="40" height="40"><image href="data:image/png;base64,AAAA" width="40" height="40"/></svg>',
  );
  await page.getByRole('button', {name: '导出', exact: true}).click();
  // **不再弹窗** ✓ ⇒⇒ 原文只进控制台 ✓ ⇒⇒ 用户看到的是类别与一句可行动的话 ✓。
  const dialogs = recordDialogs(page);
  await page.getByRole('button', {name: '立即导出并保存'}).click();
  await expect(page.getByText(/（export-(failed|blocked) · e-\d+）/)).toBeVisible();
  expect(dialogs).toEqual([]);
});
test('shows unsupported content diagnostics and keeps static task state', async ({page}) => {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  await ready(page, '# 任务\n\n- [x] 已做\n- [ ] 待做');
  await expect(page.locator('.mf-doc')).toContainText('未完成');
  await sourceEditor(page).fill('# 静态边界\n\n<canvas>替代说明</canvas>');
  // **资源级错误不拒整档，也不进视口** ✓：文档保持 ready ✓，披露住状态台 ✓（2026-12-23 设计 ✓）。
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await expect(page.locator('[data-status-item="preview.diagnostics"]')).toContainText('canvas');
});

test('keeps diagnostic-like literal formula text in MathML and SVG modes', async ({page}) => {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  await ready(page, '# 公式文本\n\n$\\text{data-mjx-error and mjx-merror}$');
  await expect(page.locator('.mf-doc math')).toContainText('data-mjx-error');
  // 公式引擎现在是**分段** ✓ ⇒⇒ 点目标那一项，不再是"点一下切换" ✓。
  await page.getByRole('button', {name: 'SVG', exact: true}).click();
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await expect(page.locator('.mf-doc svg')).toHaveCount(1);
});

// Exercise the existing download path; picker capability is covered separately.
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

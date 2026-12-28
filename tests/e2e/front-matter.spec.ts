import {test, expect} from './fixtures';
import {sourceEditor} from './editor';
// **YAML 头** ⇒⇒ 预览里看不见 ⇒⇒ 大纲里不多出标题 ⇒⇒ 导出的预设名取它的 title ⇒⇒⇒④
test.use({viewport: {width: 1280, height: 900}});
test('the YAML header stays out of the page and names the export', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('---\ntitle: 季度报告\nauthor: 石井\n---\n\n# 正文标题\n\n内容。\n');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
  await expect(page.locator('.mf-doc h1')).toHaveText('正文标题');
  await expect(page.locator('.mf-doc hr')).toHaveCount(0);
  await expect(page.locator('.mf-doc')).not.toContainText('季度报告');
  await expect(page.locator('.mf-doc')).not.toContainText('author');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await expect(page.locator('#export-file-name')).toHaveValue('季度报告');
});

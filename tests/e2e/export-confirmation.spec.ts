import {test, expect, type Page} from './fixtures';
import {readFile} from 'node:fs/promises';
import JSZip from 'jszip';
import corpus from '../fixtures/export-source/corpus.json' with {type: 'json'};
async function review(page: Page) {
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.locator('textarea').fill('# ACCEPTED_REVIEW\n\nFormula $\\sum_{i=1}^{n} x_i$.');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /Word 原生文档/}).check();
  // **同意在选格式时就摆出来** ⇒⇒ 不等第一次点击 ⇒⇒（设计 §4.5.4）⇒⇒ ⇒④
  await expect(page.getByRole('checkbox', {name: '接受图片静态化及语义重排'})).toBeVisible();
}
test('keeps the accepted HTML through export even when the source changes', async ({
  page,
}, info) => {
  await review(page);
  await expect(page.getByRole('region', {name: 'DOCX 兼容性提示'})).toContainText('1 个公式');
  await page.getByRole('checkbox', {name: '接受图片静态化及语义重排'}).check();
  const download = page.waitForEvent('download');
  // **点击那一刻的快照就是导出的那一份** ⇒⇒ 点完再改源文 ⇒⇒ 产物不跟着变 ⇒⇒ ⇒④
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  await page.evaluate(() => {
    const editor = document.querySelector('textarea')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
      editor,
      '# LATER_REVIEW',
    );
    editor.dispatchEvent(new Event('input', {bubbles: true}));
  });
  await expect(page.locator('textarea')).toHaveValue('# LATER_REVIEW');
  const path = info.outputPath('accepted.docx');
  await (await download).saveAs(path);
  const zip = await JSZip.loadAsync(await readFile(path)),
    xml = await zip.file('word/document.xml')!.async('string');
  expect(xml).toContain('ACCEPTED_REVIEW');
  expect(xml).not.toContain('LATER_REVIEW');
  expect(xml.match(/<w:drawing>/g)).toHaveLength(1);
});
test('closing with DOCX consent on display releases export busy and never delivers an unconfirmed file', async ({
  page,
}) => {
  let downloads = 0;
  page.on('download', () => {
    downloads++;
  });
  await review(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /^Markdown 源/}).check();
  const action = page.getByRole('button', {name: '立即导出并保存', exact: true});
  await expect(action).toBeEnabled();
  const download = page.waitForEvent('download');
  await action.click();
  expect((await download).suggestedFilename()).toMatch(/\.md$/);
  expect(downloads).toBe(1);
});
test('source bundles remain available when formula and diagram rendering cannot complete', async ({
  page,
}, info) => {
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  const source =
    '# SOURCE_SAVE\n\n$\\notDefinedHere$\n\n```mermaid\nINVALID DIAGRAM\n```\n\n![p](' +
    corpus.asset.data +
    ')';
  await page.locator('textarea').fill(source);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'error');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /^Markdown 源/}).check();
  // **打包资源** ⇒ ⇒ 勾上组内的那个开关 ⇒ ⇒ ⇒⇒
  await page.getByLabel('连图片与资源一起打包', {exact: false}).check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const path = info.outputPath('source.zip');
  await (await download).saveAs(path);
  const zip = await JSZip.loadAsync(await readFile(path)),
    markdown = await zip.file('document.md')!.async('string');
  expect(markdown).toContain('notDefinedHere');
  expect(markdown).toContain('INVALID DIAGRAM');
  expect(markdown).toContain('assets/');
  expect(
    Object.keys(zip.files).filter((name) => name.startsWith('assets/') && !zip.files[name]?.dir),
  ).toHaveLength(1);
});

// Exercise the existing download path; picker capability is covered separately.
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

import {test, expect, recordDialogs} from './fixtures';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';
import fixture from '../fixtures/docx-math/o0-cases.json' with {type: 'json'};
import omml from '../fixtures/docx-math/omml-cases.json' with {type: 'json'};
for (const width of [1280, 390])
  test(
    'DOCX groups formulas, retains details and requests consent once, when Word is chosen, at ' +
      width,
    async ({page}, info) => {
      await page.setViewportSize({width, height: 900});
      await page.goto('/');
      await expect(page.locator('textarea')).toBeVisible();
      // 窄屏下预览不显示（一次只显示一个视图 ✓），预览在场时才算它 ✓（设计 §6 ✓）。
      const previewState = page.locator('[data-render-state]');
      if (await previewState.count())
        await expect(previewState).toHaveAttribute('data-render-state', 'ready');
      await page.locator('textarea').fill(omml.cases[0]!.markdown);
      await expect(page.locator('textarea')).toBeVisible();
      if (await previewState.count())
        await expect(previewState).toHaveAttribute('data-render-state', 'ready');
      await page.getByRole('button', {name: '导出', exact: true}).click();
      await page.getByRole('radio', {name: /Word 原生文档/}).check();
      const report = page.getByRole('region', {name: 'DOCX 兼容性提示'}),
        action = page.getByRole('button', {name: '立即导出并保存', exact: true}),
        details = report.locator('details');
      // **选格式时就报** ⇒⇒ 不等第一次点击 ⇒⇒（设计 §4.5.4）⇒⇒ ⇒④
      await expect(report).toContainText('本次 2 个公式');
      await expect(details).not.toHaveAttribute('open');
      await expect(report.getByText('line-7：公式转为图片')).not.toBeVisible();
      await expect(action).toBeDisabled();
      await expect(report.getByRole('checkbox')).toHaveCount(1);
      await report.locator('summary').click();
      await expect(report).toContainText('line-7');
      await expect(details.locator('li')).toHaveCount(2);
      await page.screenshot({path: info.outputPath('docx-details-' + width + '.png')});
      await report.locator('summary').click();
      await report.getByRole('checkbox').check();
      await expect(action).toBeEnabled();
      await page.screenshot({path: info.outputPath('docx-summary-' + width + '.png')});
      const download = page.waitForEvent('download');
      await action.click();
      const file = await download;
      expect(file.suggestedFilename()).toMatch(/\.docx$/);
      // Word draws the embedded SVG when it can and does not fall back to the raster copy when it cannot, so the
      // raster fallback must never be a blank image: a fully transparent picture is a few hundred bytes.
      const path = info.outputPath('docx-' + width + '.docx');
      await file.saveAs(path);
      const zip = await JSZip.loadAsync(await readFile(path));
      const xml = await zip.file('word/document.xml')!.async('string');
      expect(xml).toContain('svgBlip');
      const media = Object.keys(zip.files).filter(
        (name) => name.startsWith('word/media/') && !zip.files[name]?.dir,
      );
      expect(media.some((name) => name.endsWith('.svg'))).toBe(true);
      for (const name of media.filter((name) => name.endsWith('.png'))) {
        const bytes = (await zip.file(name)!.async('nodebuffer')).length;
        expect(bytes, name).toBeGreaterThan(1024);
      }
      await expect(page.getByText(/已生成并发起下载/)).toBeVisible();
      await page.keyboard.press('Escape');
      await page.getByRole('button', {name: '导出', exact: true}).click();
      // **重开之后要重新同意** ⇒⇒ 同意不跨到下一次打开 ⇒⇒ ⇒④
      await expect(
        page.getByRole('checkbox', {name: '接受图片静态化及语义重排'}),
      ).not.toBeChecked();
      await expect(action).toBeDisabled();
    },
  );
test('DOCX blockers stay visible and cannot be bypassed by confirmation', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.locator('textarea').fill(fixture.cases[1]!.markdown);
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /Word 原生文档/}).check();
  const report = page.getByRole('region', {name: 'DOCX 兼容性提示'});
  // **选格式时就报** ⇒⇒ 导出按钮从一开始就不放行 ⇒⇒ ⇒④
  await expect(report).toContainText('原始MathML');
  // **提示在 Word 那张卡里** ⇒⇒ 不在对话框顶上另起一块 ⇒⇒ ⇒④
  await expect(
    page.locator('[data-export-target-detail]').getByRole('region', {name: 'DOCX 兼容性提示'}),
  ).toBeVisible();
  await expect(report.getByRole('alert')).toBeVisible();
  await expect(report.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('button', {name: '立即导出并保存', exact: true})).toBeDisabled();
});
test('invalid LaTeX fails before compatibility confirmation or delivery', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.locator('textarea').fill(fixture.cases[2]!.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'error');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /Word 原生文档/}).check();
  const dialogs = recordDialogs(page);
  await page.getByRole('button', {name: /^(立即导出并保存|确认并导出)$/}).click();
  await expect(page.getByText(/（export-(failed|blocked) · e-\d+）/)).toBeVisible();
  expect(dialogs).toEqual([]);
  await expect(page.getByText(/已生成并发起下载/)).toHaveCount(0);
  await expect(page.getByRole('button', {name: '立即导出并保存', exact: true})).toBeEnabled();
});

// Exercise the existing download path; picker capability is covered separately.
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

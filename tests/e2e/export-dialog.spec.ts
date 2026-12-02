import {test, expect} from './fixtures';
for (const width of [1280, 390])
  test(
    'export dialog keeps keyboard focus and unified controls at ' + width,
    async ({page}, info) => {
      await page.setViewportSize({width, height: 900});
      await page.goto('/');
      await expect(page.locator('textarea')).toBeVisible();
      // 窄屏下预览不显示（一次只显示一个视图 ✓），预览在场时才算它 ✓（设计 §6 ✓）。
      const previewState = page.locator('[data-render-state]');
      if (await previewState.count())
        await expect(previewState).toHaveAttribute('data-render-state', 'ready');
      const trigger = page.getByRole('button', {name: '导出', exact: true});
      await trigger.focus();
      await trigger.click();
      const dialog = page.getByRole('dialog', {name: '导出与发布文档'});
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel('导出文件名称')).toBeFocused();
      // 焦点在弹窗内循环 ✓ ⇒ ⇒ 从**第一个**可聚焦元素 Shift+Tab 回到最后一个 ✓
      // （勾选框已按习惯挪到页脚 ✓ ⇒ ⇒ 首个是标题栏的关闭按钮 ✓）。
      const first = dialog.getByRole('button', {name: '关闭导出窗口'}),
        last = dialog.getByRole('button', {name: '立即导出并保存', exact: true});
      await first.focus();
      await page.keyboard.press('Shift+Tab');
      await expect(last).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(first).toBeFocused();
      await dialog.getByRole('radio', {name: /^Markdown 源/}).check();
      await expect(dialog.getByRole('radio', {name: /^Markdown 源/})).toBeChecked();
      await expect(dialog.getByRole('radio', {name: /^HTML 网页/})).not.toBeChecked();
      // **卡宽是定值** ✓ ⇒ ⇒ 窄屏下它也不变宽 ✓ ⇒ ⇒ 名字不截断 ✓ ⇒ ⇒ ⇒⇒
      const card = await dialog.getByRole('radio', {name: /^HTML 网页/}).boundingBox();
      const panel = await dialog.boundingBox();
      expect(card!.width).toBeLessThanOrEqual(154);
      // **对话框到了它的设计宽度时** ⇒ ⇒ **上下两块的宽度比不到 1:3** ✓ ⇒ ⇒ 卡看着还像按钮 ✓ ⇒ ⇒ ⇒⇒
      if (width >= 512) {
        expect(panel!.width).toBe(512);
        expect(card!.width).toBeLessThanOrEqual((panel!.width - 48) / 3);
      }
      await expect(dialog.getByRole('button', {name: '关闭', exact: true})).toBeVisible();
      await page.screenshot({path: info.outputPath('export-dialog-' + width + '.png')});
      const bounds = await dialog.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.width).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
    },
  );

// Exercise the existing download path; picker capability is covered separately.
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

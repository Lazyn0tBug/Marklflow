import {test, expect} from './fixtures';
import {sourceEditor} from './editor';
for (const width of [1280, 390])
  test(
    'export dialog keeps keyboard focus and unified controls at ' + width,
    async ({page}, info) => {
      await page.setViewportSize({width, height: 900});
      await page.goto('/');
      await sourceEditor(page).expectVisible();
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
      // 焦点在弹窗内循环 ✓ ⇒⇒ 从**第一个**可聚焦元素 Shift+Tab 回到最后一个 ✓
      // （勾选框已按习惯挪到页脚 ✓ ⇒⇒ 首个是标题栏的关闭按钮 ✓）。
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
      // **卡宽跟着内容走** ✓ ⇒⇒ 卡里不空着 ✓ ⇒⇒
      const card = await dialog.getByRole('radio', {name: /^HTML 网页/}).boundingBox();
      const panel = await dialog.boundingBox();
      // **箭头与卡等高** ✓ ⇒⇒ 它是这条轨的一部分 ✓ ⇒⇒
      const arrow = await dialog.getByRole('button', {name: '向后查看目标'}).boundingBox();
      expect(arrow!.height).toBe(card!.height);
      // **根字号** ✓ ⇒⇒ 尺寸都按它算 ✓ ⇒⇒ 放大系统字号时它们跟着放大 ✓ ⇒⇒
      const rootFont = await page.evaluate(() =>
        parseFloat(getComputedStyle(document.documentElement).fontSize),
      );
      const designWidth = 32 * rootFont;
      if (width >= designWidth) {
        // **对话框到了它的设计宽度时** ⇒⇒ **它就是那么宽** ✓ ⇒⇒
        expect(panel!.width).toBe(designWidth);
        // **上下两块的宽度比不到 1/3** ✓ ⇒⇒ 卡看着还像按钮 ✓ ⇒⇒
        // （**两块都量出来** ✓ ⇒⇒ 不写死内容区的宽度 ✓ ⇒⇒）
        const detail = await dialog.locator('[data-export-target-detail]').boundingBox();
        expect(card!.width).toBeLessThanOrEqual(detail!.width / 3);
      }
      await expect(dialog.getByRole('button', {name: '关闭', exact: true})).toBeVisible();
      await page.screenshot({path: info.outputPath('export-dialog-' + width + '.png')});
      // **选中的那张自己走到中间** ✓ ⇒⇒ 轨上只露出一部分时 ⇒⇒ **选中的那个看得见** ✓ ⇒⇒
      // **两边都有余量的那张** ⇒⇒ 居中得了 ⇒⇒ 就居中 ✓ ⇒⇒
      await dialog.getByRole('radio', {name: /^Word 原生文档/}).check();
      const rail = dialog.locator('[data-export-target-rail]');
      await expect
        .poll(async () => {
          const railBox = await rail.boundingBox();
          const cardBox = await dialog.getByRole('radio', {name: /^Word 原生文档/}).boundingBox();
          return Math.abs(cardBox!.x + cardBox!.width / 2 - (railBox!.x + railBox!.width / 2));
        })
        .toBeLessThanOrEqual(3);
      // **末尾那张居中不了** ⇒⇒ **它得显示完全** ✓ ⇒⇒（合并后末尾是导出图那张卡 ✓）
      await dialog.getByRole('radio', {name: '导出图', exact: true}).check();
      await expect
        .poll(async () => {
          const railBox = await rail.boundingBox();
          const cardBox = await dialog
            .getByRole('radio', {name: '导出图', exact: true})
            .boundingBox();
          return (
            cardBox!.x >= railBox!.x - 1 &&
            cardBox!.x + cardBox!.width <= railBox!.x + railBox!.width + 1
          );
        })
        .toBe(true);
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

import {test, expect} from './fixtures';
import {sourceEditor} from './editor';

/**
 * **全局快捷键的枚举验证** ✓（规格：`docs/specs/global-shortcuts.md` ✓）。
 *
 * **按注册表走** ✓：Web 端可观察的条目（`find`、`save`）各一条 ✓
 * ⇒⇒ 新增全局键 = 注册表一行声明 + 这里一行断言 ✓ 不再逐个手写监听器 ✓。
 * `quit` 是桌面端专属（Web 不拦 ✓）⇒⇒ Web 端无观察点 ⇒⇒ 行为由单测行为表覆盖 ✓。
 */

test('INV-SHORT find：Ctrl+F 打开查找条并聚焦（注册表 capture 相位）', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');

  await page.keyboard.press('ControlOrMeta+f');
  await expect(page.getByRole('search')).toBeVisible();
  await expect(page.getByRole('searchbox', {name: '查找'})).toBeFocused();
});

test('INV-SHORT save：Ctrl+S 落盘，草稿回到已保存（注册表冒泡相位）', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 快捷键保存\n\n正文。');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  // **等落盘那一次自己完成** ✓：先看到已保存 ✓ 再改动 ✓ 断言才有前后差 ✓。
  await expect(page.getByText('草稿已保存', {exact: true})).toBeVisible();

  await editor.fill('# 快捷键保存\n\n正文，且改动未落盘。');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByText('草稿已保存', {exact: true})).toBeVisible();
});

test('INV-SHORT fullscreen：F11 进入与退出（注册表 capture 相位，两端同一扇门）', async ({
  page,
}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');

  // **进入** ✓：文档根拿到全屏事实 ✓。
  await page.keyboard.press('F11');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  // **退出** ✓：同一个键翻回来 ✓。
  await page.keyboard.press('F11');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
});

import {test, expect, type Page} from './fixtures';

/**
 * 编辑器那几个快捷键 ✓。
 *
 * **重做此前在哪个平台上都是死的** ✓ ⇒⇒ 按住 Shift 时 `e.key` 是**大写的 `Z`** ✓ ⇒⇒
 * 判 `e.key === 'z'` ⇒⇒ 那一条**永远不成立** ✓ ⇒⇒
 * 工具栏上"Ctrl+Shift+Z"那个提示也是一句空话 ✓ ⇒⇒⇒④
 *
 * **怎么证明是应用做的那次重做** ✓ ⇒⇒ **看应用自己的状态** ✓ ⇒⇒
 * 工具栏那个"重做"按钮在重做栈空的时候是灰的 ✓ ⇒⇒
 * **浏览器那份撤销栈动它不动** ✓ ⇒⇒ ⇒④
 */

/** 工具栏上那两个按钮 ✓ ⇒⇒ 灰不灰就是应用自己的历史栈 ✓ ⇒⇒⇒④ */
const undoButton = (page: Page) => page.getByRole('button', {name: '撤销', exact: true});
const redoButton = (page: Page) => page.getByRole('button', {name: '重做', exact: true});

/** 打开工作台并写一段 ✓ ⇒⇒ 那一段进了应用自己的历史 ✓ ⇒⇒⇒④ */
async function writeSomething(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('textarea').fill('# 快捷键\n\n正文');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
}

test('INV-EDIT-1 Ctrl+Z 撤的是应用自己那份历史', async ({page}) => {
  await writeSomething(page);
  const editor = page.locator('textarea');
  await expect(undoButton(page)).toBeEnabled();
  // **还没有重做过** ⇒⇒ 那一步是空的 ⇒⇒ ⇒④
  await expect(redoButton(page)).toBeDisabled();

  await editor.press('Control+z');
  await expect(editor).not.toHaveValue(/快捷键/);
  // **应用自己的撤销栈空了** ⇒⇒ 那个按钮灰了 ⇒⇒ ⇒④
  await expect(undoButton(page)).toBeDisabled();
  // **重做栈里有东西了** ⇒⇒ ⇒④
  await expect(redoButton(page)).toBeEnabled();
});

test('INV-EDIT-2 Ctrl+Shift+Z 重做的是应用自己那份历史', async ({page}) => {
  await writeSomething(page);
  const editor = page.locator('textarea');
  await editor.press('Control+z');
  await expect(editor).not.toHaveValue(/快捷键/);
  await expect(redoButton(page)).toBeEnabled();

  await editor.press('Control+Shift+z');
  await expect(editor).toHaveValue(/快捷键/);
  // **重做栈空了** ⇒⇒ 那个按钮灰了 ⇒⇒ **是应用做的那次重做** ⇒⇒
  // 浏览器那份撤销栈动不了这个按钮 ⇒⇒ ⇒④
  await expect(redoButton(page)).toBeDisabled();
});

test('INV-EDIT-3 Ctrl+Y 也是重做，那个键在 Windows 上是习惯', async ({page}) => {
  await writeSomething(page);
  const editor = page.locator('textarea');
  await editor.press('Control+z');
  await expect(editor).not.toHaveValue(/快捷键/);
  await expect(redoButton(page)).toBeEnabled();

  await editor.press('Control+y');
  await expect(editor).toHaveValue(/快捷键/);
  // **同样是应用做的那次重做** ⇒⇒ ⇒④
  await expect(redoButton(page)).toBeDisabled();
});

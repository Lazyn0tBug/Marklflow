import {test, expect, type Page} from './fixtures';

/**
 * **删除那一次确认** ✓：一个删除入口 ✓ 回收站是框里勾出来的选择 ✓
 *
 * **web 端勾不了也要看得见** ✓：灰掉并把原因说在旁边 ✓ ⇒⇒ UI 语义不缺失 ✓
 * （藏起来会让两端长两个样 ⇒⇒ 用户不知道这个选项存在 ✓）。
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-and-document-2026-12-20.md) §13.5。
 */

async function ready(page: Page): Promise<void> {
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
}

/** **先造出第二份** ✓：删除按钮只在列表不止一份时出现 ✓。 */
async function secondDocument(page: Page): Promise<void> {
  await page.locator('[title="创建新空白 Markdown 文档"]').click();
  await expect(page.locator('[title="删除文档"]').first()).toBeVisible();
}

async function askDelete(page: Page): Promise<void> {
  const item = page.locator('[title="删除文档"]').first();
  await item.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('heading', {name: '删除文档'})).toBeVisible();
}

test('web 删除确认：回收站勾选灰掉并说明原因，勾选默认不勾', async ({page}) => {
  await page.goto('/');
  await ready(page);
  await secondDocument(page);
  await askDelete(page);

  // **灰掉的勾选 + 原因就在旁边** ✓。
  const checkbox = page.getByRole('checkbox', {name: '同时移入系统回收站'});
  await expect(checkbox).toBeDisabled();
  await expect(checkbox).not.toBeChecked();
  await expect(page.getByText('仅桌面端支持移入回收站')).toBeVisible();

  // **取消** ✓：什么也不动 ⇒⇒ 两份文档都还在 ✓（默认样例 + 新建那份）。
  await page.getByRole('button', {name: '取消'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[title="删除文档"]')).toHaveCount(2);
});

test('web 删除（不勾回收站）：确认后列表移除，行为与 1.0.0 一致', async ({page}) => {
  await page.goto('/');
  await ready(page);
  await secondDocument(page);
  await askDelete(page);

  // **勾选保持没勾** ⇒⇒ 删除就是原来的列表移除 ✓。
  await page.getByRole('button', {name: '删除', exact: true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[title="删除文档"]')).toHaveCount(0);
});

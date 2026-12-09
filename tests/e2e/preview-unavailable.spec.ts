import {test, expect} from './fixtures';

/**
 * **预览引擎起不来** ✓ ⇒⇒ 界面说清它起不来 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §13.7 ⇒⇒ ⇒④
 * ⇒⇒ [文档状态](../../docs/design/workbench-document-state-2026-12-05.md) D-e ⇒⇒ ⇒④
 *
 * **它要回答什么** ⇒⇒ 引擎起不来的时候 ⇒⇒ 用户看得见两句话 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 一句在状态区（启动失败）⇒⇒ 一句在预览窗格（引擎未就绪）⇒⇒ ⇒④
 */

/**
 * **让 worker 起不来** ⇒⇒ 预览引擎也就起不来 ⇒⇒ ⇒④
 *
 * **为什么在测试侧改** ⇒⇒ 生产代码里没有"故意起不来"这条路 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 不改产品代码就能撞上那一档** ⇒⇒ ⇒④
 */
async function withoutWorker(page: import('@playwright/test').Page): Promise<void> {
  await page.addInitScript(() => {
    class BrokenWorker {
      constructor() {
        throw new Error('这个环境没有 worker');
      }
    }
    Object.defineProperty(window, 'Worker', {value: BrokenWorker, configurable: true});
  });
}

test('预览引擎起不来：状态区与预览窗格各说一句话', async ({page}) => {
  await withoutWorker(page);
  await page.goto('/');
  // **状态区那一句** ⇒⇒ 说的是"起不来" ⇒⇒ ⇒④
  await expect(page.getByText(/预览启动失败/)).toBeVisible();
  // **预览窗格那一句** ⇒⇒ 说的是"引擎未就绪" ⇒⇒ ⇒④
  await expect(page.locator('.mf-diagnostic')).toContainText('预览引擎未就绪');
  // **文档仍然能编辑** ⇒⇒ 预览起不来不该把编辑器也带走 ⇒⇒ ⇒④
  await expect(page.getByRole('textbox', {name: 'Markdown 编辑器'})).toBeVisible();
});

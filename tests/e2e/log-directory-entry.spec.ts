import {test, expect} from './fixtures';

/**
 * 底部那个日志入口 ✓（日志基座 §6.1 ✓）。
 *
 * **这个入口只在桌面壳有** ✓ ⇒⇒ **浏览器那个壳没有那个目录** ✓ ⇒⇒
 * ⇒⇒ **不给一个点了没用的按钮** ✓ ⇒⇒ 两形态各自说得出自己的那件事 ✓。
 */

/**
 * **浏览器那个壳里没有那个入口** ✓ ⇒⇒
 * **契约 `INV-LOGDIR-1`** ✓ ⇒⇒ **出处**：`docs/design/contracts/log-directory.json` ✓ ⇒⇒ ⇒④
 */
test('INV-LOGDIR-1 浏览器那个壳里没有日志入口', async ({page}) => {
  await page.goto('/');
  // **底栏在** ✓ ⇒⇒ 不是整块没渲染 ⇒⇒ 断言的正是那个入口 ✓。
  await expect(page.locator('footer')).toBeVisible();
  // **那个入口不在** ✓ ⇒⇒ 这个壳压根没有那个目录 ⇒⇒ 不给一个点了没用的按钮 ✓。
  await expect(page.getByRole('button', {name: '日志', exact: true})).toHaveCount(0);
});

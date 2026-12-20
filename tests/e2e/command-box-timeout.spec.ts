import {test, expect} from './fixtures';

/**
 * **命令盒：等太久那一支** ✓ ⇒⇒ 两键弹窗 ⇒⇒ 选了就回盒子 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-and-document-2026-12-20.md) §11.2、§13.3 ⇒⇒⇒④
 *
 * **它要回答什么** ⇒⇒ 在盒子里等超时 ⇒⇒ **弹窗让用户决定要不要再等一次** ⇒⇒⇒④
 * ⇒⇒ 选「再等一次」⇒⇒ **那一条还在** ⇒⇒ 前一条走完后它才跑 ⇒⇒⇒④
 *
 * **为什么走夹具页** ⇒⇒ 应用那一份的时限是 10 秒 ⇒⇒ 网页端没有一条流程跑得满 10 秒 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 这一页自带一个半秒的盒子** ⇒⇒ 用的是产品那些件 ⇒⇒⇒④
 */
const url = 'http://127.0.0.1:4175/tests/fixtures/flows/command-box.html';

test('INV-BOX-4/INV-BOX-5 等太久：弹窗问一次「再等一次」，选了它那一条还在，前一条走完后它才跑', async ({
  page,
}) => {
  await page.goto(url);
  // **长流程占着盒子** ⇒⇒⇒④
  await page.getByRole('button', {name: '长流程', exact: true}).click();
  await expect(page.locator('[data-current]')).toHaveText('长流程');
  // **第二条进盒子** ⇒⇒⇒④
  await page.getByRole('button', {name: '第二条', exact: true}).click();
  await expect(page.locator('[data-waiting]')).toHaveText('第二条');
  // **半秒到了 ⇒⇒ 弹窗问一次** ⇒⇒⇒④
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({timeout: 5000});
  await expect(dialog.getByRole('button', {name: '再等一次'})).toBeVisible();
  await expect(dialog.getByRole('button', {name: '算了'})).toBeVisible();
  /**
   * **两个动作在同一个任务里** ⇒⇒⇒④
   *
   * **为什么** ⇒⇒ 回盒子的那半秒里没有窗口 ⇒⇒ 不竞态 ⇒⇒⇒④
   */
  await page.evaluate(() => {
    const click = (label: string) => {
      const button = [...document.querySelectorAll('button')].find(
        (item) => item.textContent?.trim() === label,
      );
      button?.click();
    };
    click('再等一次');
    click('放行');
  });
  // **弹窗收走** ⇒⇒⇒④
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // **那一条没有丢 ⇒⇒ 前一条走完后它才跑** ⇒⇒⇒④
  await expect(page.locator('[data-ran]')).toHaveText('长流程,第二条');
});

test('INV-BOX-4 等太久：选「算了」就不等了，那一条没有跑', async ({page}) => {
  await page.goto(url);
  await page.getByRole('button', {name: '长流程', exact: true}).click();
  await page.getByRole('button', {name: '第二条', exact: true}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({timeout: 5000});
  await dialog.getByRole('button', {name: '算了'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // **放行第一条 ⇒⇒ 盒子里那一条不在了** ⇒⇒⇒④
  await page.getByRole('button', {name: '放行', exact: true}).click();
  await expect(page.locator('[data-ran]')).toHaveText('长流程');
  await expect(page.locator('[data-waiting]')).toHaveText('');
});

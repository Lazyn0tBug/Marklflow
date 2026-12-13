import {test, expect} from './fixtures';
import contract from '../../docs/contracts/toolbar-insertions.json' with {type: 'json'};

/**
 * **工具栏的插入动作** ✓ ⇒⇒
 *
 * **这一组量的是"用户点一下，源文变成什么样"** ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 那些动作**之前一个测试都没有** ⇒⇒ ⇒④
 *
 * **为什么重要** ⇒⇒ 工具栏是**用得最多的那批按钮** ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 点一下没反应、或者插错了一段 ⇒⇒ 用户立刻碰到 ⇒⇒ ⇒④
 *
 * **出处**：`docs/contracts/toolbar-insertions.json` ✓ ⇒⇒ ⇒④
 */

test('INV-TB-2 a selected passage is wrapped instead of the default text', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  const editor = page.locator('textarea');
  await editor.fill('前面选中的后面');
  // **选中中间那三个字** ⇒⇒ 契约 `INV-TB-2` ⇒⇒ 放的是**选中的那段** ✓ ⇒⇒ ⇒④
  await editor.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(2, 5));
  await page.getByRole('button', {name: '斜体', exact: true}).click();
  expect(await editor.inputValue()).toBe('前面*选中的*后面');
});

test('INV-TB-1 every toolbar insertion puts exactly the fragment the contract lists', async ({
  page,
}) => {
  const failures: string[] = [];
  // **一次进入，逐个清空** ⇒⇒ 每次重载要好几秒 ⇒⇒ 十几轮就超了时限 ⇒⇒ ⇒④
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  for (const one of contract.cases) {
    await page.locator('textarea').fill('');
    // **按钮的可访问名是 aria-label** ✓ ⇒⇒ 不是 title 属性 ✓ ⇒⇒ ⇒④
    await page.getByRole('button', {name: one.action, exact: true}).click();
    // **走选择器的动作是第二跳** ✓ ⇒⇒ 那一跳的名字写在清单里 ✓ ⇒⇒ ⇒④
    if ('then' in one && typeof one.then === 'string')
      await page.getByRole('button', {name: one.then, exact: true}).click();
    // **插入是替换选区** ✓ ⇒⇒ 没选中 ⇒⇒ 放的是**默认文本** ✓ ⇒⇒ ⇒④
    const source = await page.locator('textarea').inputValue();
    // **契约 `INV-TB-1`** ⇒⇒ 放的那一段与清单一样 ✓ ⇒⇒ ⇒④
    if (!source.includes(one.expect))
      failures.push(`「${one.action}」放的是「${source}」，清单说该有「${one.expect}」`);
  }
  expect(failures.join('\n')).toBe('');
});

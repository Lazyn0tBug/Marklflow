import {test, expect} from './fixtures';
import {sourceEditor} from './editor';

/**
 * **应用自己的查找** ✓（CI-34 后新增 ✓）：底部单行查找条 ✓
 * ⇒⇒ 匹配在全文文本上枚举（无视虚拟滚动 ✓）⇒⇒ 跳转是导航命令 ✓
 * ⇒⇒ 选区变化经同步链带预览与大纲 ✓（`INV-SYNC-10` ✓）。
 */

const deepDoc = (): string =>
  '# 顶部\n\n' +
  Array.from({length: 80}, (_, i) => `段落 ${i}。`).join('\n\n') +
  '\n\n## 藏在深处\n\n结尾一段。';

/**
 * **查找条贴着 tab 条** ✓：宽度与 tab 条等宽（同一个 relative 包裹层 ✓）
 * ⇒⇒ 编辑视图显示时是编辑列宽 ✓；编辑视图隐藏时 tab 条挪到 panes 底部 ✓ ⇒⇒ 查找条跟过去 ✓
 * ⇒⇒ 一个挂载点、两种布局都是"当前视图的命令行" ✓。
 */
test('find bar spans the current column above the tab strip in both layouts', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('# 一份文档\n\n正文。\n');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');

  await page.keyboard.press('ControlOrMeta+f');
  const bar = page.getByRole('search');
  const tabs = page.getByRole('navigation', {name: '打开的文档'});
  await expect(bar).toBeVisible();
  await expect(tabs).toBeVisible();

  // **编辑视图显示** ✓：查找条与 tab 条等宽 ✓ 下沿正好是 tab 条上沿 ✓。
  const barBox = await bar.boundingBox();
  const tabsBox = await tabs.boundingBox();
  expect(barBox).not.toBeNull();
  expect(tabsBox).not.toBeNull();
  expect(Math.abs(barBox!.width - tabsBox!.width)).toBeLessThan(2);
  expect(Math.abs(barBox!.y + barBox!.height - tabsBox!.y)).toBeLessThan(2);

  // **编辑视图隐藏** ✓：tab 条（带着查找条）挪到 panes 底部 ⇒⇒ 依旧等宽、依旧贴着 ✓。
  await page.getByRole('button', {name: '编辑器'}).click();
  await expect(bar).toBeVisible();
  const hiddenBarBox = await bar.boundingBox();
  const hiddenTabsBox = await tabs.boundingBox();
  expect(hiddenBarBox).not.toBeNull();
  expect(hiddenTabsBox).not.toBeNull();
  expect(Math.abs(hiddenBarBox!.width - hiddenTabsBox!.width)).toBeLessThan(2);
  expect(Math.abs(hiddenBarBox!.y + hiddenBarBox!.height - hiddenTabsBox!.y)).toBeLessThan(2);
});

test('find bar jumps to the match and the preview follows', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill(deepDoc());
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');

  // **打开** ✓：Ctrl+F ⇒⇒ 底部查找条出现并聚焦 ✓。
  await page.keyboard.press('ControlOrMeta+f');
  const bar = page.getByRole('search');
  const input = page.getByRole('searchbox', {name: '查找'});
  await expect(bar).toBeVisible();
  await expect(input).toBeFocused();

  // **计数** ✓：唯一匹配 1/1 ✓。
  await input.fill('藏在深处');
  await expect(bar).toContainText('1/1');

  // **跳转** ✓：Enter ⇒⇒ 编辑器视口落到匹配附近 ✓。
  const before = await editor.lineAt(0);
  await page.keyboard.press('Enter');
  await expect.poll(async () => editor.lineAt(0), {timeout: 5000}).toBeGreaterThan(before + 40);

  // **同步链带过去** ✓：预览滚出非零位移 ✓（INV-SYNC-10：导航是命令 ✓）。
  const preview = page.locator('[data-view=html] > .mf-view');
  await expect.poll(() => preview.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);

  // **预览侧高亮** ✓：CSS Highlight 注册表里 mf-find 有范围 ✓（零 DOM 变更的载体 ✓）。
  await expect
    .poll(() =>
      page.evaluate(() => {
        const highlight = (
          CSS as unknown as {highlights: Map<string, {size: number}>}
        ).highlights.get('mf-find');
        return highlight ? highlight.size : 0;
      }),
    )
    .toBeGreaterThan(0);

  // **关闭与归还** ✓：Esc ⇒⇒ 查找条消失 ✓ 预览高亮跟着退场 ✓。
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (CSS as unknown as {highlights: Map<string, unknown>}).highlights.has('mf-find'),
      ),
    )
    .toBe(false);
});

test('find counts every case variant and wraps around with Enter', async ({page}) => {
  await page.goto('/');
  const editor = sourceEditor(page);
  await editor.expectVisible();
  await editor.fill('one End two end three END four');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');

  await page.keyboard.press('ControlOrMeta+f');
  const bar = page.getByRole('search');
  await expect(bar).toBeVisible();
  await page.getByRole('searchbox', {name: '查找'}).fill('end');
  // **大小写不敏感** ✓：三个变体都算 ✓；新查询自动落在第一个 ✓。
  await expect(bar).toContainText('1/3');

  // **开着再按 Ctrl+F ⇒⇒ 只翻开关** ✓：已输入的查询与大小写开关原样保留 ✓
  //（不走渲染期闭包的旧快照 ⇒⇒ 那曾把查询与开关一起清掉 ✓）。
  // 按钮的 aria-label 表达**当前状态** ✓：关着时叫"区分大小写：关" ✓。
  await page.getByRole('button', {name: '区分大小写：关'}).click();
  const caseToggleOn = page.getByRole('button', {name: '区分大小写：开'});
  await expect(caseToggleOn).toBeVisible();
  // **保留的是完整会话** ✓：区分大小写后只剩一个 end ✓。
  await expect(bar).toContainText('1/1');
  await page.keyboard.press('ControlOrMeta+f');
  await expect(page.getByRole('searchbox', {name: '查找'})).toHaveValue('end');
  await expect(caseToggleOn).toBeVisible();
  // **拨回去** ✓：后面的回绕段用大小写不敏感的三个变体 ✓。
  await caseToggleOn.click();
  await expect(bar).toContainText('1/3');
  // **焦点还给输入框** ✓：点击开关后焦点在按钮上 ✓
  // ⇒⇒ 不还焦点，Enter 会被按钮当成再次开关而不是跳转 ✓。
  await page.getByRole('searchbox', {name: '查找'}).focus();
  await expect(page.getByRole('searchbox', {name: '查找'})).toBeFocused();

  // **回绕** ✓：从第一个再 Enter 两次 ⇒⇒ 停在第三个 ✓ 再一次回到第一个 ✓。
  const counter = bar.locator('span[aria-live=polite]');
  await page.keyboard.press('Enter');
  await expect(counter).toHaveText('2/3');
  await page.keyboard.press('Enter');
  await expect(counter).toHaveText('3/3');
  await page.keyboard.press('Enter');
  await expect(counter).toHaveText('1/3');
});

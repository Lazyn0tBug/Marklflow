import {test, expect} from './fixtures';
/** 契约清单内联（2026-12-20 骨架 JSON 终态删除；规则正文见册A A1 工具栏插入动作节） */
const contract = {
  cases: [
    {
      action: '一级标题',
      expect: '# 一级标题',
    },
    {
      action: '二级标题',
      expect: '## 二级标题',
    },
    {
      action: '三级标题',
      expect: '### 三级标题',
    },
    {
      action: '粗体',
      expect: '**粗体文本**',
    },
    {
      action: '斜体',
      expect: '*斜体文本*',
    },
    {
      action: '删除线',
      expect: '~~删除线文本~~',
    },
    {
      action: '行内代码',
      expect: '`code`',
    },
    {
      action: '引用块',
      expect: '> 引用说明文字',
    },
    {
      action: '无序列表',
      expect: '- 列表项',
    },
    {
      action: '有序列表',
      expect: '1. 列表项',
    },
    {
      action: '任务清单',
      expect: '- [ ] 待办任务',
    },
    {
      action: '行内数学公式',
      expect: '$E = mc^2$',
    },
    {
      action: '独立数学公式块',
      expect: '$\n\\frac{d\\rho}{dt}',
    },
    {
      action: 'Mermaid 架构/时序图',
      expect: '```mermaid',
    },
    {
      action: 'Graphviz DOT 拓扑图',
      expect: '```dot',
    },
    {
      action: '插入超链接',
      expect: '[链接描述](https://example.com)',
    },
    {
      action: '分页符',
      expect: '---pagebreak---',
    },
    {
      action: '插入表格',
      then: '3×3 标准',
      expect: '| 表头 1 | 表头 2 | 表头 3 |',
    },
  ],
} as const;
import {sourceEditor} from './editor';

/**
 * **工具栏的插入动作** ✓ ⇒⇒
 *
 * **这一组量的是"用户点一下，源文变成什么样"** ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 那些动作**之前一个测试都没有** ⇒⇒⇒④
 *
 * **为什么重要** ⇒⇒ 工具栏是**用得最多的那批按钮** ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 点一下没反应、或者插错了一段 ⇒⇒ 用户立刻碰到 ⇒⇒⇒④
 *
 * **出处**：`册A A1 契约表（toolbar-insertions）` ✓ ⇒⇒⇒④
 */

test('INV-TB-2 a selected passage is wrapped instead of the default text', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  const editor = sourceEditor(page);
  await editor.fill('前面选中的后面');
  // **选中中间那三个字** ⇒⇒ 契约 `INV-TB-2` ⇒⇒ 放的是**选中的那段** ✓ ⇒⇒⇒④
  await editor.select(2, 5);
  await page.getByRole('button', {name: '斜体', exact: true}).click();
  expect(await editor.text()).toBe('前面*选中的*后面');
});

test('INV-TB-1 every toolbar insertion puts exactly the fragment the contract lists', async ({
  page,
}) => {
  const failures: string[] = [];
  // **一次进入，逐个清空** ⇒⇒ 每次重载要好几秒 ⇒⇒ 十几轮就超了时限 ⇒⇒⇒④
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  for (const one of contract.cases) {
    await sourceEditor(page).fill('');
    // **按钮的可访问名是 aria-label** ✓ ⇒⇒ 不是 title 属性 ✓ ⇒⇒⇒④
    await page.getByRole('button', {name: one.action, exact: true}).click();
    // **走选择器的动作是第二跳** ✓ ⇒⇒ 那一跳的名字写在清单里 ✓ ⇒⇒⇒④
    if ('then' in one && typeof one.then === 'string')
      await page.getByRole('button', {name: one.then, exact: true}).click();
    // **插入是替换选区** ✓ ⇒⇒ 没选中 ⇒⇒ 放的是**默认文本** ✓ ⇒⇒⇒④
    const source = await sourceEditor(page).text();
    // **契约 `INV-TB-1`** ⇒⇒ 放的那一段与清单一样 ✓ ⇒⇒⇒④
    if (!source.includes(one.expect))
      failures.push(`「${one.action}」放的是「${source}」，清单说该有「${one.expect}」`);
  }
  expect(failures.join('\n')).toBe('');
});

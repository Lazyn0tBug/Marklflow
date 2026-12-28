import {readFile} from 'node:fs/promises';
import {test, expect, type Page} from './fixtures';
import {sourceEditor} from './editor';

test.use({viewport: {width: 1440, height: 900}});

test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

async function ready(page: Page) {
  await page.goto('/');
  await sourceEditor(page).expectVisible();
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
}

test('renders CodeMirror 6 syntax highlighting for Markdown, math, frontmatter, directives and fenced code', async ({
  page,
}) => {
  await ready(page);
  const editor = sourceEditor(page);
  const doc = [
    '---',
    'title: 墨流端到端语法测试',
    '---',
    '',
    '# 标题与语法高亮',
    '',
    '包含 **粗体**、*斜体*、行内代码 `$not_math$` 与公式 $E = mc^2$。',
    '',
    '```ts',
    'const answer: number = 42;',
    'const literal = "$in_code$";',
    '```',
    '',
    '---pagebreak---',
    '',
    '第二页正文',
  ].join('\n');

  await editor.fill(doc);
  await editor.expectText(doc);

  await expect(editor.input.locator('.mf-cm-frontmatter').first()).toBeVisible();
  await expect(editor.input.locator('.mf-cm-inline-code', {hasText: '`$not_math$`'})).toHaveCount(
    1,
  );
  await expect(editor.input.locator('.mf-cm-math', {hasText: '$E = mc^2$'})).toHaveCount(1);
  // 行内代码与围栏代码块中的 `$` 不得被误判为数学公式
  await expect(editor.input.locator('.mf-cm-math', {hasText: '$not_math$'})).toHaveCount(0);
  await expect(editor.input.locator('.mf-cm-math', {hasText: '$in_code$'})).toHaveCount(0);
  await expect(editor.input.locator('.mf-cm-directive', {hasText: '---pagebreak---'})).toHaveCount(
    1,
  );
  // 标题与代码块均生成高亮 span（不退化为纯文本）
  const styledSpans = await editor.input.locator('.cm-line span[class]').count();
  expect(styledSpans).toBeGreaterThan(5);
});

test('decouples editor theme from workbench light/dark mode and persists across reload', async ({
  page,
}) => {
  await ready(page);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '工作台设置'});
  await expect(dialog).toBeVisible();

  // 将工作台切至浅色，同时将编辑区切至独立深色主题「深海夜蓝」
  await page.getByLabel('工作界面外观').selectOption('light');
  await page.getByRole('button', {name: /深海夜蓝/}).click();
  await expect(dialog.locator('[data-editor-theme-preview]')).toHaveAttribute(
    'data-editor-theme-preview',
    'obsidian-night',
  );
  await page.keyboard.press('Escape');

  const checkThemeState = async () =>
    page.evaluate(() => ({
      workbenchScheme: document.documentElement.dataset.colorScheme,
      editorTheme: document.documentElement.dataset.editorTheme,
      editorScheme: document.documentElement.dataset.editorColorScheme,
      editorBg: document.documentElement.style.getPropertyValue('--mf-editor-bg').trim(),
      syntaxHeading: document.documentElement.style.getPropertyValue('--mf-syntax-heading').trim(),
    }));

  const applied = await checkThemeState();
  expect(applied.workbenchScheme).toBe('light');
  expect(applied.editorTheme).toBe('obsidian-night');
  expect(applied.editorScheme).toBe('dark');
  expect(applied.editorBg).toBe('#0f172a');
  expect(applied.syntaxHeading).not.toBe('');

  await page.reload();
  await sourceEditor(page).expectVisible();
  expect(await checkThemeState()).toEqual(applied);
});

test('supports custom editor color overrides, live WCAG AA contrast alerts, persistence and reset', async ({
  page,
}) => {
  await ready(page);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '工作台设置'});
  await expect(dialog).toBeVisible();

  await page.getByRole('button', {name: /深海夜蓝/}).click();
  await page.getByRole('button', {name: '自定义配色微调', exact: true}).click();

  // 在深色画布 #0f172a 上把正文墨色改成极低对比度的 #1f1f1f，应立即弹出 WCAG AA 警告
  const inkInput = page.getByLabel('编辑区正文墨色');
  // **原生取色器不吃 fill** ✓：value 要经**原生 setter** 连着 input 事件发 ✓
  // （React 的值追踪器会把直接赋值去重 ✓ 绕过它受控链才收到 ✓）
  await inkInput.evaluate((el, hex) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, hex);
    input.dispatchEvent(new Event('input', {bubbles: true}));
    input.dispatchEvent(new Event('change', {bubbles: true}));
  }, '#1f1f1f');
  await expect(dialog.getByRole('alert')).toContainText('对比度提醒');
  await expect(dialog.getByRole('button', {name: '恢复预设默认', exact: true})).toBeVisible();

  expect(
    await page.evaluate(() =>
      document.documentElement.style.getPropertyValue('--mf-editor-ink').trim(),
    ),
  ).toBe('#1f1f1f');

  // 刷新后自定义覆盖仍保持生效
  await page.keyboard.press('Escape');
  await page.reload();
  await sourceEditor(page).expectVisible();
  expect(
    await page.evaluate(() =>
      document.documentElement.style.getPropertyValue('--mf-editor-ink').trim(),
    ),
  ).toBe('#1f1f1f');

  // 一键恢复预设默认后，警告消失且墨色回退至预设值
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await page.getByRole('button', {name: '恢复预设默认', exact: true}).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      document.documentElement.style.getPropertyValue('--mf-editor-ink').trim(),
    ),
  ).not.toBe('#1f1f1f');
});

test('applies three-domain typography settings, persists across reload and propagates document fonts into exported HTML', async ({
  page,
}) => {
  await ready(page);
  const editor = sourceEditor(page);
  await editor.fill('# 字体导出检验\n\n正文段落与 `inlineCode()` 示例。');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');

  await page.getByRole('button', {name: '设置', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '工作台设置'});
  await expect(dialog).toBeVisible();

  // 1) 工作台界面字体与缩放
  await page.getByLabel('工作台界面字体').selectOption('cjk-clean');
  await page.getByRole('button', {name: '宽松 (106%)', exact: true}).click();

  // 2) 编辑区字体、字号与行高
  await page.getByLabel('编辑区字体').selectOption('cascadia-code');
  await page.getByLabel('编辑区字号').fill('18');
  await page.getByLabel('编辑区行高').fill('1.9');

  // 3) 文档呈现逻辑字体槽映射
  await page.getByLabel('无衬线字体槽').selectOption('doc-sans-noto');
  await page.getByLabel('等宽字体槽').selectOption('doc-mono-jetbrains');
  await page.keyboard.press('Escape');

  const readTypographyVars = async () =>
    page.evaluate(() => ({
      uiFont: document.documentElement.style.getPropertyValue('--mf-ui-font').trim(),
      uiScale: document.documentElement.style.getPropertyValue('--mf-ui-scale').trim(),
      editorFont: document.documentElement.style.getPropertyValue('--mf-editor-font').trim(),
      codeSize: document.documentElement.style.getPropertyValue('--mf-code-size').trim(),
      editorLineHeight: document.documentElement.style
        .getPropertyValue('--mf-editor-line-height')
        .trim(),
      docSans: document.documentElement.style.getPropertyValue('--mf-doc-sans-font').trim(),
      docMono: document.documentElement.style.getPropertyValue('--mf-doc-mono-font').trim(),
    }));

  const applied = await readTypographyVars();
  expect(applied.uiFont).toContain('PingFang SC');
  expect(applied.uiScale).toBe('1.0625');
  expect(applied.editorFont).toContain('Cascadia Code');
  expect(applied.codeSize).toBe('1.125rem');
  expect(applied.editorLineHeight).toBe('1.9');
  expect(applied.docSans).toContain('Noto Sans CJK SC');
  expect(applied.docMono).toContain('JetBrains Mono');

  // 刷新后三域字体配置完整保留
  await page.reload();
  await sourceEditor(page).expectVisible();
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
  expect(await readTypographyVars()).toEqual(applied);

  // 单文件 HTML 导出应携带已配置的文档无衬线与等宽字体栈
  await page.getByRole('button', {name: '导出', exact: true}).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const download = await downloadPromise;
  const html = await readFile((await download.path())!, 'utf8');
  expect(html).toContain('Noto Sans CJK SC');
  expect(html).toContain('JetBrains Mono');
});

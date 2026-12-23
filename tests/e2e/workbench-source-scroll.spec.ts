import {test, expect, type Page} from './fixtures';
import type {Locator} from '@playwright/test';
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {sourceEditor, type SourceEditor} from './editor';
import {previewShows} from './preview';
test.use({viewport: {width: 1440, height: 960}});
const source = Array.from({length: 8}, (_, section) =>
  [
    '## Section ' + section,
    '',
    ...Array.from(
      {length: 14},
      (_, paragraph) =>
        'Paragraph ' +
        section +
        '_' +
        paragraph +
        ' ' +
        '中文与 semantic source mapping content. '.repeat((paragraph % 3) + 2) +
        '\n',
    ),
    ...(section === 3
      ? [
          '```ts',
          ...Array.from({length: 65}, (_, line) => 'const value' + line + ' = ' + line + ';'),
          '```',
          '',
        ]
      : []),
  ].join('\n'),
).join('\n');
const lineOf = (text: string) => source.split('\n').findIndex((line) => line.startsWith(text)) + 1;
async function ready(page: Page) {
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
}
async function boot(page: Page) {
  await page.goto('/');
  await ready(page);
  await sourceEditor(page).fill(source);
  // **等的是内容身份，不是那个 ready 旗** ✓ ⇒⇒ 尾沿防抖期间旧产物仍标 ready ✓ ⇒⇒⇒④
  await previewShows(page, source);
  await page.getByRole('button', {name: /^大纲 \(/}).click();
}
/**
 * **等排布落定** ✓ ⇒⇒ 两帧之后行号列的高度才是真的 ✓ ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ 面板宽度一变 ⇒⇒ 软换行重排 ⇒⇒ 行号列的高度在**下一次布局**才更新 ⇒⇒⇒④
 * ⇒⇒ 量到旧行高 ⇒⇒ 滚到错的地方 ⇒⇒ 编辑器的还原再把它拉回来 ⇒⇒⇒④
 */
async function settledRowTop(row: Locator): Promise<number> {
  return row.evaluate(async (el: HTMLElement) => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
    );
    return el.getBoundingClientRect().top;
  });
}
async function editorAt(page: Page, line: number) {
  const editor = sourceEditor(page),
    row = page.locator('[data-view=editor] [data-line-numbers] > div').nth(line - 1);
  await editor.input.dispatchEvent('pointerdown');
  await editor.input.evaluate(
    (el: HTMLTextAreaElement, rowTop) => {
      el.scrollTop = Math.max(0, el.scrollTop + rowTop - el.getBoundingClientRect().top);
    },
    await settledRowTop(row),
  );
  /*
   * **等这一次滚动被应用处理完** ✓ ⇒⇒ 行号列是滚动事件的镜子 ⇒⇒ 事件没到之前它停在上一帧 ⇒⇒⇒④
   * ⇒⇒ 不等 ⇒⇒ 读到的是旧位置 ⇒⇒ 后面比对的才是"有没有被动过" ⇒⇒⇒④
   */
  await expect.poll(async () => editorLine(page)).toBeCloseTo(line, 0);
}
async function previewAt(page: Page, line: number, markdown?: string) {
  // 前提：预览正在显示**这份内容**（比内容身份，不只看 ready 旗 ✓）。
  // 尾沿防抖期间预览还是上一份产物，state 仍标 ready ✓ ⇒⇒ 那时滚动落在旧内容上，
  // 应用无法把它映射成行（那一档的滚动会被丢弃），编辑器也就不会跟过来。
  // 身份默认取编辑器当前全文 ✓（调用方填的可能是 `source`，也可能是它的变体 ✓）；
  // 显式给 `markdown` 的那一条路给**编辑器面板不在页上**的形态用
  // ⇒⇒（七种 A4 组合会把编辑器收起来 ✓ ⇒⇒ 那时读不了编辑器 ✓）⇒⇒④
  await previewShows(page, markdown ?? (await sourceEditor(page).text()));
  const view = page.locator('[data-view=html] > .mf-view');
  await view.dispatchEvent('pointerdown');
  await view.evaluate(async (el: HTMLElement, line) => {
    const target = el.querySelector<HTMLElement>('[data-line="' + line + '"]');
    if (!target) throw new Error('Missing source node ' + line);
    // **等产物重排落定** ✓ ⇒⇒ 目标的像素才是现在的 ⇒⇒⇒④
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
    );
    // 目标放到**裁剪顶**（边框盒顶 + clientTop）：与应用的锚定目标同一点 ✓（固定上沿之下，2026-12-16）
    el.scrollTop +=
      target.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientTop;
  }, line);
}
async function editorLine(page: Page, ratio = 0) {
  return sourceEditor(page).input.evaluate((el: HTMLTextAreaElement, r: number) => {
    const gutter = el.parentElement!.querySelector<HTMLElement>('[data-line-numbers]')!,
      rows = [...gutter.children] as HTMLElement[],
      style = getComputedStyle(el);
    const viewTop =
      el.getBoundingClientRect().top +
      parseFloat(style.borderTopWidth || '0') +
      r * el.clientHeight;
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i]!.getBoundingClientRect();
      if (viewTop < rect.bottom || i === rows.length - 1)
        return i + 1 + Math.max(0, Math.min(1, (viewTop - rect.top) / (rect.height || 1)));
    }
    return 1;
  }, ratio);
}

test('synchronizes mapped paragraphs and long code, and highlights the editor center chapter', async ({
  page,
}) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(m.text()));
  await boot(page);
  const line = lineOf('Paragraph 4_5');
  await editorAt(page, line);
  // 参照点是**阅读面**（.mf-view），不是面板的第一个子元素：面板顶部现在有一条控件条 ✓（设计 §2 ✓）。
  await expect
    .poll(() =>
      page
        .locator('[data-view=html] p[data-line="' + line + '"]')
        .evaluate((el) =>
          Math.abs(
            el.getBoundingClientRect().top -
              (el.closest('.mf-view')!.getBoundingClientRect().top +
                el.closest('.mf-view')!.clientTop),
          ),
        ),
    )
    .toBeLessThan(3);
  await expect(page.locator('[aria-current=location]')).toHaveAttribute('title', /^Section 4 /);
  const codeLine = lineOf('```ts');
  await editorAt(page, codeLine + 25);
  /*
   * **共享坐标是块起始源行** ✓ ⇒⇒ 编辑器落在代码块里的第 25 行 ⇒⇒⇒④
   * ⇒⇒ 预览落在**含它的那一块**的开头 ⇒⇒ 代码块的开头就在视口顶 ⇒⇒⇒④
   * ⇒⇒ 这就是块级近似的代价（设计 §4.3.2「预览显示段落开头、编辑器显示段落中间」✓）⇒⇒⇒④
   */
  await expect
    .poll(() =>
      page
        .locator('.mf-code')
        .evaluate(
          (el) =>
            el.getBoundingClientRect().top -
            (el.closest('.mf-view')!.getBoundingClientRect().top +
              el.closest('.mf-view')!.clientTop),
        ),
    )
    .toBeLessThan(3);
  const reverse = lineOf('Paragraph 2_6');
  await previewAt(page, reverse);
  try {
    await expect.poll(async () => Math.abs((await editorLine(page)) - reverse)).toBeLessThan(1.1);
  } catch (error) {
    console.log('LOGS\n' + logs.slice(-25).join('\n'));
    throw error;
  }
  await page.getByRole('button', {name: '双向同步滚动：已开启', exact: true}).click();
  const before = await sourceEditor(page).input.evaluate((el) => el.scrollTop);
  await previewAt(page, lineOf('Paragraph 5_3'));
  await expect.poll(() => sourceEditor(page).input.evaluate((el) => el.scrollTop)).toBe(before);
});

test("the outline follows the preview's scroll", async ({page}) => {
  await boot(page);
  /*
   * **预览滚到哪儿 ⇒⇒ 大纲就强调哪一章** ✓ ⇒⇒（设计 §4.3.1 的表 ✓）⇒⇒⇒④
   *
   * 选第四章里的一段 ✓ ⇒⇒ 视口中心仍在第四章或跨到第五章 ✓ ⇒⇒ 断言稳 ✓ ⇒⇒⇒④
   */
  await previewAt(page, lineOf('Paragraph 4_0'));
  await expect(page.locator('[aria-current=location]')).toHaveAttribute('title', /^Section [45] /);
});

/**
 * **键盘在预览里翻页 ⇒⇒ 视口动了 ⇒⇒ 编辑器跟上** ✓ ⇒⇒⇒④
 *
 * **为什么单列一条** ⇒⇒ 滚轮那条路早就通 ⇒⇒ 键盘这条不通 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 差别不在"监控 scroll" ⇒⇒ scroll 事件照发 ⇒⇒⇒④**
 * ⇒⇒ **⇒⇒ 差别在落点 ⇒⇒** 点进预览时落点掉在 body 上 ⇒⇒ 门限按兜底把它记成编辑器 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 那次滚动不被准入（`not-the-input-view`）⇒⇒ 事实不改写 ⇒⇒ 编辑器不跟 ⇒⇒⇒④**
 *
 * **判据** ⇒⇒ 预览的视口确实动了（键盘这一条路）⇒⇒ 编辑器落到预览顶所落块的起始源行 ⇒⇒⇒④
 */
test('the keyboard moves the preview viewport and the editor follows', async ({page}) => {
  await boot(page);
  const view = page.locator('[data-view=html] > .mf-view');
  /*
   * **读者点进预览** ⇒⇒ 键盘的落点就在这一栏 ⇒⇒⇒④
   *
   * **为什么必须用点** ⇒⇒ 脚本聚焦落在预览身上，键盘也归预览 ⇒⇒⇒④
   * ⇒⇒ **⇒⇒ 而点进来时落点掉在 body 上 ⇒⇒ 键盘归了编辑器 ⇒⇒⇒④**
   * ⇒⇒ **⇒⇒ 那就是"点进预览按 PageDown，编辑器不跟"这条症状 ⇒⇒⇒④**
   */
  await view.click();
  /*
   * **先放到文档中间** ⇒⇒ 起始位置在中间 ⇒⇒ 往下翻有得翻 ⇒⇒⇒④
   *
   * **为什么要点完再放** ⇒⇒ 点会把这一栏滚到可见处 ⇒⇒ 起点不确定 ⇒⇒⇒④
   */
  await previewAt(page, lineOf('Paragraph 4_0'));
  const before = await view.evaluate((el) => el.scrollTop);
  await page.keyboard.press('PageDown');
  await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
  /*
   * **等这一下滚完** ⇒⇒ 浏览器的键盘滚动是带动画的 ⇒⇒ 视口一帧一帧地挪 ⇒⇒⇒④
   * ⇒⇒ **⇒⇒ 不等它落定 ⇒⇒ 量到的是半路 ⇒⇒ 编辑器落在半路那一块 ⇒⇒⇒④**
   */
  let previous = -1;
  await expect
    .poll(async () => {
      const now = await view.evaluate((el) => el.scrollTop);
      const settled = now === previous;
      previous = now;
      return settled;
    })
    .toBe(true);
  /*
   * **预览视口顶所落的那一块** ⇒⇒ 编辑器就该落在它的起始源行 ⇒⇒⇒④
   *
   * **怎么找** ⇒⇒ 顶在视口顶之上、又是最后一块的那一块 ⇒⇒⇒④
   * ⇒⇒ **⇒⇒ 顶不在视口顶之上（视口在文首之前）⇒⇒ 取最早的那一块 ⇒⇒⇒④**
   */
  const top = await view.evaluate((el) => {
    // **从裁剪顶量起** ✓（边框盒顶 + clientTop）⇒⇒ 与应用的锚定点同一点 ✓
    // ⇒⇒（`previewBlockAtTop` 的阈值是 `scrollTop + clientTop` ✓ ⇒⇒ 固定上沿之下，2026-12-16 ✓）
    // ⇒⇒ 差这 12px 条带 ⇒⇒ 键盘滚动把块边界落进条带时应用选的块晚一个
    // ⇒⇒ 这个夹具每块恰好 2 行 ⇒⇒ 恒定差 2 ✓ ⇒⇒④
    const viewTop = el.getBoundingClientRect().top + el.clientTop;
    let best: {line: number; top: number} | null = null;
    let earliest: {line: number; top: number} | null = null;
    for (const node of el.querySelectorAll<HTMLElement>('[data-line]')) {
      const rect = node.getBoundingClientRect(),
        line = Number(node.dataset.line);
      if (!Number.isInteger(line)) continue;
      if (!earliest || rect.top < earliest.top) earliest = {line, top: rect.top};
      if (rect.top <= viewTop && (!best || rect.top > best.top)) best = {line, top: rect.top};
    }
    return (best ?? earliest)?.line ?? null;
  });
  expect(top).not.toBeNull();
  await expect.poll(async () => Math.abs((await editorLine(page)) - Number(top))).toBeLessThan(1.1);
});

/**
 * **键盘在分页预览里翻页 ⇒⇒ 视口动了 ⇒⇒ 编辑器跟上** ✓ ⇒⇒⇒④
 *
 * **为什么单列一条** ⇒⇒ 分页那一栏是另一个滚动区 ⇒⇒ 另一处可聚焦 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 去掉它 ⇒⇒ 没有测试会红 ⇒⇒⇒④**
 */
test('the keyboard moves the paged preview viewport and the editor follows', async ({page}) => {
  await boot(page);
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
    {timeout: 60000},
  );
  const view = page.locator('[data-view=html] > .mf-view');
  /*
   * **读者点进分页预览** ⇒⇒ 键盘的落点就在这一栏 ⇒⇒⇒④
   */
  await view.click();
  await previewAt(page, lineOf('Paragraph 4_0'));
  const before = await view.evaluate((el) => el.scrollTop);
  await page.keyboard.press('PageDown');
  await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
  /*
   * **等这一下滚完** ⇒⇒ 浏览器的键盘滚动是带动画的 ⇒⇒ 视口一帧一帧地挪 ⇒⇒⇒④
   */
  let previous = -1;
  await expect
    .poll(async () => {
      const now = await view.evaluate((el) => el.scrollTop);
      const settled = now === previous;
      previous = now;
      return settled;
    })
    .toBe(true);
  const top = await view.evaluate((el) => {
    // **从裁剪顶量起** ✓（边框盒顶 + clientTop）⇒⇒ 与应用的锚定点同一点 ✓
    // ⇒⇒（`previewBlockAtTop` 的阈值是 `scrollTop + clientTop` ✓ ⇒⇒ 固定上沿之下，2026-12-16 ✓）
    // ⇒⇒ 差这 12px 条带 ⇒⇒ 键盘滚动把块边界落进条带时应用选的块晚一个
    // ⇒⇒ 这个夹具每块恰好 2 行 ⇒⇒ 恒定差 2 ✓ ⇒⇒④
    const viewTop = el.getBoundingClientRect().top + el.clientTop;
    let best: {line: number; top: number} | null = null;
    let earliest: {line: number; top: number} | null = null;
    for (const node of el.querySelectorAll<HTMLElement>('[data-line]')) {
      const rect = node.getBoundingClientRect(),
        line = Number(node.dataset.line);
      if (!Number.isInteger(line)) continue;
      if (!earliest || rect.top < earliest.top) earliest = {line, top: rect.top};
      if (rect.top <= viewTop && (!best || rect.top > best.top)) best = {line, top: rect.top};
    }
    return (best ?? earliest)?.line ?? null;
  });
  expect(top).not.toBeNull();
  await expect.poll(async () => Math.abs((await editorLine(page)) - Number(top))).toBeLessThan(1.1);
});

test('the outline follows the editor viewport centre, not its top', async ({page}) => {
  await boot(page);
  /*
   * **视口顶在第四章，中心在第五章** ✓ ⇒⇒ 两者的章节不同 ⇒⇒⇒④
   * ⇒⇒ 大纲的当前章节由**中心**判定 ⇒⇒ 它该是第五章 ⇒⇒⇒④
   * ⇒⇒ 若按顶判定 ⇒⇒ 会答成第四章 ⇒⇒⇒④
   */
  await editorAt(page, lineOf('Paragraph 4_12'));
  const section4 = lineOf('## Section 4'),
    section5 = lineOf('## Section 5');
  const top = await editorLine(page),
    centre = await editorLine(page, 0.5);
  // **前提** ⇒⇒ 顶在第四章，中心在第五章 ⇒⇒ 这一条才分得开 ⇒⇒⇒④
  expect(top).toBeGreaterThan(section4);
  expect(top).toBeLessThan(section5);
  expect(centre).toBeGreaterThanOrEqual(section5);
  await expect(page.locator('[aria-current=location]')).toHaveAttribute('title', /^Section 5 /);
  /*
   * **另一条路：读者动的是预览** ⇒⇒ 编辑器被链带过去 ⇒⇒⇒④
   * ⇒⇒ 大纲跟的仍是**编辑器中心** ⇒⇒ 仍是第五章 ⇒⇒⇒④
   * ⇒⇒ 先把编辑器挪开 ⇒⇒ 预览那一下才是真的移动 ⇒⇒⇒④
   */
  await editorAt(page, lineOf('Paragraph 1_0'));
  await previewAt(page, lineOf('Paragraph 4_12'));
  await expect.poll(async () => await editorLine(page)).toBeGreaterThan(section4);
  await expect(page.locator('[aria-current=location]')).toHaveAttribute('title', /^Section 5 /);
});

test("INV-PREVIEW-1 keeps the app's placement when the editor geometry changes in the same frame", async ({
  page,
  pageErrors,
  consoleErrors,
}) => {
  try {
    await boot(page);
  } catch (error) {
    expect(pageErrors, '页面错误').toEqual([]);
    expect(consoleErrors.join('\n'), '控制台错误').toBe('');
    throw error;
  }
  const line = lineOf('Paragraph 5_2');
  /*
   * **预览滚动 ⇒⇒ 应用把编辑器放到那一行 ⇒⇒ 同一拍里把编辑器的宽度改掉 ⇒⇒⇒④**
   *
   * **预览的滚动要先有输入** ⇒⇒ 输入视图是预览 ⇒⇒ 这一栏的视口变化算数 ⇒⇒⇒④（`INV-SYNC-7` ✓）
   * ⇒⇒ 不派输入直接写 scrollTop ⇒⇒ 那一栏不是输入视图 ⇒⇒ 不算数 ⇒⇒⇒④（U4(b) ✓）
   *
   * 几何在下一帧才变 ⇒⇒ 那时滚动事件还没派发 ⇒⇒ 编辑器只听得见"布局变了" ⇒⇒⇒④
   * ⇒⇒ 若事实没跟着应用这次放置走 ⇒⇒ 编辑器会按**旧事实**贴回去 ⇒⇒⇒④
   * ⇒⇒ **应用刚放下的位置被撤掉** ⇒⇒ 这一条就是钉它的 ⇒⇒⇒④
   */
  await page.evaluate((line) => {
    const view = document.querySelector<HTMLElement>('[data-view=html] > .mf-view');
    if (!view) throw new Error('Missing reading view');
    // **先派一次指针输入** ⇒⇒ 预览成为输入视图 ⇒⇒⇒④
    view.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    const target = view.querySelector<HTMLElement>('[data-line="' + line + '"]');
    if (!target) throw new Error('Missing source node ' + line);
    view.scrollTop += target.getBoundingClientRect().top - view.getBoundingClientRect().top;
    const editor = document.querySelector<HTMLTextAreaElement>('textarea');
    if (!editor) throw new Error('Missing editor');
    const frame = editor.parentElement!;
    frame.style.width = '520px';
    frame.style.flex = 'none';
    void editor.clientWidth;
  }, line);
  await expect.poll(async () => Math.abs((await editorLine(page)) - line)).toBeLessThan(1.1);
});

test("INV-PREVIEW-5 does not overwrite the user's preview scroll with the editor's own placement", async ({
  page,
}) => {
  await boot(page);
  const line = lineOf('Paragraph 4_3');
  /*
   * **同一拍里：编辑器先滚 ⇒⇒ 预览再滚 ⇒⇒ 两个滚动事件在同一帧到达 ⇒⇒⇒④**
   *
   * **编辑器的滚动没有输入** ⇒⇒ 它不是输入视图上的视口变化 ⇒⇒ 不算数 ⇒⇒⇒④（`INV-SYNC-7` ✓）
   * ⇒⇒ 应用不因此放置预览 ⇒⇒ 预览的滚动不会被抹掉 ⇒⇒⇒④
   *
   * **预览的滚动有输入** ⇒⇒ 预览是输入视图 ⇒⇒ 编辑器跟到那一块的开头 ⇒⇒⇒④
   */
  await page.evaluate((line) => {
    const editor = document.querySelector<HTMLTextAreaElement>('textarea');
    if (!editor) throw new Error('Missing editor');
    editor.scrollTop += 120;
    const view = document.querySelector<HTMLElement>('[data-view=html] > .mf-view');
    if (!view) throw new Error('Missing reading view');
    // **先派一次指针输入** ⇒⇒ 预览成为输入视图 ⇒⇒⇒④
    view.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    const target = view.querySelector<HTMLElement>('[data-line="' + line + '"]');
    if (!target) throw new Error('Missing source node ' + line);
    view.scrollTop += target.getBoundingClientRect().top - view.getBoundingClientRect().top;
  }, line);
  await expect.poll(async () => Math.abs((await editorLine(page)) - line)).toBeLessThan(1.1);
});

test('INV-PREVIEW-2 does not sync the position while the content is not synced, and aligns on the current state', async ({
  page,
}) => {
  await boot(page);
  // **把预览的渲染按住** ✓ ⇒⇒ 预览停在"更新中" ⇒⇒⇒④
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    let hold = true;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      const args = [message, options];
      if (hold) {
        hold = false;
        setTimeout(() => Reflect.apply(post, this, args), 1200);
      } else Reflect.apply(post, this, args);
    };
  });
  await sourceEditor(page).fill(source + '\nPENDING_END');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'pending');
  // **预览还在显示上一份内容** ✓ ⇒⇒ 两边不是同一份内容 ⇒⇒⇒④
  const before = await editorLine(page);
  const target = lineOf('Paragraph 4_5');
  await page.evaluate((line) => {
    const view = document.querySelector<HTMLElement>('[data-view=html] > .mf-view');
    if (!view) throw new Error('Missing reading view');
    const node = view.querySelector<HTMLElement>('[data-line="' + line + '"]');
    if (!node) throw new Error('Missing source node ' + line);
    view.scrollTop += node.getBoundingClientRect().top - view.getBoundingClientRect().top;
  }, target);
  // **内容没同步完 ⇒⇒ 不做位置同步** ✓ ⇒⇒ 编辑器不动 ⇒⇒⇒④
  await expect.poll(async () => await editorLine(page)).toBeCloseTo(before, 1);
  await previewShows(page, source + '\nPENDING_END');
  // **就绪后按当前状态重新对齐** ✓ ⇒⇒ 不追认 pending 那一下 ⇒⇒⇒④
  await expect.poll(async () => await editorLine(page)).toBeCloseTo(before, 1);
});

test('INV-PREVIEW-7 keeps the last viewable frame while the preview re-renders', async ({page}) => {
  await boot(page);
  // **把预览的渲染按住** ✓ ⇒⇒ 预览停在"更新中" ✓ ⇒⇒⇒④
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    let hold = true;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      const args = [message, options];
      if (hold) {
        hold = false;
        setTimeout(() => Reflect.apply(post, this, args), 1200);
      } else Reflect.apply(post, this, args);
    };
  });
  await sourceEditor(page).fill(source + '\nPENDING_END');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'pending');
  // **画面还在** ✓ ⇒⇒ 不留白 ✓ ⇒⇒（设计：预览重渲染优化 §2 V1 ✓）⇒⇒⇒④
  const chars = await page
    .locator('[data-render-state]')
    .evaluate((el) => (el.textContent ?? '').length);
  expect(chars).toBeGreaterThan(10000);
});

test('keeps an explicit wheel scroll made before a wrapped geometry refresh', async ({page}) => {
  await boot(page);
  const value = Array.from(
    {length: 100},
    (_, i) => 'line ' + i + ' ' + '中文🙂 unbroken'.repeat(32),
  ).join('\n');
  await sourceEditor(page).fill(value);
  await previewShows(page, value);
  const editor = sourceEditor(page),
    target = await editor.input.evaluate((el: HTMLTextAreaElement) => {
      el.scrollTop = 0;
      el.dispatchEvent(new Event('scroll'));
      const frame = el.parentElement!;
      frame.style.width = '520px';
      frame.style.flex = 'none';
      void el.clientWidth;
      const next = Math.min(640, el.scrollHeight - el.clientHeight);
      el.dispatchEvent(new WheelEvent('wheel', {bubbles: true, deltaY: 120}));
      el.scrollTop = next;
      el.dispatchEvent(new Event('scroll'));
      return next;
    });
  expect(target).toBeGreaterThan(100);
  await expect
    .poll(() =>
      editor.input.evaluate(
        (el: HTMLTextAreaElement, expected: number) => Math.abs(el.scrollTop - expected),
        target,
      ),
    )
    .toBeLessThan(1);
});

test('measures soft-wrapped logical rows against native textarea layout without changing source', async ({
  page,
}) => {
  await boot(page);
  const editor = sourceEditor(page);
  const value = [
    '中文🙂'.repeat(35) + ' https://' + 'segment'.repeat(30),
    "const tabbed = '\t\t" + 'x'.repeat(150) + "'",
    '',
    '尾行🙂'.repeat(35),
    '',
  ].join('\n');
  await editor.fill(value);
  await expect(editor.input).toHaveAttribute('wrap', 'soft');
  expect(await editor.text()).toBe(value);
  await expect
    .poll(async () =>
      editor.input.evaluate(
        (el) =>
          el.parentElement!.querySelector<HTMLElement>('[data-line-numbers]')!.children.length,
      ),
    )
    .toBe(5);
  const heights = await editor.input.evaluate((el: HTMLTextAreaElement) => {
    const gutter = el.parentElement!.querySelector<HTMLElement>('[data-line-numbers]')!,
      rows = [...gutter.children] as HTMLElement[],
      style = getComputedStyle(el),
      oracle = document.createElement('textarea');
    for (let i = 0; i < style.length; i++) {
      const key = style.item(i);
      oracle.style.setProperty(key, style.getPropertyValue(key), style.getPropertyPriority(key));
    }
    oracle.wrap = 'soft';
    oracle.style.position = 'fixed';
    oracle.style.left = '-100000px';
    oracle.style.top = '0';
    oracle.style.visibility = 'hidden';
    oracle.style.display = 'block';
    oracle.style.flex = 'none';
    oracle.style.boxSizing = 'border-box';
    oracle.style.width = el.getBoundingClientRect().width + 'px';
    oracle.style.height = '1px';
    oracle.style.minHeight = '0';
    oracle.style.maxHeight = 'none';
    oracle.style.overflowY = 'scroll';
    oracle.style.resize = 'none';
    document.body.append(oracle);
    const pads = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom),
      measured = el.value.split('\n').map((line) => {
        oracle.value = line || '\u200b';
        return oracle.scrollHeight - pads;
      });
    oracle.remove();
    return {
      measured,
      actual: rows.map((row) => row.getBoundingClientRect().height),
      total: gutter.scrollHeight - el.scrollHeight,
    };
  });
  expect(heights.measured).toHaveLength(5);
  expect(heights.actual).toHaveLength(5);
  for (let i = 0; i < 5; i++)
    expect(Math.abs(heights.actual[i]! - heights.measured[i]!)).toBeLessThanOrEqual(1);
  expect(heights.actual[0]!).toBeGreaterThan(24);
  expect(heights.actual[1]!).toBeGreaterThan(24);
  expect(heights.actual[2]).toBeCloseTo(24, 0);
  expect(heights.actual[4]).toBeCloseTo(24, 0);
  expect(Math.abs(heights.total)).toBeLessThanOrEqual(1);
  expect(await editor.text()).toBe(value);
});

test('records the large-document layer measurement without imposing a timing threshold', async ({
  page,
}, info) => {
  await boot(page);
  const editor = sourceEditor(page),
    large = await readFile(resolve(process.cwd(), 'tests/fixtures/architecture/large.md'), 'utf8'),
    logicalLines = large.split('\n').length;
  await editor.input.evaluate((_el: HTMLTextAreaElement) => {
    const original = HTMLElement.prototype.getBoundingClientRect,
      state = {rows: 0, start: 0, end: 0};
    Object.defineProperty(window, '__e1MirrorMeasure', {configurable: true, value: state});
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      // **只数替身里逻辑行的读数** ⇒⇒ 每一遍测量每行读一次 ⇒⇒ M1 起替身常驻，被叫醒几次就量几遍 ⇒⇒⇒④
      if (this.parentElement?.hasAttribute('data-source-rows')) {
        if (state.rows === 0) state.start = performance.now();
        state.rows++;
        state.end = performance.now();
      }
      return original.call(this);
    };
  });
  await editor.fill(large);
  await previewShows(page, large);
  expect(await editor.text()).toBe(large);
  const metrics = await page.evaluate(() => ({
    ...(window as unknown as {__e1MirrorMeasure: {rows: number; start: number; end: number}})
      .__e1MirrorMeasure,
    elapsedMs:
      (window as unknown as {__e1MirrorMeasure: {rows: number; start: number; end: number}})
        .__e1MirrorMeasure.end -
      (window as unknown as {__e1MirrorMeasure: {rows: number; start: number; end: number}})
        .__e1MirrorMeasure.start,
  }));
  // **每一遍都量全部逻辑行** ⇒⇒ 遍数只记录、不设上限（不加时间门槛，与原用例同）⇒⇒⇒④
  expect(metrics.rows).toBeGreaterThanOrEqual(logicalLines);
  expect(metrics.rows % logicalLines).toBe(0);
  expect(metrics.elapsedMs).toBeGreaterThanOrEqual(0);
  await writeFile(
    info.outputPath('e1-large-mirror-measurement.json'),
    JSON.stringify(
      {
        fixture: 'tests/fixtures/architecture/large.md',
        bytes: Buffer.byteLength(large),
        logicalLines,
        passes: metrics.rows / logicalLines,
        ...metrics,
      },
      null,
      2,
    ),
  );
});

test('persists the wrap preference and preserves source selection and undo across mode changes', async ({
  page,
}) => {
  await boot(page);
  const editor = sourceEditor(page);
  expect(await editor.input.getAttribute('wrap')).toBe('soft');
  await editor.input.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(12, 27));
  const selected = await editor.input.evaluate((el: HTMLTextAreaElement) => [
    el.selectionStart,
    el.selectionEnd,
  ]);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  const toggle = page.getByRole('checkbox', {name: '自动换行'});
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(editor.input).toHaveAttribute('wrap', 'off');
  expect(await editor.text()).toBe(source);
  expect(
    await editor.input.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual(selected);
  await page.reload();
  await ready(page);
  await expect(page.getByRole('textbox', {name: 'Markdown 编辑器'})).toHaveAttribute('wrap', 'off');
  const restored = sourceEditor(page),
    unbroken = 'unbroken'.repeat(120);
  await restored.fill(unbroken);
  expect(await restored.text()).toBe(unbroken);
  const horizontal = await restored.input.evaluate((el: HTMLTextAreaElement) => {
    el.scrollLeft = el.scrollWidth;
    return {left: el.scrollLeft, width: el.scrollWidth, client: el.clientWidth};
  });
  expect(horizontal.width).toBeGreaterThan(horizontal.client);
  expect(horizontal.left).toBeGreaterThan(0);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await page.getByRole('checkbox', {name: '自动换行'}).check();
  await expect(restored.input).toHaveAttribute('wrap', 'soft');
  await page.keyboard.press('Escape');
  await restored.fill(source);
  await restored.input.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });
  await restored.press('X');
  await restored.expectText(source + 'X');
  await restored.press('Control+z');
  await restored.expectText(source);
});

test('defers wrapped row measurement during IME composition and measures the committed value afterward', async ({
  page,
}) => {
  await boot(page);
  const editor = sourceEditor(page);
  const result = await editor.input.evaluate((el: HTMLTextAreaElement) => {
    const gutter = el.parentElement!.querySelector<HTMLElement>('[data-line-numbers]')!,
      first = gutter.children[0] as HTMLElement,
      initial = first.getBoundingClientRect().height,
      next = '🙂中文'.repeat(300) + '\n' + el.value;
    el.focus();
    el.dispatchEvent(new CompositionEvent('compositionstart', {bubbles: true, data: ''}));
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(el, next);
    el.dispatchEvent(
      new InputEvent('input', {bubbles: true, inputType: 'insertCompositionText', data: '🙂'}),
    );
    el.setSelectionRange(5, 5);
    return {initial, selection: [el.selectionStart, el.selectionEnd], value: el.value};
  });
  const composing = editor.input.locator('..').locator('[data-line-numbers] > div').first();
  await editor.expectText(result.value);
  await expect(composing).toHaveCSS('height', result.initial + 'px');
  const selection = await editor.input.evaluate((el: HTMLTextAreaElement) => [
    el.selectionStart,
    el.selectionEnd,
  ]);
  expect(selection).toEqual(result.selection);
  await editor.input.dispatchEvent('compositionend', {data: '🙂'});
  await expect
    .poll(() => composing.evaluate((el) => parseFloat(getComputedStyle(el).height)))
    .toBeGreaterThan(result.initial);
  expect(await editor.text()).toBe(result.value);
  expect(
    await editor.input.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]),
  ).toEqual(result.selection);
});

/**
 * **拖分隔条时不做位置同步** ✓ ⇒⇒ 拖动是一件正在进行的事 ⇒⇒ 应用知道 ⇒⇒⇒④
 *
 * **期间视口在变** ⇒⇒ 那不是读者的滚动 ⇒⇒ 拖完按当前状态对齐一次 ⇒⇒⇒④
 */
/**
 * **拖动时的位置** ✓ ⇒⇒ 闸门接上拖动 ⇒⇒ 期间不做位置同步 ⇒⇒ 拖完按当前状态对齐一次 ⇒⇒⇒④
 *
 * **这一条曾经读作"未修"** ✓ ⇒⇒ 查下来是**读数的问题** ⇒⇒⇒④
 * ⇒⇒ 拖动之前编辑器已经停在读者要的那一行（line 201）⇒⇒⇒④
 * ⇒⇒ 那一行的位置是应用自己写的（测试里 `editorAt` 直接写 scrollTop）⇒⇒⇒④
 * ⇒⇒ 断言取的"拖动前位置"却是在**滚动事件到达之前**读的 ⇒⇒ 行号列还停在上一帧 ⇒⇒⇒④
 * ⇒⇒ 于是比的是"上一帧的行"与"现在的行" ⇒⇒ 差 90 行 ⇒⇒⇒④
 * ⇒⇒ 现在 `editorAt` 等这一次滚动被处理完再返回 ⇒⇒ 读到的才是那一位读者 ⇒⇒⇒④
 */
test('the preview comes back aligned when it is shown again', async ({page}) => {
  await boot(page);
  const line = lineOf('Paragraph 4_5');
  await editorAt(page, line);
  /*
   * **藏起编辑器 ⇒⇒ 那一栏不在场 ⇒⇒ 事实不动 ⇒⇒⇒④**
   *
   * **为什么先藏编辑器** ⇒⇒ 编辑器在场的宽度变化会带出一次滚动 ⇒⇒ 那条路会把预览对齐掉 ⇒⇒⇒④
   * ⇒⇒ 藏起它 ⇒⇒ 只剩"预览可对齐"这一条路 ⇒⇒⇒④
   */
  await page.getByRole('button', {name: '编辑器', exact: true}).click();
  await expect(page.locator('[data-view=editor]')).toBeHidden();
  // **藏起再打开预览 ⇒⇒ 预览按事实落位 ⇒⇒⇒④（`INV-SYNC-18` ✓）
  await page.getByRole('button', {name: '预览', exact: true}).click();
  await expect(page.locator('[data-view=html]')).toBeHidden();
  await page.getByRole('button', {name: '预览', exact: true}).click();
  await expect
    .poll(() =>
      page
        .locator('[data-view=html] p[data-line="' + line + '"]')
        .evaluate((el) =>
          Math.abs(
            el.getBoundingClientRect().top -
              (el.closest('.mf-view')!.getBoundingClientRect().top +
                el.closest('.mf-view')!.clientTop),
          ),
        ),
    )
    .toBeLessThan(3);
});

test('the preview keeps its own place while the sync is off', async ({page}) => {
  await boot(page);
  await page.getByRole('button', {name: '双向同步滚动：已开启', exact: true}).click();
  await expect(page.getByRole('button', {name: '双向同步滚动：已暂停'})).toBeVisible();
  const view = page.locator('[data-view=html] > .mf-view');
  await previewAt(page, lineOf('Paragraph 4_3'));
  /*
   * **先存一次** ⇒⇒ 存档里那个像素是这时候的 ⇒⇒⇒④
   *
   * **为什么要先存一次** ⇒⇒ 存档值为 0 时压根不还原 ⇒⇒ 那样这条钉不住 ⇒⇒⇒④
   * ⇒⇒ 拖分隔条会存档 ⇒⇒ 面板开关也会（但它会把预览重建 ⇒⇒ 存档归零 ⇒⇒⇒④
   */
  const handle = page.getByRole('separator', {name: '调整编辑器与 HTML 视图宽度'});
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + 120, box!.y + box!.height / 2, {steps: 4});
  await page.mouse.up();
  /*
   * **再滚一段** ⇒⇒ 存档里那个像素已经旧了 ⇒⇒⇒④
   *
   * **为什么要有这一段** ⇒⇒ 只在离散时刻记 ⇒⇒ 存档与读者当前位置脱节 ⇒⇒⇒④
   */
  await view.evaluate((el: HTMLElement) => {
    el.scrollTop += 400;
  });
  const before = await view.evaluate((el: HTMLElement) => el.scrollTop);
  expect(before).toBeGreaterThan(0);
  /**
   * **改一个字** ⇒⇒ 产物换身份 ⇒⇒ 那个布局效果重跑 ⇒⇒⇒④（设计 §4.3.9 ✓）
   *
   * **同步关着 ⇒⇒ 预览保留自己的滚动位置** ⇒⇒ 不回旧存档 ⇒⇒⇒④
   */
  const edited = source + '\n改动';
  await sourceEditor(page).fill(edited);
  await previewShows(page, edited);
  await expect
    .poll(async () => await view.evaluate((el: HTMLElement) => el.scrollTop))
    .toBeCloseTo(before, 1);
});

/**
 * **U6b 的两条行为** ⇒⇒ 章节只来自事实、预览自己的位置只有一个写入点 ⇒⇒⇒④
 */
test('the outline does not point at the first heading while the reader is above it', async ({
  page,
}) => {
  await boot(page);
  /*
   * **文首是一段没有标题的文字** ⇒⇒ 第一个标题在下面 ⇒⇒⇒④
   *
   * **中心也在文首** ⇒⇒ 它之前没有标题 ⇒⇒ 没有章节 ⇒⇒⇒④（设计 §4.3.8 ✓）
   */
  const prefixed = '引言段落。\n'.repeat(200) + source;
  await sourceEditor(page).fill(prefixed);
  await previewShows(page, prefixed);
  /**
   * **回到文首** ⇒⇒ 读者的中心也在文首 ⇒⇒⇒④
   *
   * **为什么要有这一步** ⇒⇒ 换了内容 ⇒⇒ 编辑器的位置留着 ⇒⇒ 中心还在下面 ⇒⇒⇒④
   */
  await editorAt(page, 1);
  await expect(page.locator('[aria-current=location]')).toHaveCount(0);
});

test('the preview keeps its own place when the sync is turned off again', async ({page}) => {
  await boot(page);
  /*
   * **同步关着时读者在预览里滚** ⇒⇒ 自己的位置被记下 ⇒⇒⇒④
   */
  await page.getByRole('button', {name: '双向同步滚动：已开启', exact: true}).click();
  await previewAt(page, lineOf('Paragraph 2_3'));
  const own = await page.locator('[data-view=html] > .mf-view').evaluate((el) => el.scrollTop);
  expect(own).toBeGreaterThan(0);
  /**
   * **同步开着 ⇒⇒ 预览跟着编辑器** ⇒⇒ 它的位置不再由读者决定 ⇒⇒⇒④
   */
  await page.getByRole('button', {name: '双向同步滚动：已暂停', exact: true}).click();
  await editorAt(page, lineOf('Paragraph 4_5'));
  /**
   * **切面板** ⇒⇒ 那是离散时刻 ⇒⇒ 以前会在这里把预览自己的位置覆盖掉 ⇒⇒⇒④
   */
  await page.getByRole('button', {name: '预览', exact: true}).click();
  await page.getByRole('button', {name: '预览', exact: true}).click();
  /**
   * **再关同步** ⇒⇒ 预览回到自己的位置 ⇒⇒⇒④（设计 §4.3.9 ✓）
   */
  await page.getByRole('button', {name: '双向同步滚动：已开启', exact: true}).click();
  await expect
    .poll(
      async () => await page.locator('[data-view=html] > .mf-view').evaluate((el) => el.scrollTop),
    )
    .toBeCloseTo(own, 1);
});

test('a pane dragged to a new width does not look like the reader moved', async ({page}) => {
  await boot(page);
  const handle = page.getByRole('separator', {name: '调整编辑器与 HTML 视图宽度'});
  await editorAt(page, lineOf('Paragraph 4_5'));
  const before = await editorLine(page);
  /*
   * **真的拖一次分隔条** ⇒⇒ 宽度连续变 ⇒⇒ 内容连续重排 ⇒⇒⇒④
   * ⇒⇒ 浏览器每一次都挪滚动位置 ⇒⇒ 那不是读者滚动 ⇒⇒ 编辑器不动 ⇒⇒⇒④
   * ⇒⇒ 断言的是**行** ⇒⇒ 像素随宽度变是正常的 ⇒⇒⇒④
   */
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + 120, box!.y + box!.height / 2, {steps: 8});
  await page.mouse.up();
  await page.waitForTimeout(400);
  await expect.poll(async () => editorLine(page)).toBeCloseTo(before, 1);
});

test('a pane whose width changes does not look like the reader moved', async ({page}) => {
  await boot(page);
  const editor = sourceEditor(page);
  await editorAt(page, lineOf('Paragraph 4_5'));
  const before = await editor.input.evaluate((el: HTMLTextAreaElement) => el.scrollTop);
  /*
   * **预览那一栏变窄** ⇒⇒ 内容重排 ⇒⇒ 浏览器挪动滚动位置 ⇒⇒⇒④
   * ⇒⇒ 那是版面造成的 ⇒⇒ 不是读者滚动 ⇒⇒ 编辑器不动 ⇒⇒⇒④
   */
  await page.evaluate(() => {
    const view = document.querySelector<HTMLElement>('[data-view=html] > .mf-view');
    if (!view) throw new Error('Missing reading view');
    view.style.width = '520px';
  });
  await page.waitForTimeout(400);
  await expect
    .poll(async () => editor.input.evaluate((el: HTMLTextAreaElement) => el.scrollTop))
    .toBe(before);
});

test('ignores a scroll made while the editor is composing, and says so', async ({page}) => {
  await boot(page);
  const editor = sourceEditor(page);
  const before = await editor.input.evaluate((el: HTMLTextAreaElement) => el.scrollTop);
  /*
   * **合成期间滚动 ⇒⇒ 位置同步不放行** ✓ ⇒⇒ 输入的那一下更重要 ✓ ⇒⇒⇒④
   * ⇒⇒ 丢弃要说一声 ⇒⇒ 用户看得见位置没动 ⇒⇒⇒④
   */
  await editor.input.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.dispatchEvent(new CompositionEvent('compositionstart', {bubbles: true, data: ''}));
  });
  await previewAt(page, lineOf('Paragraph 2_6'));
  /*
   * **告知变成打断** ✓ ⇒⇒ 并发输入弹对话框 ⇒⇒ 不再是一句通知 ⇒⇒⇒④（总体设计 §4.3.1 ✓）
   */
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('一次只能进行一个操作');
  await expect
    .poll(async () => editor.input.evaluate((el: HTMLTextAreaElement) => el.scrollTop))
    .toBe(before);
});

test('keeps the wrap setting clear and operable in desktop and narrow settings dialogs', async ({
  page,
}, info) => {
  await boot(page);
  const button = page.getByRole('button', {name: '设置', exact: true}),
    dialog = page.getByRole('dialog'),
    toggle = page.getByRole('checkbox', {name: '自动换行'});
  await button.click();
  await expect(dialog).toBeVisible();
  await expect(toggle).toBeChecked();
  await expect(
    page.getByText('仅调整编辑器显示，不改变正文换行。关闭后可水平滚动。'),
  ).toBeVisible();
  await page.screenshot({path: info.outputPath('e1-settings-desktop.png')});
  await page.setViewportSize({width: 390, height: 844});
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await expect(toggle).toBeVisible();
  await page.screenshot({path: info.outputPath('e1-settings-narrow.png')});
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(button).toBeFocused();
});

test('restores semantic locations through A4 mode and cached Tab switches', async ({
  page,
}, info) => {
  await boot(page);
  await page.locator('button[title^="Section 3 (第"]').click();
  const line = lineOf('## Section 3');
  await expect.poll(async () => Math.abs((await editorLine(page)) - line)).toBeLessThan(1.1);
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
    {timeout: 60000},
  );
  await page.locator('button[title^="Section 4 (第"]').click();
  const target = lineOf('## Section 4');
  await expect.poll(async () => Math.abs((await editorLine(page)) - target)).toBeLessThan(1.1);
  await expect
    .poll(() =>
      page
        .locator('[data-view=html] [data-heading-id][data-line="' + target + '"]')
        .first()
        .evaluate((el) =>
          Math.abs(
            el.getBoundingClientRect().top -
              (el.closest('.mf-view')!.getBoundingClientRect().top +
                el.closest('.mf-view')!.clientTop),
          ),
        ),
    )
    .toBeLessThan(3);
  await previewAt(page, lineOf('Paragraph 2_6'));
  await expect
    .poll(async () => Math.abs((await editorLine(page)) - lineOf('Paragraph 2_6')))
    .toBeLessThan(1.1);
  const reference = await page
    .locator('[data-preview-reference]')
    .getAttribute('data-preview-reference');
  const top = await page.locator('[data-view=html] > .mf-view').evaluate((el) => el.scrollTop);
  await page.getByRole('button', {name: '文档 (', exact: false}).click();
  await page.getByRole('button', {name: '新建文档', exact: true}).click();
  await ready(page);
  await page.getByRole('tab').first().click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
  );
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(reference);
  await expect
    .poll(() =>
      page
        .locator('[data-view=html] > .mf-view')
        .evaluate((el, top) => Math.abs(el.scrollTop - top), top),
    )
    .toBeLessThan(3);
  await page.screenshot({path: info.outputPath('a4-source-sync.png')});
});

test('keeps sync when restoring hidden panes, width dialogs and all seven A4 pane combinations', async ({
  page,
}, info) => {
  await boot(page);
  await page.getByRole('button', {name: '预览', exact: true}).click();
  await editorAt(page, lineOf('Paragraph 4_5'));
  await page.getByRole('button', {name: '预览', exact: true}).click();
  await expect
    .poll(() =>
      page
        .locator('[data-view=html] p[data-line="' + lineOf('Paragraph 4_5') + '"]')
        .evaluate((el) =>
          Math.abs(
            el.getBoundingClientRect().top -
              (el.closest('.mf-view')!.getBoundingClientRect().top +
                el.closest('.mf-view')!.clientTop),
          ),
        ),
    )
    .toBeLessThan(3);
  await page.getByRole('button', {name: '编辑器', exact: true}).click();
  // **编辑器刚被收起** ✓ ⇒⇒ 读不了它的全文做身份 ✓ ⇒⇒ 显式给这份 md ✓ ⇒⇒④
  await previewAt(page, lineOf('Paragraph 2_6'), source);
  await page.getByRole('button', {name: '编辑器', exact: true}).click();
  await expect
    .poll(async () => Math.abs((await editorLine(page)) - lineOf('Paragraph 2_6')))
    .toBeLessThan(1.1);
  const reference = await page
    .locator('[data-preview-reference]')
    .getAttribute('data-preview-reference');
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await expect(page.getByLabel('编辑器与 HTML 内容最大宽度')).toHaveValue('1024');
  await page.getByLabel('编辑器与 HTML 内容最大宽度').selectOption('800');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.locator('.mf-document-shell')).toHaveCSS('max-width', '800px');
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(reference);
  await expect(sourceEditor(page).input.locator('..')).toHaveCSS('max-width', '800px');
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await page.getByLabel('编辑器与 HTML 内容最大宽度').selectOption('full');
  await page.keyboard.press('Escape');
  await expect(page.locator('.mf-document-shell')).toHaveCSS('max-width', '100%');
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(reference);
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
    {timeout: 60000},
  );
  const a4 = await page.locator('[data-preview-reference]').getAttribute('data-preview-reference');
  const controls = [
    page.getByRole('button', {name: '大纲', exact: true}),
    page.getByRole('button', {name: '编辑器', exact: true}),
    page.getByRole('button', {name: '预览', exact: true}),
  ];
  for (let mask = 1; mask < 8; mask++) {
    for (const control of controls)
      if ((await control.getAttribute('aria-pressed')) === 'false') await control.click();
    for (const [i, control] of controls.entries()) if (!(mask & (1 << i))) await control.click();
    for (const [i, control] of controls.entries()) {
      await expect(control).toHaveAttribute('aria-pressed', String(Boolean(mask & (1 << i))));
      if (mask === 1 << i) await expect(control).toBeDisabled();
    }
  }
  await expect(page.locator('[data-preview-reference]')).toHaveAttribute(
    'data-preview-reference',
    a4!,
  );
  // 宽度 800：**仍在并排契约之内** ✓ ⇒⇒ 窄屏（< 728px）一次只显示一个视图的契约另由
  // workbench-split.spec.ts 的窄屏用例覆盖 ✓（设计 §6 ✓）。
  await page.setViewportSize({width: 800, height: 900});
  for (const name of ['outline', 'editor', 'html'])
    await expect(page.locator('[data-view=' + name + ']')).toBeVisible();
  expect(
    await page.locator('[data-workbench]').evaluate((el) => el.scrollWidth > el.clientWidth),
  ).toBe(true);
  const workbench = page.locator('[data-workbench]');
  await workbench.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  const horizontal = await workbench.evaluate((el) => el.scrollLeft);
  await editorAt(page, lineOf('Paragraph 5_3'));
  await expect(page.locator('[aria-current=location]')).toHaveAttribute('title', /^Section 5 /);
  await page.waitForTimeout(150);
  expect(await workbench.evaluate((el) => el.scrollLeft)).toBe(horizontal);
  await page.screenshot({path: info.outputPath('a4-three-panes-narrow.png')});
});

test('applies an outline jump selected while the replacement artifact is pending', async ({
  page,
}) => {
  await boot(page);
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    let hold = true;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      const args = [message, options];
      if (hold) {
        hold = false;
        setTimeout(() => Reflect.apply(post, this, args), 1200);
      } else Reflect.apply(post, this, args);
    };
  });
  await sourceEditor(page).fill(source + '\nPENDING_END');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'pending');
  await page.locator('button[title^="Section 4 (第"]').click();
  await previewShows(page, source + '\nPENDING_END');
  const line = lineOf('## Section 4');
  await expect
    .poll(() =>
      page
        .locator('[data-view=html] [data-line="' + line + '"]')
        .first()
        .evaluate((el) =>
          Math.abs(
            el.getBoundingClientRect().top -
              (el.closest('.mf-view')!.getBoundingClientRect().top +
                el.closest('.mf-view')!.clientTop),
          ),
        ),
    )
    .toBeLessThan(3);
  const noHeadings = Array.from(
    {length: 80},
    (_, i) => 'No heading paragraph ' + i + ' 内容\n',
  ).join('\n');
  await sourceEditor(page).fill(noHeadings);
  await previewShows(page, noHeadings);
  await expect(page.locator('[aria-current=location]')).toHaveCount(0);
  await editorAt(page, 70);
  await expect
    .poll(() => page.locator('[data-view=html] > .mf-view').evaluate((el) => el.scrollTop))
    .toBeGreaterThan(500);
});

/**
 * **U4 判别用例** ✓ ⇒⇒ 在**旧代码**上跑一遍记红绿 ⇒⇒ 计划 §六 U4、§九 判别表 ✓ ⇒⇒⇒④
 *
 * **它们测的是新规则** ⇒⇒ 旧代码按旧前提 ⇒⇒ 预期红 ⇒⇒⇒④
 * ⇒⇒ 预期红而实际绿的 ⇒⇒ 用例没有判别力 ⇒⇒ 改用例 ⇒⇒ 不进 U5 ⇒⇒⇒④
 */

/** **预览视口顶所在的那一块** ✓ ⇒⇒ 只取叶子块（与应用的块表同一条规则）⇒⇒⇒④ */
async function previewTopBlock(page: Page) {
  return page.locator('[data-view=html] > .mf-view').evaluate((view: HTMLElement) => {
    const top = view.getBoundingClientRect().top;
    for (const el of view.querySelectorAll<HTMLElement>('[data-line]')) {
      if (el.querySelector('[data-line]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom > top + 1) return Number(el.dataset.line);
    }
    return null;
  });
}

/** **预览那一块覆盖到哪一行** ✓ ⇒⇒⇒④ */
async function previewTopBlockEnd(page: Page) {
  return page.locator('[data-view=html] > .mf-view').evaluate((view: HTMLElement) => {
    const top = view.getBoundingClientRect().top;
    for (const el of view.querySelectorAll<HTMLElement>('[data-line]')) {
      if (el.querySelector('[data-line]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom > top + 1) return Number(el.dataset.sourceEnd ?? el.dataset.line);
    }
    return null;
  });
}

/** **编辑器视口中心落在第几行** ✓ ⇒⇒ 与大纲判章节的参照点同一个 ⇒⇒⇒④ */
async function editorCentreLine(page: Page) {
  return sourceEditor(page).input.evaluate((el: HTMLTextAreaElement) => {
    const gutter = el.parentElement!.querySelector<HTMLElement>('[data-line-numbers]')!,
      rows = [...gutter.children] as HTMLElement[];
    const centre = el.getBoundingClientRect().top + el.clientHeight / 2;
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i]!.getBoundingClientRect();
      if (centre < rect.bottom || i === rows.length - 1) return i + 1;
    }
    return 1;
  });
}

/** **把某一行放到编辑器视口的中心** ✓ ⇒⇒ 行号列量行盒的位置 ⇒⇒⇒④ */
async function centreAt(page: Page, line: number) {
  const editor = sourceEditor(page);
  await editor.input.dispatchEvent('pointerdown');
  await editor.input.evaluate((el: HTMLTextAreaElement, index) => {
    const rows = [...el.parentElement!.querySelectorAll<HTMLElement>('[data-line-numbers] > div')];
    const row = rows[index - 1];
    if (!row) throw new Error('Missing gutter row ' + index);
    const rect = row.getBoundingClientRect();
    const centre = el.getBoundingClientRect().top + el.clientHeight / 2;
    el.scrollTop += rect.top + rect.height / 2 - centre;
  }, line);
  await expect
    .poll(async () => Math.abs((await editorCentreLine(page)) - line))
    .toBeLessThanOrEqual(1);
}

/** **大纲里各章的标题与行号（应用自己的行号）** ✓ ⇒⇒ 章节边界以它为准 ⇒⇒⇒④ */
async function outlineChapters(page: Page) {
  const titles = await page
    .locator('button[title]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('title') ?? ''));
  return titles
    .map((title) => {
      const matched = /^(.*) \(第 (\d+) 行\)$/.exec(title);
      return matched ? {text: matched[1]!, line: Number(matched[2])} : null;
    })
    .filter((entry): entry is {text: string; line: number} => entry !== null);
}

/** **某一行属于哪一章** ✓ ⇒⇒ 章节边界取自大纲 ⇒⇒⇒④ */
function chapterAt(line: number, chapters: readonly {text: string; line: number}[]): string {
  let chapter = '';
  for (const entry of chapters) if (entry.line <= line) chapter = entry.text;
  return chapter;
}

/** **大纲当前章节的标题** ✓ ⇒⇒⇒④ */
async function outlineChapter(page: Page) {
  return (await page.locator('[aria-current=location]').getAttribute('title')) ?? '';
}

test('U4(a) a width change keeps both panes on the same source lines', async ({page}) => {
  // **面板要宽过宽度上限** ⇒⇒ 改宽度上限才真的改到排布 ⇒⇒⇒④
  await page.setViewportSize({width: 2000, height: 960});
  await boot(page);
  await editorAt(page, lineOf('Paragraph 4_5'));
  const editorBefore = await editorLine(page),
    previewBefore = await previewTopBlock(page);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await page.getByLabel('编辑器与 HTML 内容最大宽度').selectOption('800');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await expect.poll(async () => await editorLine(page)).toBeCloseTo(editorBefore, 1);
  expect(await previewTopBlock(page)).toBe(previewBefore);
});

test('U4(b) a scroll the program wrote does not move the other pane', async ({page}) => {
  await boot(page);
  await editorAt(page, lineOf('Paragraph 4_5'));
  const before = await editorLine(page);
  // **不派任何输入** ⇒⇒ 直接写预览的滚动位置 ⇒⇒⇒④
  await page.evaluate(() => {
    const view = document.querySelector<HTMLElement>('[data-view=html] > .mf-view');
    if (!view) throw new Error('Missing reading view');
    view.scrollTop += 400;
  });
  await page.waitForTimeout(400);
  await expect.poll(async () => await editorLine(page)).toBeCloseTo(before, 1);
});

test('U4(c) scrolling the preview while a key is held interrupts the reader', async ({page}) => {
  await boot(page);
  const editor = sourceEditor(page),
    view = page.locator('[data-view=html] > .mf-view');
  await editor.click();
  // **按着一个非修饰键** ⇒⇒ 键盘那一路在进行 ⇒⇒⇒④
  await page.keyboard.down('ArrowDown');
  const box = await view.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.wheel(0, 200);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('一次只能进行一个操作');
  await page.keyboard.up('ArrowDown');
});

test('U4(d) clicking the outline while an IME composition is active interrupts the reader', async ({
  page,
}) => {
  await boot(page);
  const editor = sourceEditor(page);
  await editor.click();
  await editor.input.dispatchEvent('compositionstart');
  await page.getByRole('button', {name: 'Section 5', exact: true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('一次只能进行一个操作');
  await editor.input.dispatchEvent('compositionend');
});

test('U4(e) the outline chapter follows the editor centre when the viewport height changes', async ({
  page,
}) => {
  await boot(page);
  const chapters = await outlineChapters(page);
  const boundary = chapters.find((entry) => entry.text === 'Section 5')?.line;
  expect(boundary).toBeDefined();
  /*
   * **视口一矮 ⇒⇒ 中心上移 ⇒⇒ 落点会跨过章节边界** ⇒⇒⇒④
   * ⇒⇒ 上移多少行取决于行高与视口 ⇒⇒ 先量出来 ⇒⇒ 后面照它挑位置 ⇒⇒⇒④
   */
  await centreAt(page, boundary! + 2);
  await page.setViewportSize({width: 1440, height: 500});
  await page.waitForTimeout(300);
  const delta = boundary! + 2 - (await editorCentreLine(page));
  expect(delta).toBeGreaterThan(0);
  await page.setViewportSize({width: 1440, height: 960});
  await page.waitForTimeout(300);
  /*
   * **中心放在边界下移一半的地方** ⇒⇒ 一矮就退回上一章 ⇒⇒ 两边都留出余量 ⇒⇒⇒④
   */
  await centreAt(page, boundary! + Math.floor(delta / 2));
  // **等应用把这一次滚动算完** ⇒⇒ 否则缩放抢在结算前面 ⇒⇒⇒④
  await expect.poll(async () => await outlineChapter(page)).toContain('Section 5');
  await page.waitForTimeout(500);
  const centreBefore = await editorCentreLine(page);
  expect(chapterAt(centreBefore, chapters)).toBe('Section 5');
  await page.setViewportSize({width: 1440, height: 500});
  await page.waitForTimeout(500);
  const centreAfter = await editorCentreLine(page);
  // **中心跨过了章节边界** ⇒⇒ 这一条才分得开"重算"与"停在旧值" ⇒⇒⇒④
  expect(chapterAt(centreAfter, chapters)).toBe('Section 4');
  await expect.poll(async () => await outlineChapter(page)).toContain('Section 4');
});

test('U4(f) with the sync off each pane keeps its own place, and turning it on aligns the preview', async ({
  page,
}) => {
  await boot(page);
  await editorAt(page, lineOf('Paragraph 4_5'));
  const editorBefore = await editorLine(page);
  await page.getByRole('button', {name: '双向同步滚动：已开启', exact: true}).click();
  await expect(page.getByRole('button', {name: '双向同步滚动：已暂停'})).toBeVisible();
  // **同步关着 ⇒⇒ 预览自己滚 ⇒⇒ 编辑器不动 ⇒⇒⇒④
  await previewAt(page, lineOf('Paragraph 2_6'));
  await page.waitForTimeout(400);
  await expect.poll(async () => await editorLine(page)).toBeCloseTo(editorBefore, 1);
  // **打开同步 ⇒⇒ 预览跟到编辑器那一行** ⇒⇒⇒④
  await page.getByRole('button', {name: '双向同步滚动：已暂停'}).click();
  await page.waitForTimeout(500);
  const blockLine = await previewTopBlock(page),
    blockEnd = await previewTopBlockEnd(page);
  expect(blockLine).not.toBeNull();
  expect(blockLine!).toBeLessThanOrEqual(Math.round(editorBefore));
  expect(blockEnd!).toBeGreaterThanOrEqual(Math.round(editorBefore));
});

test('U4(g) a key pressed in the middle of a wheel in the preview interrupts the reader', async ({
  page,
}) => {
  await boot(page);
  // **聚焦编辑器但不按下指针** ⇒⇒ 不产生指针路 ⇒⇒ 后面那一下才只是键盘路 ⇒⇒⇒④
  await sourceEditor(page).focus();
  const view = page.locator('[data-view=html] > .mf-view');
  const box = await view.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.wheel(0, 200);
  // **滚轮串还在进行时按键** ⇒⇒ 另一路 ⇒⇒ 打断 ⇒⇒⇒④
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('一次只能进行一个操作');
});

/*
 * **U0 门限的键盘规则** ⇒⇒ 总体设计 §4.3.1「两个普通键同时按着是两个操作」、`INV-SYNC-16` ⇒⇒⇒④
 * ⇒⇒ Playwright 对已经按下的键再调一次 `keyboard.down` ⇒⇒ 派发 `repeat = true` ⇒⇒ 用它模拟自动重复 ⇒⇒⇒④
 */
test('U0(a) a second key pressed after the first has auto-repeated interrupts the reader', async ({
  page,
}) => {
  await boot(page);
  await sourceEditor(page).focus();
  await page.keyboard.down('KeyB');
  // **B 自动重复** ⇒⇒ 它被按住了超过系统的重复延迟 ⇒⇒⇒④
  await page.keyboard.down('KeyB');
  await page.keyboard.down('KeyD');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('一次只能进行一个操作');
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyB');
});

test('U0(b) rolling over from one key to the next while typing does not interrupt', async ({
  page,
}) => {
  await boot(page);
  await sourceEditor(page).focus();
  // **滚键** ⇒⇒ B 还没抬、D 已按下 ⇒⇒ 都没有自动重复 ⇒⇒⇒④
  await page.keyboard.down('KeyB');
  await page.keyboard.down('KeyD');
  await page.keyboard.up('KeyB');
  await page.keyboard.up('KeyD');
  await page.waitForTimeout(200);
  await expect(page.getByRole('dialog')).toBeHidden();
});

/**
 * **预览对齐的判据只看最终位置** ✓ ⇒⇒ 制造一个位移，量"那一行现在离视口顶多少" ⇒⇒⇒④
 *
 * **为什么不看原因** ⇒⇒ 位移可能来自内边距、兄弟节点、节点替换、字体、锚定、夹取 ⇒⇒
 * ⇒⇒ 触发信号只负责"叫醒"，判据只有量出来的位置 ⇒⇒⇒④
 */
async function alignedPreview(page: Page, line: number) {
  await boot(page);
  await editorAt(page, line);
  await page.getByRole('button', {name: '编辑器', exact: true}).click();
  await expect(page.locator('[data-view=editor]')).toBeHidden();
  await page.getByRole('button', {name: '预览', exact: true}).click();
  await expect(page.locator('[data-view=html]')).toBeHidden();
  await page.getByRole('button', {name: '预览', exact: true}).click();
  await expect.poll(() => previewOffset(page, line)).toBeLessThan(3);
}

async function previewOffset(page: Page, line: number) {
  return page
    .locator('[data-view=html] p[data-line="' + line + '"]')
    .evaluate((el) =>
      Math.abs(
        el.getBoundingClientRect().top -
          (el.closest('.mf-view')!.getBoundingClientRect().top + el.closest('.mf-view')!.clientTop),
      ),
    );
}

/**
 * **容器的块向留白跳一档（6px）时预览仍然对齐** ✓ ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ `.mf-view` 的块向留白是固定透明边框（间距契约 §0 增补二，2026-12-16）⇒⇒
 * ⇒⇒ 位移源从"内边距跳档"（档位已只管水平）换成块向边框变化 ⇒⇒ 检验目的不变：容器上的
 * 位移不被内容观察器看见 ⇒⇒ 只能靠"量位置"来管 ⇒⇒⇒④
 *
 * **证据** ⇒⇒ 旧机制（padding 跳档）曾让偏移变成 6.3281 并**永久保持**；锚定默认与
 * `none` 读数完全相同 ⇒⇒ 所以它只能靠"量位置"来管 ⇒⇒⇒④
 */
test('the preview stays aligned when the view padding steps', async ({page}) => {
  const line = lineOf('Paragraph 4_5');
  await alignedPreview(page, line);
  await page.evaluate(() => {
    const view = document.querySelector<HTMLElement>('[data-view=html] > .mf-view');
    if (!view) throw new Error('Missing reading view');
    const current = parseFloat(getComputedStyle(view).borderTopWidth) || 0;
    const style = document.createElement('style');
    style.textContent = '.mf-view { border-block-width: ' + (current + 6) + 'px !important; }';
    document.head.append(style);
  });
  await expect.poll(() => previewOffset(page, line)).toBeLessThan(3);
});

/**
 * **内容上方多出一个兄弟节点时预览仍然对齐** ✓ ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ 状态段那一类：容器里的兄弟变了 ⇒⇒ 内容高度与容器尺寸都可能不变 ⇒⇒
 * ⇒⇒ 观察器都不报 ⇒⇒ 只有"节点变了"这一条能叫醒 ⇒⇒⇒④
 *
 * **证据** ⇒⇒ 锚定关掉时这一类原本永久停在 16.3281 ⇒⇒⇒④
 */
test('the preview stays aligned when a sibling appears above the content', async ({page}) => {
  const line = lineOf('Paragraph 4_5');
  await alignedPreview(page, line);
  await page.evaluate(() => {
    const view = document.querySelector<HTMLElement>('[data-view=html] > .mf-view');
    const article = view?.querySelector<HTMLElement>('article');
    if (!view || !article) throw new Error('Missing reading view');
    const shell = article.parentElement!;
    const spacer = document.createElement('div');
    spacer.style.height = '16px';
    shell.parentElement!.insertBefore(spacer, shell);
  });
  await expect.poll(() => previewOffset(page, line)).toBeLessThan(3);
});

/**
 * **兄弟节点与内边距同时变 ⇒⇒ 预览仍然对齐** ✓ ⇒⇒⇒④
 *
 * **为什么要有这一条** ⇒⇒ 浏览器自己的滚动锚定只能补一半（它要同时补两处）⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 而应用的核对器把"视口被别人动过"判成"收手"** ⇒⇒ **⇒⇒ 那半个差值就永久停着** ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 2026-12-10 在 CI 上红过的那一次就是这一族**（见故障档案 CI-26）⇒⇒⇒④
 *
 * **判据的来源** ⇒⇒ 探针量到：内容挪 22px、浏览器只补 16px ⇒⇒ 差 6px ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 而"内容挪了"这件事由 `blockTop` 量得出来**（它量的是内容坐标）⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 视口被读者挪动时内容没挪 ⇒⇒ 两者分得开** ⇒⇒⇒④
 */
test('the preview stays aligned when a sibling and the padding change together', async ({page}) => {
  const line = lineOf('Paragraph 4_5');
  await alignedPreview(page, line);
  await page.evaluate(() => {
    const view = document.querySelector<HTMLElement>('[data-view=html] > .mf-view');
    const article = view?.querySelector<HTMLElement>('article');
    if (!view || !article) throw new Error('Missing reading view');
    const shell = article.parentElement!;
    const spacer = document.createElement('div');
    spacer.style.height = '16px';
    shell.parentElement!.insertBefore(spacer, shell);
    // **块向留白也跳一档** ⇒⇒ 锚定要同时补两处 ⇒⇒ 只补得上一半 ⇒⇒⇒④
    const current = parseFloat(getComputedStyle(view).borderTopWidth) || 0;
    const style = document.createElement('style');
    style.textContent = '.mf-view { border-block-width: ' + (current + 6) + 'px !important; }';
    document.head.append(style);
  });
  await expect.poll(() => previewOffset(page, line)).toBeLessThan(3);
});

/*
 * **M1 编辑器几何改为测量**（measure-not-replicate-2026-12-07.md §4）⇒⇒⇒④
 * ⇒⇒ 判据：行号列每一行的高度 = 原生 textarea 排出来的那一行的高度 ⇒⇒ 只断言最终结果 ⇒⇒⇒④
 * ⇒⇒ 神谕：把 textarea 的全部计算样式抄给一个屏外 textarea，逐行量它的 scrollHeight ⇒⇒ 这是测试侧的对照，不是产品做法 ⇒⇒⇒④
 * ⇒⇒ 判别力：产品侧若回到"抄一份属性清单"的镜像 ⇒⇒ 清单外的 `font-size-adjust` 一变就对不上 ⇒⇒ 第一条红 ⇒⇒⇒④
 */
async function gutterAgainstNativeRows(editor: SourceEditor) {
  return editor.input.evaluate((el: HTMLTextAreaElement) => {
    const gutter = el.parentElement!.querySelector<HTMLElement>('[data-line-numbers]')!,
      rows = [...gutter.children] as HTMLElement[],
      style = getComputedStyle(el),
      oracle = document.createElement('textarea');
    for (let i = 0; i < style.length; i++) {
      const key = style.item(i);
      oracle.style.setProperty(key, style.getPropertyValue(key), style.getPropertyPriority(key));
    }
    oracle.wrap = el.wrap;
    oracle.style.position = 'fixed';
    oracle.style.left = '-100000px';
    oracle.style.top = '0';
    oracle.style.visibility = 'hidden';
    oracle.style.display = 'block';
    oracle.style.flex = 'none';
    oracle.style.boxSizing = 'border-box';
    oracle.style.width = el.getBoundingClientRect().width + 'px';
    oracle.style.height = '1px';
    oracle.style.minHeight = '0';
    oracle.style.maxHeight = 'none';
    oracle.style.overflowY = 'scroll';
    oracle.style.resize = 'none';
    document.body.append(oracle);
    const pads = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom),
      native = el.value.split('\n').map((line) => {
        oracle.value = line || '\u200b';
        return oracle.scrollHeight - pads;
      });
    oracle.remove();
    const actual = rows.map((row) => row.getBoundingClientRect().height);
    return {
      count: actual.length === native.length,
      worst: Math.max(0, ...native.map((height, i) => Math.abs((actual[i] ?? 0) - height))),
      wrapped: native.filter((height) => height > native[native.length - 1]! + 1).length,
    };
  });
}

const wrapSample = [
  '中文🙂'.repeat(30) + ' https://' + 'segment'.repeat(25),
  "const tabbed = '\t\t" + 'x'.repeat(140) + "'",
  '',
  'plain '.repeat(40),
  '短',
].join('\n');

test('M1 the gutter follows the native rows after the source typography changes', async ({
  page,
}) => {
  await boot(page);
  const editor = sourceEditor(page);
  await editor.fill(wrapSample);
  await expect
    .poll(async () => (await gutterAgainstNativeRows(editor)).worst)
    .toBeLessThanOrEqual(1);
  // **改字号、字距与 font-size-adjust** ⇒⇒ 都写在两者共用的类上 ⇒⇒ 替身靠层叠拿到 ⇒⇒⇒④
  await page.addStyleTag({
    content: '.mf-source-text{font-size:17px;letter-spacing:0.5px;font-size-adjust:0.62}',
  });
  await expect
    .poll(async () => {
      const result = await gutterAgainstNativeRows(editor);
      return result.count && result.wrapped > 0 ? result.worst : Infinity;
    })
    .toBeLessThanOrEqual(1);
});

test('M1 the gutter follows the native rows when the pane gets narrow', async ({page}) => {
  await boot(page);
  const editor = sourceEditor(page);
  await editor.fill(wrapSample);
  await expect
    .poll(async () => (await gutterAgainstNativeRows(editor)).worst)
    .toBeLessThanOrEqual(1);
  const size = page.viewportSize()!;
  await page.setViewportSize({width: 760, height: size.height});
  await expect
    .poll(async () => {
      const result = await gutterAgainstNativeRows(editor);
      return result.count && result.wrapped > 0 ? result.worst : Infinity;
    })
    .toBeLessThanOrEqual(1);
  await page.setViewportSize(size);
});

test('M1 the gutter follows the native rows when a tenth line widens the line numbers', async ({
  page,
}) => {
  await boot(page);
  const editor = sourceEditor(page);
  // **九行到十行** ⇒⇒ 行号多一位 ⇒⇒ 行号列宽一个 ch（常落在小数像素上）⇒⇒ 正文变窄 ⇒⇒ 折行跟着变 ⇒⇒⇒④
  const nine = Array.from({length: 9}, (_, i) =>
    i === 0 ? 'w'.repeat(400) : 'line ' + (i + 1),
  ).join('\n');
  await editor.fill(nine);
  await expect
    .poll(async () => (await gutterAgainstNativeRows(editor)).worst)
    .toBeLessThanOrEqual(1);
  await editor.press('Control+End');
  await editor.press('Enter');
  await editor.input.pressSequentially('line 10');
  await expect
    .poll(async () => {
      const result = await gutterAgainstNativeRows(editor);
      return result.count ? result.worst : Infinity;
    })
    .toBeLessThanOrEqual(1);
});

/**
 * **A4 预览注入后没有页内溢出** ✓ ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ 屏外分页 ⇒⇒ 字符串注回预览 ⇒⇒ 显示出来的那份**没人检查过** ⇒⇒⇒④
 * ⇒⇒ 两处的排版环境一旦不同 ⇒⇒ 页内就溢出 ⇒⇒ 没人知道 ⇒⇒⇒④
 *
 * **判据** ⇒⇒ 只断言最终结果 ⇒⇒ 溢出多少不算 ⇒⇒ 有没有算才算 ⇒⇒⇒④
 */
test('the paged preview reports no page overflowing its box', async ({page}) => {
  await boot(page);
  await page.getByTitle('分页：按文档的纸张尺寸分页仿真').click();
  await expect(page.locator('.pagedjs_page').first()).toBeVisible();
  await expect(page.locator('[data-pagination-total]')).toBeVisible();
  const status = await page.locator('[data-pagination-total]').innerText();
  expect(status).toContain('共');
  expect(status).not.toContain('超出页框');
});

/**
 * **页内真的溢出时它要报出来** ✓ ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ 上一条是"没有溢出"的守门 ⇒⇒ 它证明不了检测器在工作 ⇒⇒⇒④
 * ⇒⇒ 这里**造一个溢出** ⇒⇒ 检测器必须报出页码 ⇒⇒⇒④
 */
test('the paged preview reports the page whose content exceeds its box', async ({page}) => {
  await boot(page);
  await page.getByTitle('分页：按文档的纸张尺寸分页仿真').click();
  await expect(page.locator('.pagedjs_page').first()).toBeVisible();
  await page.evaluate(() => {
    const content = document.querySelector<HTMLElement>('.pagedjs_page_content');
    if (!content) throw new Error('No page content');
    // 量布局不量视觉 ✓：适宽缩放下 top 是布局 px ⇒⇒ 用视觉高会差一个缩放比 ⇒⇒ 造出来的就不再是溢出（§7.2）✓。
    const tall = document.createElement('div');
    tall.style.cssText =
      'position:absolute;top:' +
      (content.offsetHeight - 20) +
      'px;left:0;width:10px;height:200px;background:red';
    content.append(tall);
  });
  await expect
    .poll(async () => await page.locator('[data-pagination-total]').innerText())
    .toContain('第 1 页内容超出页框');
});

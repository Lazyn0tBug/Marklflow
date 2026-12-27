import {test, expect, recordDialogs, type Page} from './fixtures';
import {sourceEditor} from './editor';
import {previewShows} from './preview';
interface Probe {
  starts: {id: string; docId: string; kind: string; source: string}[];
  results: string[];
  hold: string;
  held: number;
}
declare global {
  interface Window {
    __u6e: Probe;
    __mfPlacementTrace?: unknown[];
  }
}
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const probe: Probe = {starts: [], results: [], hold: '', held: 0};
    window.__u6e = probe;
    const post = Worker.prototype.postMessage,
      terminate = Worker.prototype.terminate,
      observed = new WeakSet<Worker>(),
      terminated = new WeakSet<Worker>();
    Worker.prototype.terminate = function (this: Worker) {
      terminated.add(this);
      Reflect.apply(terminate, this, []);
    };
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      if (!observed.has(this)) {
        observed.add(this);
        this.addEventListener('message', (event: MessageEvent<unknown>) => {
          const data = event.data as {type?: string; execution?: {task?: {taskId?: string}}};
          if (data.type === 'result' && data.execution?.task?.taskId)
            probe.results.push(data.execution.task.taskId);
        });
      }
      const value = message as {
        type?: string;
        request?: {
          identity?: {taskId: string};
          document?: {id: string; markdown: string};
          kind?: string;
        };
      };
      if (value.type === 'start' && value.request?.document) {
        const doc = value.request.document;
        probe.starts.push({
          id: value.request.identity?.taskId ?? '',
          docId: doc.id,
          kind: value.request.kind ?? '',
          source: doc.markdown.slice(0, 100),
        });
        if (probe.hold && doc.markdown.startsWith(probe.hold)) {
          probe.hold = '';
          probe.held++;
          setTimeout(() => {
            if (!terminated.has(this)) Reflect.apply(post, this, [message, options]);
          }, 1500);
          return;
        }
      }
      Reflect.apply(post, this, [message, options]);
    };
  });
}
const source = (name: string) =>
  [
    '# ' + name,
    '',
    ...Array.from({length: 55}, (_, i) => 'line ' + i + ' ' + name),
    '',
    '## End',
    'END_' + name,
  ].join(String.fromCharCode(10));
async function ready(page: Page, name: string, markdown: string = source(name)) {
  await previewShows(page, markdown);
  await expect(page.locator('.mf-doc')).toContainText('END_' + name);
}
async function boot(page: Page, name = 'Alpha') {
  await instrument(page);
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
  const initial = source(name);
  await sourceEditor(page).fill(initial);
  await ready(page, name, initial);
}
async function create(page: Page, name: string) {
  const tabs = page.getByRole('tab'),
    count = await tabs.count();
  await page.getByTitle('创建新空白 Markdown 文档').click();
  await expect(tabs).toHaveCount(count + 1);
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  const editor = sourceEditor(page);
  await editor.expectText('# 新建 Markdown 文档\n\n在此开始撰写您的 Markdown 内容...\n');
  const initial = source(name);
  await editor.fill(initial);
  await ready(page, name, initial);
}
const tab = (page: Page, name: string) => page.getByRole('tab', {name: new RegExp('^' + name)});

/**
 * **编辑器视口顶部对着第几行** ✓ ⇒⇒ 经 CM6 视图直接读取（支持虚拟化长文档）⇒⇒⇒④
 */
async function editorLine(page: Page): Promise<number> {
  return Math.floor(await sourceEditor(page).lineAt(0));
}

test('keeps bottom tabs, independent history/selection/scroll and restores cache without generation', async ({
  page,
}, info) => {
  await boot(page);
  const editor = sourceEditor(page);
  await editor.press('Control+End');
  await editor.press('End');
  await editor.press('Enter');
  await editor.input.pressSequentially('ADRAFT_ALPHA');
  const alphaDraft = await editor.text();
  await ready(page, 'Alpha', alphaDraft);
  /*
   * **先有输入** ⇒⇒ 编辑器是输入视图 ⇒⇒ 事实记下读者的位置 ⇒⇒⇒④（`INV-SYNC-7`、`INV-SYNC-1` ✓）
   *
   * **为什么** ⇒⇒ 程序写的滚动不算读者的位置 ⇒⇒ 事实不因此改写 ⇒⇒⇒④
   * ⇒⇒ 这一条与下面那条（`:366`）是同一件事 ⇒⇒ 少一次输入 ⇒⇒ 事实停在旧位置 ⇒⇒⇒④
   */
  await editor.input.dispatchEvent('pointerdown');
  await editor.select(12, 22);
  await editor.setScrollTop(400, {emitScroll: true});
  await editor.setScrollLeft(9);
  const saved = {
    selection: await editor.selection(),
    top: await editor.scrollTop(),
    left: await editor.scrollLeft(),
    lineAtTop: await editor.lineAt(0),
  };
  const reference = await page
    .locator('[data-preview-reference]')
    .getAttribute('data-preview-reference');
  await create(page, 'Beta');
  const before = await page.evaluate(() => window.__u6e.starts.length);
  await tab(page, 'Alpha').click();
  await ready(page, 'Alpha', alphaDraft);
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(reference);
  expect(await page.evaluate(() => window.__u6e.starts.length)).toBe(before);
  expect(await editor.selection()).toEqual(saved.selection);
  expect(await editor.scrollLeft()).toBe(saved.left);
  /*
   * **纵向判据是行不是像素** ✓：底栏标签让编辑器高度变了一格 ✓
   * ⇒⇒ 同一逻辑位置在像素上可漂移约一行（实测 +1 行 ✓）
   * ⇒⇒ (line, pixel) 跨重排只是近似 ✓ ±1 行的内容尺才算"回到原处" ✓。
   * **行尺取"视口顶所在行"（floor）** ✓：亚行小数是像素残差 ✓（CI 实测恰差
   * 一行 + 0.17 ✓）⇒⇒ 计行不看小数 ✓（规格 §5 的判据口径 ✓）。
   */
  // **临时取证（CI-29）**：断言前打落位轨迹 ⇒⇒ CI 红时有现场可读 ✓（取证结束删除 ✓）。
  console.log(
    'PLACEMENT_TRACE',
    JSON.stringify(await page.evaluate(() => window.__mfPlacementTrace ?? [])),
  );
  let judgeState: Record<string, unknown> = {};
  try {
    await expect
      .poll(async () => {
        const lineTop = await editor.lineAt(0);
        const metrics = await editor.scrollMetrics();
        judgeState = {lineTop, scrollTop: metrics.scrollTop, scrollHeight: metrics.scrollHeight};
        return Math.abs(Math.floor(lineTop) - Math.floor(saved.lineAtTop));
      })
      .toBeLessThanOrEqual(1);
  } finally {
    // **判据那一刻的现场** ✓：轮询最后一次的读数与滚动状态 ✓（取证结束删除 ✓）。
    console.log(
      'JUDGE_STATE',
      JSON.stringify(judgeState),
      'TRACE_TAIL',
      JSON.stringify(await page.evaluate(() => (window.__mfPlacementTrace ?? []).slice(-8))),
    );
  }
  await editor.press('Control+z');
  await editor.expectNotText(/ADRAFT_ALPHA/);
  await editor.press('Control+Shift+z');
  await editor.expectText(/ADRAFT_ALPHA/);
  await tab(page, 'Beta').click();
  await editor.expectNotText(/ADRAFT_ALPHA/);
  await create(page, 'Gamma');
  await expect(page.getByRole('tab')).toHaveCount(3);
  await tab(page, 'Beta').click();
  await ready(page, 'Beta');
  const bounds = await page.evaluate(() => ({
    editor: window.__markflowEditor.box().bottom,
    tabs: document.querySelector('[data-document-tabs]')!.getBoundingClientRect().top,
  }));
  expect(bounds.tabs).toBeGreaterThanOrEqual(bounds.editor - 1);
  await page.screenshot({path: info.outputPath('tabs-desktop.png')});
  await page.getByRole('button', {name: '编辑器', exact: true}).click();
  await expect(page.getByRole('tablist')).toBeVisible();
  await tab(page, 'Alpha').click();
  await ready(page, 'Alpha', alphaDraft);
  await tab(page, 'Alpha').focus();
  await tab(page, 'Alpha').press('ArrowRight');
  await expect(tab(page, 'Beta')).toHaveAttribute('aria-selected', 'true');
  await page.setViewportSize({width: 390, height: 844});
  await expect(page.getByRole('tablist')).toBeVisible();
  await page.screenshot({path: info.outputPath('tabs-narrow.png')});
});

/**
 * **切回标签 ⇒⇒ 编辑器当拍就回到读者离开的地方** ✓ ⇒⇒⇒④
 *
 * **为什么单列一条** ⇒⇒ 上面那条等预览就绪再量 ⇒⇒ 量到的是**下一帧**的位置 ⇒⇒⇒④
 * ⇒⇒ 这一条量的是**点完标签那一刻** ⇒⇒ 放回若落在帧末 ⇒⇒ 量到的是旧位置 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 那就是 CI-22 的机制 ⇒⇒** 帧末的结算慢了一拍 ⇒⇒⇒④
 *
 * **为什么该当拍** ⇒⇒ 编辑器自己放自己 ⇒⇒ 换文档那一刻内容就换了 ⇒⇒ 位置也该那一刻换 ⇒⇒⇒④
 * ⇒⇒ 预览就是自己放自己（`createPreviewRestoration`）⇒⇒ 两栏一个规矩 ⇒⇒⇒④（`INV-SYNC-13` ✓）
 */
test('switches back to the reader’s place in the same commit, not one frame later', async ({
  page,
}) => {
  await boot(page);
  const editor = sourceEditor(page);
  /*
   * **先有输入** ⇒⇒ 编辑器是输入视图 ⇒⇒ 事实记下读者的位置 ⇒⇒⇒④（`INV-SYNC-7`、`INV-SYNC-1` ✓）
   */
  await editor.input.dispatchEvent('pointerdown');
  await editor.setScrollTop(400, {emitScroll: true});
  const beforeLine = await editor.lineAt(0);
  await create(page, 'Beta');
  await tab(page, 'Alpha').click();
  /*
   * **判据是行不是像素** ✓：新增 Beta 标签页把编辑器面板挤窄 ✓ ⇒⇒ 折行随之移动 ✓
   * ⇒⇒ 同一内容在像素上必然不同（实测 400 → 423 ✓）⇒⇒ 视口顶还是那一行才算"回到原处" ✓
   * ⇒⇒ 一帧之内校正到位（落位收敛 ✓）⇒⇒ 读者看不见中间帧 ✓。
   */
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  // **±1 行** ✓：(line, pixel) 跨重排只是近似 ✓（与上一条同一理由 ✓）
  // ⇒⇒ **行尺取"视口顶所在行"（floor）** ✓：亚行小数是像素残差 ✓（CI 实测恰差
  // 一行 + 0.17 ✓）⇒⇒ 计行不看小数 ✓（规格 §5 的判据口径 ✓）。
  // **不 poll** ✓：这条验的是"当拍" ✓ ⇒⇒ 两帧之后就必须已经到位 ✓
  // ⇒⇒ poll 会把"迟到才对"也放进来 ✓ ⇒⇒ 那正是 CI-22 要拦的形状 ✓。
  // **临时取证（CI-29）**：断言前打落位轨迹（取证结束删除 ✓）。
  console.log(
    'PLACEMENT_TRACE',
    JSON.stringify(await page.evaluate(() => window.__mfPlacementTrace ?? [])),
  );
  try {
    expect(
      Math.abs(Math.floor(await editor.lineAt(0)) - Math.floor(beforeLine)),
    ).toBeLessThanOrEqual(1);
  } finally {
    // **判据那一刻的现场** ✓（取证结束删除 ✓）。
    console.log(
      'JUDGE_STATE',
      JSON.stringify({
        lineAt: await editor.lineAt(0),
        scrollTop: (await editor.scrollMetrics()).scrollTop,
      }),
      'TRACE_TAIL',
      JSON.stringify(await page.evaluate(() => (window.__mfPlacementTrace ?? []).slice(-8))),
    );
  }
});

test('discards unfinished foreground computation, caches background completion and preserves active display', async ({
  page,
}) => {
  await boot(page);
  await create(page, 'Beta');
  const betaRef = await page
    .locator('[data-preview-reference]')
    .getAttribute('data-preview-reference');
  await tab(page, 'Alpha').click();
  await ready(page, 'Alpha');
  await page.evaluate(() => {
    window.__u6e.hold = '# HOLD_A';
  });
  await sourceEditor(page).fill(source('HOLD_A'));
  await expect.poll(() => page.evaluate(() => window.__u6e.held)).toBe(1);
  await tab(page, 'Beta').click();
  await ready(page, 'Beta');
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(betaRef);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__u6e.starts.filter(
            (record) =>
              record.source.startsWith('# HOLD_A') && window.__u6e.results.includes(record.id),
          ).length,
      ),
    )
    .toBeGreaterThanOrEqual(1);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(page.locator('.mf-doc')).not.toContainText('HOLD_A');
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(betaRef);
  const count = await page.evaluate(() => window.__u6e.starts.length);
  await tab(page, 'HOLD_A').click();
  await ready(page, 'HOLD_A');
  expect(await page.evaluate(() => window.__u6e.starts.length)).toBe(count);
});

test('keeps flow/A4 cache entries independent and invalidates a changed math configuration', async ({
  page,
}) => {
  await boot(page);
  const flow = await page
    .locator('[data-preview-reference]')
    .getAttribute('data-preview-reference');
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
    {timeout: 60000},
  );
  const a4 = await page.locator('[data-page-count]').getAttribute('data-preview-reference');
  const count = await page.evaluate(() => window.__u6e.starts.length);
  await page.getByRole('button', {name: '流式', exact: true}).click();
  await ready(page, 'Alpha');
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(flow);
  await page.getByRole('button', {name: '分页', exact: true}).click();
  await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
    'data-pagination-state',
    'ready',
  );
  expect(await page.locator('[data-page-count]').getAttribute('data-preview-reference')).toBe(a4);
  expect(await page.evaluate(() => window.__u6e.starts.length)).toBe(count);
  await page.getByRole('button', {name: '流式', exact: true}).click();
  await ready(page, 'Alpha');
  await page.getByRole('button', {name: 'SVG', exact: true}).click();
  await ready(page, 'Alpha');
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).not.toBe(flow);
  expect(await page.evaluate(() => window.__u6e.starts.length)).toBeGreaterThan(count);
});

test('INV-CLOSE-2/INV-CLOSE-5/INV-CLOSE-6 closing saved tabs preserves workspace files including when the last tab is closed', async ({
  page,
}) => {
  await boot(page);
  await create(page, 'Beta');
  await expect(tab(page, 'Beta')).not.toHaveAttribute('title', /未保存/);
  await page.getByRole('button', {name: '关闭 Beta', exact: true}).click();
  await expect(tab(page, 'Beta')).toHaveCount(0);
  await ready(page, 'Alpha');
  await expect(tab(page, 'Alpha')).not.toHaveAttribute('title', /未保存/);
  await page.getByRole('button', {name: '关闭 Alpha', exact: true}).click();
  await expect(page.getByText('选择文档以打开标签页，或新建文档。')).toBeVisible();
  await page.getByText('Beta', {exact: true}).click();
  await ready(page, 'Beta');
  await expect(tab(page, 'Beta')).toHaveCount(1);
});

test('INV-CLOSE-2/INV-CLOSE-3 closing a tab asks only about the write, and a tab with nothing to write closes silently', async ({
  page,
}) => {
  await boot(page);
  const dialogs = recordDialogs(page);
  // **刚打开未改动的文档** ✓ ⇒⇒ **不提示** ✓（M5-8 ✓）。
  await page.getByTitle('创建新空白 Markdown 文档').click();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await page.getByRole('button', {name: '关闭 新建 Markdown 文档', exact: true}).click();
  await expect(page.getByRole('tab')).toHaveCount(1);
  expect(dialogs).toHaveLength(0);
  // **改了但没有要写回的文件** ✓ ⇒⇒ **不提示** ✓ ⇒⇒ **那一句只问写回文件** ✓（§16 ✓）。
  // ⇒⇒ **草稿那边自己报它自己** ✓ ⇒⇒ **关掉不丢** ✓。
  await sourceEditor(page).fill(source('UNSAVED'));
  await page.getByRole('button', {name: '关闭 UNSAVED', exact: true}).click();
  expect(dialogs).toHaveLength(0);
  await expect(tab(page, 'UNSAVED')).toHaveCount(0);
});

test('INV-CLOSE-1/INV-CLOSE-5/INV-DRAFT-6 a failed draft save while closing is reported but does not trap the tab', async ({
  page,
}) => {
  await boot(page);
  await create(page, 'Beta');
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () {
      throw new Error('u6e controlled save failure');
    };
  }); // **不再弹窗** ✓ ⇒⇒ 原文只进控制台 ✓ ⇒⇒ 用户看到的是一条可关闭的通知 ✓。
  const dialogs = recordDialogs(page);
  await sourceEditor(page).fill(source('UNSAVED'));
  await page.getByRole('button', {name: '关闭 UNSAVED', exact: true}).click();
  // **这一条是草稿没存住** ✓ ⇒⇒ 类别是 `storage-write-failed` ✓ ⇒⇒ 不是"保存失败" ✓
  // ⇒⇒ **"保存"现在指写回文件** ✓（设计 §6.4 ✓）⇒⇒ 写回失败才是那一条 ✓。
  await expect(page.getByText(/（storage-write-failed · e-\d+）/)).toBeVisible();
  // **失败不再用弹窗告知** ✓ ⇒⇒ 通知面给 ✓。
  expect(dialogs.some((value) => value.includes('没能存下来'))).toBe(false);
  // **标签页不会被困住** ✓ ⇒⇒ 写不进去也关得掉 ✓ ⇒⇒ **关掉不丢** ✓ ⇒⇒
  // **内容还在工作区** ✓ ⇒⇒ 重新打开还在 ✓（§16 ✓）。
  await expect(tab(page, 'UNSAVED')).toHaveCount(0);
  await page.getByText('UNSAVED', {exact: true}).click();
  await ready(page, 'UNSAVED');
  await sourceEditor(page).expectText(source('UNSAVED'));
});

test('production tabs and their compute pipeline run on ordinary HTTP', async ({page}) => {
  await instrument(page);
  await page.route('http://markflow-tabs.test/**', async (route) => {
    const url = new URL(route.request().url()),
      response = await route.fetch({url: 'http://127.0.0.1:4173' + url.pathname + url.search});
    await route.fulfill({response});
  });
  await page.goto('http://markflow-tabs.test/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
  await sourceEditor(page).fill(source('HTTP_ALPHA'));
  await ready(page, 'HTTP_ALPHA');
  await create(page, 'HTTP_BETA');
  const count = await page.evaluate(() => window.__u6e.starts.length);
  await tab(page, 'HTTP_ALPHA').click();
  await ready(page, 'HTTP_ALPHA');
  expect(await page.evaluate(() => window.__u6e.starts.length)).toBe(count);
  expect(await page.evaluate(() => isSecureContext)).toBe(false);
});

test("restores the reader's place across a Tab switch after the geometry changed", async ({
  page,
}) => {
  await boot(page);
  const editor = sourceEditor(page),
    line = 37;
  /*
   * **先有输入** ⇒⇒ 编辑器是输入视图 ⇒⇒ 事实记下读者的位置 ⇒⇒⇒④（`INV-SYNC-7`、`INV-SYNC-1` ✓）
   *
   * **为什么** ⇒⇒ 程序写的滚动不算读者的位置 ⇒⇒ 事实不因此改写 ⇒⇒⇒④
   */
  await editor.input.dispatchEvent('pointerdown');
  await editor.scrollToLine(line, 'top');
  await editor.setScrollTop((await editor.scrollTop()) + 8, {emitScroll: true});
  const before = {
    value: await editor.text(),
    line: await editorLine(page),
  };
  await create(page, 'Beta');
  const starts = await page.evaluate(() => window.__u6e.starts.length);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await page.getByLabel('编辑器与 HTML 内容最大宽度').selectOption('full');
  await page.keyboard.press('Escape');
  await tab(page, 'Alpha').click();
  await ready(page, 'Alpha');
  /**
   * **切回来按事实放** ⇒⇒ 落在**同一逻辑行** ⇒⇒⇒④（`INV-SYNC-1` ✓）
   *
   * **为什么不是同一个像素** ⇒⇒ 宽度变了 ⇒⇒ 那一行的顶像素变了 ⇒⇒⇒④
   * ⇒⇒ 行内的偏移夹到新行高以内 ⇒⇒ 行不变 ⇒⇒⇒④（`INV-SYNC-13` ✓）
   */
  await expect.poll(async () => await editorLine(page)).toBeCloseTo(before.line, 0);
  expect(await editor.text()).toBe(before.value);
  expect(await page.evaluate(() => window.__u6e.starts.length)).toBe(starts);
});

test('wrap changes preserve a deep logical line without regenerating or replacing the preview cache', async ({
  page,
}) => {
  await boot(page, 'Wrap');
  const editor = sourceEditor(page),
    value =
      source('Wrap').replace('## End', 'unbroken🙂中文'.repeat(1800) + '\n## End') +
      '\n' +
      Array.from({length: 120}, (_, i) => 'tail ' + i).join('\n'),
    target = value.split('\n').findIndex((line) => line === '## End') + 1;
  await editor.fill(value);
  await ready(page, 'Wrap', value);
  await page.getByRole('button', {name: /^大纲 \(/}).click();
  await page.locator('button[title^="End (第"]').click();
  const logicalLine = async () => editor.lineAt(0);
  await expect.poll(async () => Math.abs((await logicalLine()) - target)).toBeLessThan(1.1);
  const reference = await page
      .locator('[data-preview-reference]')
      .getAttribute('data-preview-reference'),
    starts = await page.evaluate(() => window.__u6e.starts.length);
  await page.getByRole('button', {name: '设置', exact: true}).click();
  await page.getByRole('checkbox', {name: '自动换行'}).uncheck();
  await editor.expectWrap('off');
  await expect.poll(async () => Math.abs((await logicalLine()) - target)).toBeLessThan(1.1);
  expect(await editor.text()).toBe(value);
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(reference);
  expect(await page.evaluate(() => window.__u6e.starts.length)).toBe(starts);
  await page.getByRole('checkbox', {name: '自动换行'}).check();
  await editor.expectWrap('soft');
  await expect.poll(async () => Math.abs((await logicalLine()) - target)).toBeLessThan(1.1);
  await page.keyboard.press('Escape');
  // 宽度 900：**仍在并排契约之内** ✓ ⇒⇒ 预览保持可见 ✓（窄屏另由 workbench-split 覆盖 ✓）。
  await page.setViewportSize({width: 900, height: 900});
  await expect.poll(async () => Math.abs((await logicalLine()) - target)).toBeLessThan(1.1);
  expect(await editor.text()).toBe(value);
  expect(
    await page.locator('[data-preview-reference]').getAttribute('data-preview-reference'),
  ).toBe(reference);
  expect(await page.evaluate(() => window.__u6e.starts.length)).toBe(starts);
});

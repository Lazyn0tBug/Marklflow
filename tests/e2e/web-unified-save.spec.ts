import {test, expect, recordDialogs, type Page} from './fixtures';
import JSZip from 'jszip';
import {readFile} from 'node:fs/promises';
import invalidMath from '../fixtures/docx-math/o0-cases.json' with {type: 'json'};
interface SaveProbe {
  calls: number;
  active: boolean;
  name: string;
  creates: number;
  writes: number;
  closes: number;
  aborts: number;
  reads: number;
  size: number;
  text: string;
  base64: string;
  release?: () => void;
}
declare global {
  interface Window {
    saveProbe: SaveProbe;
  }
}
async function install(
  page: Page,
  mode:
    | 'save'
    | 'cancel'
    | 'permission'
    | 'write-fail'
    | 'close-fail'
    | 'close-wait'
    | 'select-wait'
    | 'write-lost' = 'save',
) {
  await page.addInitScript((mode) => {
    const state: SaveProbe = {
      calls: 0,
      active: false,
      name: '',
      creates: 0,
      writes: 0,
      closes: 0,
      aborts: 0,
      reads: 0,
      size: 0,
      text: '',
      base64: '',
    };
    window.saveProbe = state;
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: async (options: {suggestedName: string}) => {
        state.calls++;
        state.active = navigator.userActivation.isActive;
        state.name = options.suggestedName;
        if (mode === 'cancel') throw new DOMException('cancelled', 'AbortError');
        if (mode === 'permission') throw new DOMException('picker denied', 'SecurityError');
        if (mode === 'select-wait')
          await new Promise<void>((resolve) => {
            state.release = resolve;
          });
        return {
          async getFile() {
            state.reads++;
            if (mode === 'write-lost') throw new DOMException('missing', 'NotFoundError');
            return {size: state.size};
          },
          async createWritable() {
            state.creates++;
            return {
              async write(blob: Blob) {
                state.writes++;
                if (mode === 'write-fail') throw new Error('write denied');
                state.size = blob.size;
                state.text = await blob.text();
                let binary = '';
                for (const byte of new Uint8Array(await blob.arrayBuffer()))
                  binary += String.fromCharCode(byte);
                state.base64 = btoa(binary);
              },
              async close() {
                if (mode === 'close-fail') throw new Error('close denied');
                if (mode === 'close-wait')
                  await new Promise<void>((resolve) => {
                    state.release = resolve;
                  });
                state.closes++;
              },
              async abort() {
                state.aborts++;
              },
            };
          },
        };
      },
    });
  }, mode);
}
/**
 * 打开导出对话框并选好目标 ✓。
 *
 * **组内的差别由该组的开关决定** ✓ ⇒ ⇒ `option` 是那个开关的文案 ✓ ⇒ ⇒ 不给就用默认 ✓
 * ⇒ ⇒ （默认：带源载荷 ✓、不打包资源 ✓ ⇒⇒ 与合并前一致 ✓ ⇒⇒）
 */
async function open(
  page: Page,
  format: string,
  source = '# SAVE_SOURCE\n\n中文正文',
  url = '/',
  option?: {label: string; checked: boolean},
) {
  await page.goto(url);
  await page.locator('textarea').fill(source);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: format, exact: false}).check();
  if (option) {
    const box = page.getByLabel(option.label, {exact: false});
    if (option.checked) await box.check();
    else await box.uncheck();
  }
}
const action = (page: Page) =>
  page.getByRole('button', {name: /^(立即导出并保存|正在生成\.\.\.)$/});
for (const [format, extension, option] of [
  ['HTML 网页', '.markflow.html', undefined],
  ['HTML 网页', '.html', {label: '带源载荷', checked: false}],
  ['Word 原生文档 (.docx)', '.docx', undefined],
  ['Markdown 源', '.md', undefined],
  ['Markdown 源', '.zip', {label: '连图片与资源一起打包', checked: true}],
] as const)
  test('saves ' + extension + ' through the common workbench entry', async ({page}) => {
    await install(page);
    await open(page, format, '# SAVE_SOURCE\n\n中文正文', '/', option);
    await page.getByLabel('导出文件名称').fill('中文方案' + extension + extension);
    await expect(page.locator('#export-suggested-name')).toHaveText(
      '建议文件名：中文方案' + extension,
    );
    await action(page).click();
    await expect(page.getByText(/已保存文件/)).toBeVisible();
    const state = await page.evaluate(() => window.saveProbe);
    expect(state).toMatchObject({
      calls: 1,
      active: true,
      name: '中文方案' + extension,
      creates: 1,
      writes: 1,
      closes: 1,
      aborts: 0,
    });
    if (extension === '.docx') {
      const zip = await JSZip.loadAsync(state.base64, {base64: true});
      expect(await zip.file('word/document.xml')!.async('string')).toContain('SAVE_SOURCE');
    } else if (extension === '.zip') {
      const zip = await JSZip.loadAsync(state.base64, {base64: true});
      expect(await zip.file('document.md')!.async('string')).toContain('SAVE_SOURCE');
    } else expect(state.text).toContain('SAVE_SOURCE');
  });
test('cancelling selection neither generates a download nor reports an error', async ({page}) => {
  await install(page, 'cancel');
  let downloads = 0,
    dialogs = 0;
  page.on('download', () => downloads++);
  page.on('dialog', async (dialog) => {
    dialogs++;
    await dialog.dismiss();
  });
  await open(page, 'HTML 网页', '# SAVE_SOURCE\n\n中文正文', '/', {
    label: '带源载荷',
    checked: false,
  });
  await action(page).click();
  await expect(page.getByText(/已取消保存/)).toBeVisible();
  await expect(action(page)).toBeEnabled();
  expect(await page.evaluate(() => window.saveProbe)).toMatchObject({
    calls: 1,
    creates: 0,
    writes: 0,
  });
  expect(downloads).toBe(0);
  expect(dialogs).toBe(0);
});
test('freezes source before an asynchronous picker and releases busy only after close', async ({
  page,
}) => {
  await install(page, 'select-wait');
  await open(page, 'HTML 网页', '# FROZEN_SELECTION_SOURCE', '/', {
    label: '带源载荷',
    checked: false,
  });
  await action(page).click();
  await expect.poll(() => page.evaluate(() => window.saveProbe.calls)).toBe(1);
  await expect(action(page)).toBeDisabled();
  await page.evaluate(() => {
    const editor = document.querySelector('textarea')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
      editor,
      '# LATER_SELECTION_SOURCE',
    );
    editor.dispatchEvent(new Event('input', {bubbles: true}));
    window.saveProbe.release?.();
  });
  await expect(page.getByText(/已保存文件/)).toBeVisible();
  const text = await page.evaluate(() => window.saveProbe.text);
  expect(text).toContain('FROZEN_SELECTION_SOURCE');
  expect(text).not.toContain('LATER_SELECTION_SOURCE');
});
test('waits for file close before showing saved feedback', async ({page}) => {
  await install(page, 'close-wait');
  await open(page, 'Markdown 源');
  await action(page).click();
  await expect.poll(() => page.evaluate(() => Boolean(window.saveProbe.release))).toBe(true);
  await expect(action(page)).toBeDisabled();
  await expect(page.getByText(/已保存文件/)).toHaveCount(0);
  await page.evaluate(() => window.saveProbe.release?.());
  await expect(page.getByText(/已保存文件/)).toBeVisible();
  await expect(action(page)).toBeEnabled();
});
for (const mode of ['permission', 'write-fail', 'close-fail'] as const)
  test('reports ' + mode + ' without silent download fallback', async ({page}) => {
    await install(page, mode);
    let downloads = 0;
    page.on('download', () => downloads++);
    await open(page, 'Markdown 源');
    const dialogs = recordDialogs(page);
    await action(page).click();
    await expect(page.getByText(/（export-(failed|blocked) · e-\d+）/)).toBeVisible();
    expect(dialogs).toEqual([]);
    await expect(action(page)).toBeEnabled();
    expect(downloads).toBe(0);
    expect(await page.evaluate(() => window.saveProbe)).toMatchObject({
      aborts: mode === 'permission' ? 0 : 1,
      closes: 0,
    });
    await expect(page.getByText(/已保存文件/)).toHaveCount(0);
  });
test('a chosen path that holds no file hands the bytes to the browser and says so', async ({
  page,
}) => {
  await install(page, 'write-lost');
  let downloads = 0;
  page.on('download', () => downloads++);
  await open(page, 'Markdown 源');
  const downloading = page.waitForEvent('download'),
    click = action(page).click();
  await click;
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.md$/);
  await expect(page.getByText('所选位置未生成文件，已改为浏览器下载')).toBeVisible();
  expect(downloads).toBe(1);
  expect(await page.evaluate(() => window.saveProbe)).toMatchObject({
    calls: 1,
    creates: 1,
    writes: 1,
    closes: 1,
  });
});
test('DOCX consent occurs before a selected file is opened for writing', async ({page}) => {
  await install(page);
  await open(page, 'Word 原生文档 (.docx)', '# CONSENT_SOURCE\n\n$\\sum_{i=1}^{n} x_i$');
  // **同意在选格式时就摆出来** ⇒⇒ 不等第一次点击 ⇒⇒（设计 §4.5.4）⇒⇒ ⇒④
  await expect(page.getByRole('checkbox', {name: '接受图片静态化及语义重排'})).toBeVisible();
  await expect(page.getByRole('button', {name: '立即导出并保存', exact: true})).toBeDisabled();
  expect(await page.evaluate(() => window.saveProbe.creates)).toBe(0);
  await page.getByRole('checkbox', {name: '接受图片静态化及语义重排'}).check();
  // **勾上之后一次点完** ⇒⇒ 没有第二个按钮 ⇒⇒ ⇒④
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  await expect(page.getByText(/已保存文件/)).toBeVisible();
  expect(await page.evaluate(() => window.saveProbe)).toMatchObject({
    calls: 1,
    creates: 1,
    writes: 1,
    closes: 1,
  });
});
test('PDF keeps native HTML delivery and the normalized title without a byte picker', async ({
  page,
}) => {
  await install(page);
  await page.addInitScript(() =>
    document.addEventListener(
      'load',
      (event) => {
        if (
          event.target instanceof HTMLIFrameElement &&
          event.target.hasAttribute('data-pdf-print-host')
        ) {
          const frame = event.target;
          frame.contentWindow!.print = () => {
            // **平台取名的是顶层文档的标题** ⇒⇒ 记下 `print()` 那一刻它是什么 ⇒⇒ ⇒④
            frame.setAttribute('data-top-title', document.title);
            frame.setAttribute('data-delivered', 'true');
          };
        }
      },
      true,
    ),
  );
  await open(page, 'PDF 文档（A4）');
  await page.getByLabel('导出文件名称').fill('中文.pdf.pdf');
  await action(page).click();
  const frame = page.locator('iframe[data-pdf-print-host]');
  await expect(frame).toHaveAttribute('data-delivered', 'true');
  expect(await frame.evaluate((node) => (node as HTMLIFrameElement).contentDocument!.title)).toBe(
    '中文',
  );
  // **保存窗口的名字取自顶层标题** ⇒⇒ `print()` 那一刻它就是产物名 ⇒⇒ ⇒④
  // ⇒⇒ 出处：`docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` §1.4 ⇒⇒ ⇒④
  await expect(frame).toHaveAttribute('data-top-title', '中文');
  expect(await page.evaluate(() => window.saveProbe.calls)).toBe(0);
  await expect(page.getByText(/PDF导出已交由浏览器处理/)).toBeVisible();
  await expect(
    page.getByRole('status', {name: '通知'}).filter({hasText: 'PDF导出已交由浏览器处理'}),
  ).toBeVisible();
  await frame.evaluate((node) =>
    (node as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('afterprint')),
  );
  await expect(frame).toHaveCount(0);
});

test('ordinary HTTP ignores even a present picker and downloads with the common empty-name rule', async ({
  page,
}) => {
  await install(page);
  await page.route('http://markflow-save.test/**', async (route) => {
    const url = new URL(route.request().url()),
      response = await route.fetch({url: 'http://127.0.0.1:4173' + url.pathname + url.search});
    await route.fulfill({response});
  });
  await open(page, 'Markdown 源', '# HTTP_SAVE_SOURCE', 'http://markflow-save.test/');
  expect(await page.evaluate(() => isSecureContext)).toBe(false);
  await page.getByLabel('导出文件名称').fill('');
  const downloading = page.waitForEvent('download');
  await action(page).click();
  expect((await downloading).suggestedFilename()).toBe('MarkFlow-Document.md');
  await expect(page.getByText(/已生成并发起下载/)).toBeVisible();
  expect(await page.evaluate(() => window.saveProbe.calls)).toBe(0);
  await expect(page.getByText(/已保存文件/)).toHaveCount(0);
});

test('bounds long Unicode suggestions in the actual save picker and common filename hint', async ({
  page,
}) => {
  await install(page);
  await open(page, 'Markdown 源');
  let expected = 0;
  for (const sourceName of ['中文'.repeat(120), '😀'.repeat(120)]) {
    await page.getByLabel('导出文件名称').fill(sourceName);
    await action(page).click();
    expected++;
    await expect.poll(() => page.evaluate(() => window.saveProbe.closes)).toBe(expected);
    const state = await page.evaluate(() => window.saveProbe);
    expect(new TextEncoder().encode(state.name).length).toBeLessThanOrEqual(255);
    expect(state.name.length).toBeLessThanOrEqual(255);
    expect(state.name.endsWith('.md')).toBe(true);
    await expect(page.locator('#export-suggested-name')).toHaveText('建议文件名：' + state.name);
  }
});
test('generation failure never asks for a location and permits an explicit source-save retry', async ({
  page,
}) => {
  await install(page);
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.locator('textarea').fill(invalidMath.cases[2]!.markdown);
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'error');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /Word 原生文档/}).check();
  const dialogs = recordDialogs(page);
  await action(page).click();
  await expect(page.getByText(/（export-(failed|blocked) · e-\d+）/)).toBeVisible();
  expect(dialogs).toEqual([]);
  await expect(action(page)).toBeEnabled();
  // The content is produced before a destination is chosen, so a failed generation never opens the picker.
  expect(await page.evaluate(() => window.saveProbe)).toMatchObject({
    calls: 0,
    creates: 0,
    writes: 0,
    closes: 0,
    aborts: 0,
  });
  expect(downloads).toBe(0);
  // 通知在模态之上 ✓ ⇒ ⇒ 盖住动作按钮 ✓ ⇒ ⇒ 点击通知不触发下层按钮 ✓
  // （11-12 的明文契约 ✓）⇒ ⇒ 重试前先关掉那条通知 ✓。
  await page
    .getByRole('button', {name: /知道了|关闭通知/})
    .first()
    .click();
  await page.getByRole('radio', {name: /^Markdown 源/}).check();
  await action(page).click();
  await expect(page.getByText(/已保存文件/)).toBeVisible();
  expect(await page.evaluate(() => window.saveProbe)).toMatchObject({
    calls: 1,
    creates: 1,
    writes: 1,
    closes: 1,
    text: invalidMath.cases[2]!.markdown,
  });
  expect(downloads).toBe(0);
});

const f2Cluster = '👨‍👩‍👧‍👦';
const f2Name = (extension: string) =>
  'a' +
  f2Cluster.repeat(
    Math.floor(
      (255 - Buffer.byteLength(extension, 'utf8') - 1) / Buffer.byteLength(f2Cluster, 'utf8'),
    ),
  ) +
  extension;
const f2Source = '# F2_FILENAME_BODY\n\n中文正文与源内容保持不变。\n';
for (const [format, extension, option] of [
  ['HTML 网页', '.markflow.html', undefined],
  ['HTML 网页', '.html', {label: '带源载荷', checked: false}],
  ['Word 原生文档 (.docx)', '.docx', undefined],
  ['Markdown 源', '.md', undefined],
  ['Markdown 源', '.zip', {label: '连图片与资源一起打包', checked: true}],
] as const)
  test(
    'F2 carries grapheme-budgeted ' + extension + ' from the hint to byte saving',
    async ({page}) => {
      await install(page);
      await open(page, format, f2Source, '/', option);
      const expected = f2Name(extension);
      await page
        .getByLabel('导出文件名称')
        .fill('a' + f2Cluster.repeat(20) + extension.toUpperCase() + extension);
      await expect(page.locator('#export-suggested-name')).toHaveText('建议文件名：' + expected);
      await action(page).click();
      await expect(page.getByText(/已保存文件/)).toBeVisible();
      const state = await page.evaluate(() => window.saveProbe);
      expect(state).toMatchObject({
        calls: 1,
        active: true,
        name: expected,
        creates: 1,
        writes: 1,
        closes: 1,
        aborts: 0,
      });
      expect(Buffer.byteLength(state.name, 'utf8')).toBeLessThanOrEqual(255);
      if (extension === '.docx') {
        const zip = await JSZip.loadAsync(state.base64, {base64: true});
        expect(await zip.file('word/document.xml')!.async('string')).toContain('F2_FILENAME_BODY');
      } else if (extension === '.zip') {
        const zip = await JSZip.loadAsync(state.base64, {base64: true});
        expect(await zip.file('document.md')!.async('string')).toBe(f2Source);
      } else if (extension === '.md') expect(state.text).toBe(f2Source);
      else expect(state.text).toContain('F2_FILENAME_BODY');
      await page.getByRole('button', {name: '关闭', exact: true}).click();
      await expect(page.locator('textarea')).toHaveValue(f2Source);
    },
  );
test('F2 uses the same grapheme-budgeted PDF title while keeping native handoff separate', async ({
  page,
}) => {
  await install(page);
  await page.addInitScript(() =>
    document.addEventListener(
      'load',
      (event) => {
        if (
          event.target instanceof HTMLIFrameElement &&
          event.target.hasAttribute('data-pdf-print-host')
        ) {
          const frame = event.target;
          frame.contentWindow!.print = () => {
            frame.setAttribute('data-delivered', 'true');
          };
        }
      },
      true,
    ),
  );
  await open(page, 'PDF 文档（A4）', f2Source);
  const expected = f2Name('.pdf');
  await page.getByLabel('导出文件名称').fill('a' + f2Cluster.repeat(20) + '.PDF.pdf');
  await expect(page.locator('#export-suggested-name')).toHaveText('建议文件名：' + expected);
  await action(page).click();
  const frame = page.locator('iframe[data-pdf-print-host]');
  await expect(frame).toHaveAttribute('data-delivered', 'true');
  expect(await frame.evaluate((node) => (node as HTMLIFrameElement).contentDocument!.title)).toBe(
    expected.slice(0, -4),
  );
  /**
   * **宿主的无障碍名也带着那个名字** ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 保存窗口取名的那一处（顶层标题）见上一条用例 ⇒⇒ ⇒④
   */
  expect(await frame.evaluate((node) => (node as HTMLIFrameElement).title)).toBe(
    expected.slice(0, -4),
  );
  await expect(page.frameLocator('iframe[data-pdf-print-host]').locator('body')).toContainText(
    'F2_FILENAME_BODY',
  );
  expect(await page.evaluate(() => window.saveProbe.calls)).toBe(0);
  await expect(page.getByText(/PDF导出已交由浏览器处理/)).toBeVisible();
  await frame.evaluate((node) =>
    (node as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('afterprint')),
  );
  await expect(frame).toHaveCount(0);
  await page.getByRole('button', {name: '关闭', exact: true}).click();
  await expect(page.locator('textarea')).toHaveValue(f2Source);
});
test('F2 downloads the full UTF-8-budgeted ASCII name on ordinary HTTP without changing source', async ({
  page,
}, info) => {
  await install(page);
  await page.route('http://markflow-f2.test/**', async (route) => {
    const url = new URL(route.request().url()),
      response = await route.fetch({url: 'http://127.0.0.1:4173' + url.pathname + url.search});
    await route.fulfill({response});
  });
  await open(page, 'Markdown 源', f2Source, 'http://markflow-f2.test/');
  expect(await page.evaluate(() => isSecureContext)).toBe(false);
  await page.getByLabel('导出文件名称').fill('a'.repeat(300) + '.MD.md');
  const expected = 'a'.repeat(252) + '.md';
  await expect(page.locator('#export-suggested-name')).toHaveText('建议文件名：' + expected);
  const event = page.waitForEvent('download');
  await action(page).click();
  const download = await event;
  expect(download.suggestedFilename()).toBe(expected);
  const path = info.outputPath('f2-original.md');
  await download.saveAs(path);
  expect(await readFile(path, 'utf8')).toBe(f2Source);
  await expect(page.getByText(/已生成并发起下载/)).toBeVisible();
  expect(await page.evaluate(() => window.saveProbe.calls)).toBe(0);
});

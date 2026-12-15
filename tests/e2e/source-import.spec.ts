import {test, expect, type Page} from './fixtures';
import {DEFAULT_THEME, type DocumentRecord} from '@marklflow/engine/src/model/document';
const fixture = (id = 'p1-html'): DocumentRecord => ({
  schemaVersion: 1,
  id,
  revision: 1,
  markdown: '# Imported HTML\n\nOriginal payload.',
  meta: {
    title: 'Imported HTML',
    createdAt: '2026-10-26T00:00:00Z',
    updatedAt: '2026-10-26T00:00:00Z',
  },
  theme: DEFAULT_THEME,
  options: {syntaxProfile: 'commonmark-gfm-v1', mathMode: 'mathml', imageQuality: 80},
});
const text = (name: string, body: string) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(body),
});
const html = (doc: DocumentRecord) =>
  text(
    'source.html',
    '<script id="markflow-source-payload" type="application/json">' +
      Buffer.from(encodeURIComponent(JSON.stringify(doc))).toString('base64') +
      '</script>',
  );
async function ready(page: Page) {
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 30000,
  });
}
async function boot(page: Page) {
  await page.goto('/');
  await ready(page);
  await page.locator('textarea').fill('# ORIGINAL\n\nKeep this source.');
  await page.keyboard.press('ControlOrMeta+s');
  await ready(page);
}
async function results(page: Page) {
  await expect(page.getByRole('button', {name: '关闭导入结果', exact: true})).toBeVisible();
}
async function readStored(page: Page, id: string) {
  return page.evaluate(
    (id) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('markflow_db', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('documents', 'readonly'),
            get = tx.objectStore('documents').get(id);
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error);
          tx.oncomplete = () => db.close();
        };
      }),
    id,
  );
}

test('validates a mixed batch, supports empty Markdown and keeps original drafts on failed imports', async ({
  page,
}) => {
  // **契约 `INV-IMPORT-2`** ⇒⇒ 失败的项不进工作区 ⇒⇒ 工作区里原有的草稿不动 ⇒⇒⇒④
  await boot(page);
  const bad = fixture('bad-assets');
  bad.assets = [
    {
      source: 'image.png',
      mime: 'image/png',
      bytes: 1,
      sha256: '0'.repeat(64),
      data: 'data:image/png;base64,AA==',
    },
  ];
  await page
    .locator('input[type=file]')
    .setInputFiles([
      text('good.md', '# GOOD'),
      text('empty.md', ''),
      text('bad.pdf', 'not markdown'),
      text('bad.html', '<p>No payload</p>'),
      {name: 'invalid.md', mimeType: 'text/plain', buffer: Buffer.from([255])},
      html(bad),
    ]);
  await results(page);
  await expect(page.getByRole('tab')).toHaveCount(3);
  await expect(page.locator('textarea')).toHaveValue('');
  await expect(page.getByRole('alert')).toContainText('仅支持');
  await expect(page.getByRole('alert')).toContainText('UTF-8');
  await expect(page.getByRole('alert')).toContainText('资产清单损坏');
  await page.getByRole('tab', {name: /^ORIGINAL/}).click();
  await expect(page.locator('textarea')).toHaveValue('# ORIGINAL\n\nKeep this source.');
});

test('shows import busy while reading, allows Tab editing and captures the current session on completion', async ({
  page,
}, info) => {
  await boot(page);
  await page.getByRole('button', {name: '新建文档', exact: true}).click();
  await expect(page.getByRole('tab', {name: /新建 Markdown 文档/})).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await ready(page);
  await page.locator('textarea').fill('# SECOND\n\nSecond draft.');
  await ready(page);
  await page.getByRole('tab', {name: /^ORIGINAL/}).click();
  await page.evaluate(() => {
    const read = FileReader.prototype.readAsArrayBuffer;
    let hold = true;
    FileReader.prototype.readAsArrayBuffer = function (file: Blob) {
      if (hold) {
        hold = false;
        setTimeout(() => Reflect.apply(read, this, [file]), 1200);
      } else Reflect.apply(read, this, [file]);
    };
  });
  await page.locator('input[type=file]').setInputFiles(text('delayed.md', '# DELAYED'));
  await expect(page.getByText('正在读取、校验并导入文件…')).toBeVisible();
  await expect(page.getByRole('button', {name: '处理中…', exact: true})).toBeDisabled();
  await expect(page.getByRole('button', {name: '新建文档', exact: true})).toBeDisabled();
  await page.screenshot({path: info.outputPath('import-busy.png')});
  await page.getByRole('tab', {name: /^SECOND/}).click();
  await page.locator('textarea').fill('# SECOND\n\nEdited while file is reading.');
  await results(page);
  await expect(page.locator('textarea')).toHaveValue('# DELAYED');
  await page.getByRole('tab', {name: /^SECOND/}).click();
  await expect(page.locator('textarea')).toHaveValue('# SECOND\n\nEdited while file is reading.');
  await page.locator('textarea').press('Control+z');
  await expect(page.locator('textarea')).toHaveValue('# SECOND\n\nSecond draft.');
});

test('repeated Markdown selection focuses its existing Tab without overwriting edited source', async ({
  page,
}) => {
  await boot(page);
  const input = page.locator('input[type=file]'),
    file = text('same.md', '# SAME\n\nOriginal file.');
  await input.setInputFiles(file);
  await results(page);
  await page.locator('textarea').fill('# LOCAL\n\nLocal edit.');
  await page.keyboard.press('ControlOrMeta+s');
  await page.getByRole('tab', {name: /^ORIGINAL/}).click();
  await input.setInputFiles(file);
  await results(page);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(page.getByRole('tab', {name: /^LOCAL/})).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('textarea')).toHaveValue('# LOCAL\n\nLocal edit.');
  await expect(page.getByRole('status')).toContainText('未覆盖');
});

test('preserves editable HTML identity and reopens the workspace version after its Tab was closed', async ({
  page,
}) => {
  await boot(page);
  const doc = fixture();
  await page.locator('input[type=file]').setInputFiles(html(doc));
  await results(page);
  await page.locator('textarea').fill('# HTML_LOCAL\n\nNew workspace revision.');
  await page.keyboard.press('ControlOrMeta+s');
  await expect
    .poll(async () => JSON.stringify(await readStored(page, doc.id)))
    .toContain('New workspace revision.');
  await page.getByRole('button', {name: '关闭 HTML_LOCAL', exact: true}).click();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await page.locator('input[type=file]').setInputFiles(html(doc));
  await results(page);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(page.locator('textarea')).toHaveValue('# HTML_LOCAL\n\nNew workspace revision.');
  expect(JSON.stringify(await readStored(page, doc.id))).toContain('New workspace revision.');
});

test('a rejected import write keeps existing source and permits a manual retry', async ({page}) => {
  await boot(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    let reject = true;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      const doc = value as {meta?: {title?: string}};
      if (reject && doc.meta?.title === 'retry') {
        reject = false;
        throw new Error('controlled import write failure');
      }
      return key === undefined
        ? Reflect.apply(put, this, [value])
        : Reflect.apply(put, this, [value, key]);
    };
  });
  const file = text('retry.md', '# RETRY');
  await page.locator('input[type=file]').setInputFiles(file);
  await results(page);
  await expect(page.getByRole('alert')).toContainText('controlled import write failure');
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.locator('textarea')).toHaveValue('# ORIGINAL\n\nKeep this source.');
  await page.locator('input[type=file]').setInputFiles(file);
  await results(page);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(page.locator('textarea')).toHaveValue('# RETRY');
});

test('imports and deduplicates Markdown on ordinary insecure HTTP', async ({page}) => {
  await page.route('http://markflow-source.test/**', async (route) => {
    const url = new URL(route.request().url()),
      response = await route.fetch({url: 'http://127.0.0.1:4173' + url.pathname + url.search});
    await route.fulfill({response});
  });
  await page.goto('http://markflow-source.test/');
  await ready(page);
  const input = page.locator('input[type=file]'),
    file = text('http.md', '# HTTP_SOURCE');
  await input.setInputFiles(file);
  await results(page);
  await input.setInputFiles(file);
  await results(page);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(page.locator('textarea')).toHaveValue('# HTTP_SOURCE');
  expect(await page.evaluate(() => isSecureContext)).toBe(false);
});

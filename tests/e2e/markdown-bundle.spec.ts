import {test, expect} from './fixtures';
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import corpus from '../fixtures/export-source/markdown-corpus.json' with {type: 'json'};
import {sourceEditor} from './editor';
test('INV-ART-MDB-1/INV-ART-MDB-2 exports a resource ZIP through the common modal with portable source and verified bytes', async ({
  page,
}, info) => {
  const data =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1S8AAAAASUVORK5CYII=';
  await page.goto('/');
  await sourceEditor(page).fill('# BUNDLE_SOURCE\n\n![image](' + data + ')');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /^Markdown 源/}).check();
  // **打包资源** ⇒⇒ 勾上组内的那个开关 ⇒⇒
  await page.getByRole('checkbox', {name: /连图片与资源一起打包/}).check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const file = info.outputPath('source.zip');
  await (await download).saveAs(file);
  const bytes = await readFile(file);
  // **打包类产物能被 ZIP 解包器打开** ⇒⇒ 契约 `INV-ART-ZIP-1` ✓ ⇒⇒
  expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const zip = await JSZip.loadAsync(bytes);
  const hash = createHash('sha256')
      .update(Buffer.from(data.split(',')[1]!, 'base64'))
      .digest('hex'),
    asset = 'assets/' + hash + '.png';
  // **契约 `INV-ART-MDB-1`** ⇒⇒ 包里有 document.md ⇒⇒ 资源改成包内相对路径 ⇒⇒⇒④
  expect(await zip.file('document.md')!.async('string')).toContain(asset);
  expect(await zip.file(asset)!.async('base64')).toBe(data.split(',')[1]);
  // **契约 `INV-ART-MDB-2`** ⇒⇒ 包里有 manifest.json ⇒⇒ 记着来源与哈希 ⇒⇒⇒④
  expect(await zip.file('manifest.json')!.async('string')).toContain(hash);
  await expect(page.getByText(/已生成并发起下载/)).toBeVisible();
});

test('exports the source verbatim, byte for byte', async ({page}, info) => {
  // **流程用例** ⇒⇒ 只断言**产物的契约** ⇒⇒ 不重复过程 ⇒⇒⇒④（`INV-TEST-1` ✓）⇒⇒⇒④
  // **契约 `INV-ART-MD-1`** ⇒⇒ 源文**逐字** ⇒⇒ 行尾、空白都不改 ✓ ⇒⇒⇒④
  // **同一份样本** ⇒⇒ 与打包层的层用例**同一份** ⇒⇒⇒④（D6 ✓ ⇒⇒ `INV-TEST-3` ✓）⇒⇒⇒④
  await page.goto('/');
  // **走文件导入** ⇒⇒ textarea 会把 CRLF 规范化成 LF ⇒⇒ 那样就不是"逐字"了 ⇒⇒⇒④
  const source = info.outputPath('source.md');
  await writeFile(source, corpus.markdown, 'utf-8');
  await page.locator('input[type=file]').setInputFiles({
    name: 'source.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(corpus.markdown),
  });
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /^Markdown 源/}).check();
  // **不打包资源** ⇒⇒ 那就是**源文**那个产物 ⇒⇒⇒④
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const file = info.outputPath('source.md');
  await (await download).saveAs(file);
  const bytes = await readFile(file);
  expect(bytes.toString('utf-8')).toBe(corpus.markdown);
  // **后缀是产物契约里的那个** ⇒⇒⇒④
  expect((await download).suggestedFilename()).toMatch(/\.md$/);
});
test('keeps raw HTML wrapper boundaries and source formatting in the resource ZIP', async ({
  page,
}, info) => {
  const data =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1S8AAAAASUVORK5CYII=';
  const source =
    '<div class="wrapper">\r\n<IMG SRC=\'' +
    data +
    '\' alt="a > b">\r\n\r\n# Inner heading\r\n\r\n</div>\r\n';
  // Import, rather than textarea.fill, to retain the original CRLF source bytes.
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page
    .locator('input[type=file]')
    .setInputFiles({name: 'wrapper.md', mimeType: 'text/markdown', buffer: Buffer.from(source)});
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /^Markdown 源/}).check();
  // **打包资源** ⇒⇒ 勾上组内的那个开关 ⇒⇒
  await page.getByRole('checkbox', {name: /连图片与资源一起打包/}).check();
  const wait = page.waitForEvent('download');
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  const path = info.outputPath('wrapper.zip');
  await (await wait).saveAs(path);
  const zip = await JSZip.loadAsync(await readFile(path)),
    hash = createHash('sha256')
      .update(Buffer.from(data.split(',')[1]!, 'base64'))
      .digest('hex');
  expect(await zip.file('document.md')!.async('string')).toBe(
    source.replace(data, 'assets/' + hash + '.png'),
  );
});

// Exercise the existing download path; picker capability is covered separately.
test.beforeEach(async ({page}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', {value: undefined, configurable: true}),
  );
});

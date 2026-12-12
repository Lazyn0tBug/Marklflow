import {writeFile} from 'node:fs/promises';
import {test, expect} from './fixtures';
declare global {
  interface Window {
    releasePdfPreview?: () => void;
  }
}
const source = [
  '# PDF_SOURCE',
  '',
  ...Array.from(
    {length: 4},
    (_, i) =>
      '## Section ' +
      i +
      '\n\n' +
      Array.from(
        {length: 12},
        (_, j) => 'PDF paragraph ' + i + '_' + j + ' 中文正文 selectable text. '.repeat(3),
      ).join('\n\n'),
  ),
  '',
  '$$x^2+1$$',
  '',
  '```mermaid',
  'graph LR; A-->B;',
  '```',
  '',
  'PDF_FINAL_MARKER',
].join('\n');
for (const mode of ['flow', 'a4', 'hidden'] as const)
  test('exports A4 from ' + mode + ' without a PDF preview step', async ({page}, info) => {
    await page.addInitScript(() => {
      document.addEventListener(
        'load',
        (event) => {
          if (event.target instanceof HTMLIFrameElement) {
            const frame = event.target;
            frame.contentWindow!.print = () => frame.setAttribute('data-delivered', 'true');
          }
        },
        true,
      );
    });
    await page.goto('/');
    await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
    await page.locator('textarea').fill(source);
    await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
    if (mode === 'a4') {
      await page.getByRole('button', {name: '分页', exact: true}).click();
      await expect(page.locator('[data-pagination-state]')).toHaveAttribute(
        'data-pagination-state',
        'ready',
        {timeout: 60000},
      );
    }
    if (mode === 'hidden') await page.getByRole('button', {name: '预览', exact: true}).click();
    await page.getByRole('button', {name: '导出', exact: true}).click();
    await page.getByRole('radio', {name: /PDF 文档/}).check();
    await page.getByLabel('导出文件名称').fill('自定义 PDF 文件名');
    await expect(page.getByText('打印预览', {exact: true})).toHaveCount(0);
    await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
    const frame = page.locator('iframe[data-pdf-print-host]');
    await expect(frame).toHaveAttribute('data-delivered', 'true', {timeout: 60000});
    expect(await frame.evaluate((el) => (el as HTMLIFrameElement).contentDocument!.title)).toBe(
      '自定义 PDF 文件名',
    );
    const body = page.frameLocator('iframe[data-pdf-print-host]').locator('body');
    await expect(body).toContainText('PDF_FINAL_MARKER');
    const count = Number(await body.getAttribute('data-export-pages'));
    expect(count).toBeGreaterThan(1);
    await expect(
      page.frameLocator('iframe[data-pdf-print-host]').locator('.pagedjs_page'),
    ).toHaveCount(count);
    await expect(page.getByText(/PDF导出已交由浏览器处理/)).toBeVisible();
    if (mode === 'hidden') {
      await expect(page.locator('[data-view=html]')).toHaveCount(0);
      const html = await frame.evaluate(
          (el) => (el as HTMLIFrameElement).contentDocument!.documentElement.outerHTML,
        ),
        proof = await page.context().newPage();
      await proof.setContent(html);
      await proof.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((image) => image.decode()));
      });
      await proof.pdf({
        path: info.outputPath('a4-export.pdf'),
        preferCSSPageSize: true,
        printBackground: true,
      });
      await proof.close();
      await writeFile(
        info.outputPath('a4-export-meta.json'),
        JSON.stringify({expectedPages: count, sourceEnd: 'PDF_FINAL_MARKER'}),
      );
      await page.screenshot({path: info.outputPath('unified-export.png')});
    }
    await frame.evaluate((el) =>
      (el as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('afterprint')),
    );
    await expect(frame).toHaveCount(0);
  });
test('exports frozen source while its workbench preview is still pending', async ({page}) => {
  await page.addInitScript(() => {
    document.addEventListener(
      'load',
      (event) => {
        if (event.target instanceof HTMLIFrameElement) {
          const frame = event.target;
          frame.contentWindow!.print = () => frame.setAttribute('data-delivered', 'true');
        }
      },
      true,
    );
  });
  await page.goto('/');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'ready');
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    let hold = true;
    Worker.prototype.postMessage = function (
      message: unknown,
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      if (hold) {
        hold = false;
        window.releasePdfPreview = () => Reflect.apply(post, this, [message, options]);
      } else Reflect.apply(post, this, [message, options]);
    };
  });
  await page.locator('textarea').fill('# PENDING_PDF_SOURCE\n\nPDF_PENDING_FINAL');
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'pending');
  await page.getByRole('button', {name: '导出', exact: true}).click();
  await page.getByRole('radio', {name: /PDF 文档/}).check();
  await page.getByRole('button', {name: '立即导出并保存', exact: true}).click();
  await expect(page.locator('iframe[data-pdf-print-host]')).toHaveAttribute(
    'data-delivered',
    'true',
    {timeout: 60000},
  );
  await expect(page.frameLocator('iframe[data-pdf-print-host]').locator('body')).toContainText(
    'PDF_PENDING_FINAL',
  );
  await expect(page.locator('[data-render-state]')).toHaveAttribute('data-render-state', 'pending');
  await page.evaluate(() => window.releasePdfPreview?.());
  await page
    .locator('iframe')
    .evaluate((el) =>
      (el as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('afterprint')),
    );
});

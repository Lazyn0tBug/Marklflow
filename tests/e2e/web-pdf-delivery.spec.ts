import {test, expect} from './fixtures';
import {z} from 'zod';
const reportSchema = z.object({
  beforeprintObserved: z.literal(true),
  exportBusyAtNativeCall: z.literal(true),
  domStagesAtNativeCall: z.literal(0),
  domAtNativeCall: z.object({
    active: z.undefined().optional(),
    waiting: z.array(z.string()).length(0),
    blocked: z.literal(false),
  }),
  busy: z.literal(false),
  saveObservedByApplication: z.literal(false),
  // **交出去了 ≠ 写成了** ⇒⇒ 那是"handed-off" ⇒⇒ ⇒④
  result: z.object({status: z.literal('handed-off'), revision: z.literal(1), message: z.string()}),
});
test('Web PDF adapter hands off frozen HTML without holding the shared DOM step', async ({
  page,
}, info) => {
  await page.addInitScript(() =>
    document.addEventListener(
      'load',
      (event) => {
        if (
          !(event.target instanceof HTMLIFrameElement) ||
          !event.target.hasAttribute('data-pdf-print-host')
        )
          return;
        const frame = event.target;
        frame.contentWindow!.print = () => {
          frame.contentWindow!.dispatchEvent(new Event('beforeprint'));
          frame.setAttribute('data-native-called', 'true');
        };
      },
      true,
    ),
  );
  await page.goto('http://127.0.0.1:4176/tests/fixtures/architecture/web-native-pdf-probe.html');
  await page.locator('#svg').click();
  const output = page.locator('[data-state]');
  await expect(output).toHaveAttribute('data-state', 'completed', {timeout: 60000});
  const raw = (await output.textContent()) || '{}',
    report = reportSchema.parse(JSON.parse(raw));
  // **契约 `INV-ART-PDF-1`** ⇒⇒ Web 根只说"交出去了" ⇒⇒ 不冒充已保存 ⇒⇒ ⇒④
  // ⇒⇒ ⇒④ ⇒⇒ **不承诺取消提示**（浏览器判不出打印还是取消 ✓）⇒⇒ ⇒④
  expect(report.result.message).toContain('已提交 PDF 输出请求');
  expect(report.result.message).not.toContain('已保存');
  await info.attach('web-pdf-delivery.json', {body: raw, contentType: 'application/json'});
  const frame = page.locator('iframe[data-pdf-print-host]');
  await expect(frame).toHaveAttribute('data-native-called', 'true');
  await expect(page.frameLocator('iframe[data-pdf-print-host]').locator('body')).toContainText(
    'EXW0_FINAL_MARKER',
  );
  await frame.evaluate((element) =>
    (element as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('afterprint')),
  );
  await expect(frame).toHaveCount(0);
});

test('focus failure cleans the Web delivery host and permits an explicit retry', async ({page}) => {
  await page.addInitScript(() =>
    document.addEventListener(
      'load',
      (event) => {
        if (
          !(event.target instanceof HTMLIFrameElement) ||
          !event.target.hasAttribute('data-pdf-print-host')
        )
          return;
        const frame = event.target;
        frame.contentWindow!.focus = () => {
          if (!document.documentElement.hasAttribute('data-retry'))
            throw new Error('native-focus-failed');
        };
        frame.contentWindow!.print = () => {
          frame.setAttribute('data-native-called', 'true');
        };
      },
      true,
    ),
  );
  await page.goto('http://127.0.0.1:4176/tests/fixtures/architecture/web-native-pdf-probe.html');
  await page.locator('#svg').click();
  const output = page.locator('[data-state]'),
    frame = page.locator('iframe[data-pdf-print-host]');
  await expect(output).toHaveAttribute('data-state', 'error', {timeout: 60000});
  expect(JSON.parse((await output.textContent()) || '{}')).toMatchObject({
    busy: false,
    error: 'Error: native-focus-failed',
    remainingFrames: 0,
  });
  await expect(frame).toHaveCount(0);
  await page.evaluate(() => document.documentElement.setAttribute('data-retry', 'true'));
  await page.locator('#svg').click();
  await expect(output).toHaveAttribute('data-state', 'completed', {timeout: 60000});
  await expect(frame).toHaveAttribute('data-native-called', 'true');
  await frame.evaluate((element) =>
    (element as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('afterprint')),
  );
  await expect(frame).toHaveCount(0);
});

test('pagehide cleanup remains safe when a later PDF is handed off', async ({page}) => {
  await page.addInitScript(() =>
    document.addEventListener(
      'load',
      (event) => {
        if (
          event.target instanceof HTMLIFrameElement &&
          event.target.hasAttribute('data-pdf-print-host')
        )
          event.target.contentWindow!.print = () => {};
      },
      true,
    ),
  );
  await page.goto('http://127.0.0.1:4176/tests/fixtures/architecture/web-native-pdf-probe.html');
  const output = page.locator('[data-state]'),
    frame = page.locator('iframe[data-pdf-print-host]');
  await page.locator('#svg').click();
  await expect(output).toHaveAttribute('data-state', 'completed', {timeout: 60000});
  await expect(frame).toHaveCount(1);
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true})),
  );
  await expect(frame).toHaveCount(0);
  await page.locator('#mathml').click();
  await expect(output).toHaveAttribute('data-state', 'completed', {timeout: 60000});
  await expect(frame).toHaveCount(1);
  await frame.evaluate((element) =>
    (element as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('afterprint')),
  );
  await expect(frame).toHaveCount(0);
  expect(JSON.parse((await output.textContent()) || '{}')).toMatchObject({
    busy: false,
    saveObservedByApplication: false,
  });
});

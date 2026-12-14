import {writeFile} from 'node:fs/promises';
import {test, expect} from './fixtures';
import {
  pdfName,
  rowMarkers,
  paragraphMarkers,
} from '../fixtures/architecture/web-native-pdf-source';
for (const environment of ['development', 'built', 'http'] as const)
  for (const mathMode of ['mathml', 'svg'] as const)
    test(`Web native PDF handoff baseline ${environment} ${mathMode}`, async ({page}, info) => {
      // Observe production handoff without opening an OS modal in unattended tests.
      // This interception is never reported as a saved native PDF.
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
                frame.setAttribute('data-test-handoff', 'true');
              };
            }
          },
          true,
        ),
      );
      if (environment === 'http')
        await page.route('http://markflow-native.test/**', async (route) => {
          const url = new URL(route.request().url()),
            response = await route.fetch({
              url: 'http://127.0.0.1:4176' + url.pathname + url.search,
            });
          await route.fulfill({response});
        });
      const origin =
        environment === 'development'
          ? 'http://127.0.0.1:4175'
          : environment === 'built'
            ? 'http://127.0.0.1:4176'
            : 'http://markflow-native.test';
      await page.goto(origin + '/tests/fixtures/architecture/web-native-pdf-probe.html');
      await page.locator('#' + mathMode).click();
      const output = page.locator('[data-state]');
      await expect(output).toHaveAttribute('data-state', 'completed', {timeout: 60000});
      await expect(output).toContainText('htmlSha256');
      const raw = (await output.textContent()) || '{}';
      const report: unknown = JSON.parse(raw);
      expect(report).toMatchObject({
        mathMode,
        jobTitle: pdfName + ' ' + mathMode,
        missingRows: [],
        missingParagraphs: [],
        finalMarker: true,
        laterSourcePresent: false,
        busy: false,
        saveObservedByApplication: false,
        // **Web 根交出去了 ⇒⇒ 结果未知** ⇒⇒ 那不是 completed ⇒⇒ ⇒④
        result: {status: 'handed-off', revision: 1},
      });
      await info.attach('handoff-observation.json', {body: raw, contentType: 'application/json'});
      const frame = page.locator('iframe[data-pdf-print-host]');
      await expect(frame).toHaveAttribute('data-test-handoff', 'true');
      const inspected = await frame.evaluate((element) => {
        const doc = (element as HTMLIFrameElement).contentDocument!;
        return {
          html: doc.documentElement.outerHTML,
          text: doc.body.textContent || '',
          expectedPages: Number(doc.body.dataset.exportPages),
          actualPages: doc.querySelectorAll('.pagedjs_page').length,
          mathRoots: [...doc.querySelectorAll('math')].map((node) => ({
            display: getComputedStyle(node).display,
            visibility: getComputedStyle(node).visibility,
            width: node.getBoundingClientRect().width,
            height: node.getBoundingClientRect().height,
          })),
          fractions: [...doc.querySelectorAll('math[display=block] mfrac')].map((node) => {
            const numerator = node.children[0]!.getBoundingClientRect(),
              denominator = node.children[1]!.getBoundingClientRect();
            return {
              width: node.getBoundingClientRect().width,
              available: node.closest('article')!.getBoundingClientRect().width,
              numeratorCenterY: numerator.y + numerator.height / 2,
              denominatorCenterY: denominator.y + denominator.height / 2,
            };
          }),
          math: doc.querySelectorAll('[data-mf-math-id]').length,
          svg: doc.querySelectorAll('svg').length,
          missingTargets: [...doc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
            .filter((link) => !doc.getElementById(link.getAttribute('href')!.slice(1)))
            .map((link) => link.getAttribute('href')),
        };
      });
      expect(inspected.actualPages).toBe(inspected.expectedPages);
      expect(inspected.actualPages).toBeGreaterThan(2);
      expect(inspected.math).toBe(2);
      expect(inspected.svg).toBeGreaterThanOrEqual(mathMode === 'svg' ? 4 : 2);
      expect(inspected.missingTargets).toEqual([]);
      if (mathMode === 'mathml') {
        expect(inspected.mathRoots).toHaveLength(2);
        for (const math of inspected.mathRoots) {
          expect(math.width).toBeGreaterThan(0);
          expect(math.height).toBeGreaterThan(0);
          expect(math.visibility).toBe('visible');
          expect(math.display).toContain('math');
        }
        expect(inspected.fractions).toHaveLength(1);
        for (const fraction of inspected.fractions) {
          expect(fraction.width).toBeGreaterThan(0);
          expect(fraction.width).toBeLessThan(fraction.available / 2);
          expect(fraction.numeratorCenterY).toBeLessThan(fraction.denominatorCenterY);
        }
      }
      for (const marker of [...rowMarkers, ...paragraphMarkers, 'CJK_CHECK', 'EXW0_FINAL_MARKER'])
        expect(inspected.text).toContain(marker);
      expect(inspected.text).not.toContain('EXW0_LATER_SOURCE');
      await writeFile(info.outputPath('frozen-paged.html'), inspected.html);
      await writeFile(info.outputPath('handoff-observation.json'), raw);
      await info.attach('layout-geometry.json', {
        body: JSON.stringify({
          mathMode,
          mathRoots: inspected.mathRoots,
          fractions: inspected.fractions,
        }),
        contentType: 'application/json',
      });
      if (environment === 'built') {
        // Existing test browser only: useful content preflight, NOT native/system-save evidence.
        const proof = await page.context().newPage();
        await proof.setContent(inspected.html);
        await proof.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map((image) => image.decode()));
        });
        await proof.pdf({
          path: info.outputPath('automated-preflight.pdf'),
          preferCSSPageSize: true,
          printBackground: true,
        });
        await proof.close();
      }
      // The host survives the closed dialog briefly so the system spooler can flush the captured document.
      await frame.evaluate((element) =>
        (element as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('afterprint')),
      );
      await expect(frame).toHaveCount(0);
      await expect
        .poll(async () => {
          const report: unknown = JSON.parse((await output.textContent()) || '{}');
          return report;
        })
        .toMatchObject({
          remainingFrames: 1,
          settledFrames: 0,
          afterprintObserved: true,
          busy: false,
          saveObservedByApplication: false,
        });
      if (environment === 'http') expect(await page.evaluate(() => isSecureContext)).toBe(false);
    });

test('native print invocation failure cleans the actual delivery frame and releases busy', async ({
  page,
}) => {
  await page.addInitScript(() =>
    document.addEventListener(
      'load',
      (event) => {
        if (
          event.target instanceof HTMLIFrameElement &&
          event.target.hasAttribute('data-pdf-print-host')
        )
          event.target.contentWindow!.print = () => {
            throw new Error('native-handoff-failed');
          };
      },
      true,
    ),
  );
  await page.goto('http://127.0.0.1:4176/tests/fixtures/architecture/web-native-pdf-probe.html');
  await page.locator('#svg').click();
  const output = page.locator('[data-state]');
  await expect(output).toHaveAttribute('data-state', 'error', {timeout: 60000});
  const report: unknown = JSON.parse((await output.textContent()) || '{}');
  expect(report).toMatchObject({
    error: 'Error: native-handoff-failed',
    busy: false,
    remainingFrames: 0,
    saveObservedByApplication: false,
  });
  expect(report).not.toHaveProperty('result');
  await expect(page.locator('iframe[data-pdf-print-host]')).toHaveCount(0);
});

test('leaving during native frame readiness aborts delivery and removes the host', async ({
  page,
}) => {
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
          frame.setAttribute('data-unexpected-print', 'true');
        };
        Object.defineProperty(frame.contentDocument!.fonts, 'ready', {
          value: new Promise<void>(() => {}),
        });
        setTimeout(
          () => window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true})),
          0,
        );
      },
      true,
    ),
  );
  await page.goto('http://127.0.0.1:4176/tests/fixtures/architecture/web-native-pdf-probe.html');
  await page.locator('#svg').click();
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', 'error', {
    timeout: 5000,
  });
  await expect(page.locator('iframe[data-pdf-print-host]')).toHaveCount(0);
  const report: unknown = JSON.parse((await page.locator('[data-state]').textContent()) || '{}');
  expect(report).toMatchObject({
    busy: false,
    remainingFrames: 0,
    error: 'Error: PDF导出页面已离开',
  });
  expect(report).not.toHaveProperty('result');
});

test('page departure after native handoff removes the delivery frame without claiming a saved file', async ({
  page,
}) => {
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
  await page.locator('#svg').click();
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', 'completed', {
    timeout: 60000,
  });
  await expect(page.locator('iframe[data-pdf-print-host]')).toHaveCount(1);
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true})),
  );
  await expect(page.locator('iframe[data-pdf-print-host]')).toHaveCount(0);
  const report: unknown = JSON.parse((await page.locator('[data-state]').textContent()) || '{}');
  expect(report).toMatchObject({
    saveObservedByApplication: false,
    // **Web 根交出去了 ⇒⇒ 结果未知** ⇒⇒ 那不是 completed ⇒⇒ ⇒④
    result: {status: 'handed-off'},
    pagehideObserved: true,
    remainingFrames: 0,
  });
});

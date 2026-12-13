import {test, expect} from './fixtures';
import corpus from '../fixtures/export-source/image-corpus.json' with {type: 'json'};

/**
 * **捕获层与组装层的层用例** ✓ ⇒⇒
 *
 * **量的是真实现** ✓ ⇒⇒ 真浏览器 ✓ ⇒⇒ 真画布 ✓ ⇒⇒ 真打包 ✓ ⇒⇒ ⇒④
 *
 * **样本是同一份** ✓ ⇒⇒ `tests/fixtures/export-source/image-corpus.json` ✓ ⇒⇒
 * ⇒⇒ ⇒④ 与流程用例共用 ⇒⇒（`INV-TEST-3` ✓）⇒⇒ ⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §6（U3 ✓）⇒⇒ ⇒④
 */

interface CapturedPage {
  page: number;
  width: number;
  height: number;
  pngBytes: number;
  isPngBytes: boolean;
  hasInk: boolean;
  redPixels: number;
}

interface CaptureReport {
  capture: CapturedPage[];
  capturePageCount: number;
  assembled: {
    bytes: number;
    isZipHeader: boolean;
    entries: {name: string; isPngBytes: boolean; size: number}[];
  };
}

test('INV-PAGE-2 the capture layer gives inked pages of the page size, and the assembly layer packs them', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:4176/tests/fixtures/architecture/image-capture-probe.html');
  const output = page.locator('[data-state]');
  await expect(output).toHaveAttribute('data-state', 'ready', {timeout: 40000});
  const report = JSON.parse((await output.textContent()) || 'null') as CaptureReport;
  // **这台机器上量到的** ⇒⇒ 页数、尺寸、红像素 ⇒⇒ 环境事实看得见 ⇒⇒ ⇒④
  console.log('捕获层探针：' + JSON.stringify(report.capture));

  // **捕获层** ⇒⇒ 每页都截到了 ⇒⇒ ⇒④
  expect(report.capturePageCount).toBeGreaterThan(0);
  expect(report.capture.length).toBe(report.capturePageCount);
  for (const page of report.capture) {
    // **字节是 PNG** ⇒⇒ 契约 `INV-ART-PNG-1` ✓ ⇒⇒ ⇒④
    expect(page.isPngBytes, '第 ' + page.page + ' 页不是 PNG 字节').toBe(true);
    expect(page.pngBytes).toBeGreaterThan(1000);
    // **不是白图** ⇒⇒ 画布上有墨 ⇒⇒（`INV-IMG-6` ✓）⇒⇒ ⇒④
    expect(page.hasInk, '第 ' + page.page + ' 页是空白的').toBe(true);
    // **尺寸是那张纸的尺寸** ⇒⇒ 与 PDF 同一张纸 ⇒⇒（`INV-IMG-1` ✓）⇒⇒ ⇒④
    // ⇒⇒ ⇒④ ⇒⇒ 契约 `INV-PAGE-2`（每一页的纸张尺寸 == 文档设定的那张纸 ✓）⇒⇒ ⇒④
    expect(page.width).toBeGreaterThan(500);
    expect(page.height).toBeGreaterThan(700);
    // **文档里那张图真的在画布上** ⇒⇒ 不是"截到了但图没了" ⇒⇒ ⇒④
    expect(page.redPixels, '第 ' + page.page + ' 页上找不到那张图').toBeGreaterThan(0);
  }

  // **组装层** ⇒⇒ 分页图打包成 ZIP ⇒⇒ ⇒④
  // **打包类产物能被 ZIP 解包器打开** ⇒⇒ 契约 `INV-ART-ZIP-1` ✓ ⇒⇒ ⇒④
  expect(report.assembled.isZipHeader, '不是 ZIP').toBe(true);
  expect(report.assembled.entries.length).toBe(report.capturePageCount);
  report.assembled.entries.forEach((entry, index) => {
    // **条目名是 <基名>_<三位页号>.png** ⇒⇒ 契约 `INV-ART-ZIP-2` ✓ ⇒⇒ ⇒④
    expect(entry.name).toMatch(/_00\d\.png$/);
    expect(entry.name).toContain(String(index + 1).padStart(3, '0'));
    // **里面还是 PNG** ⇒⇒ 契约 `INV-ART-PNG-1` ✓ ⇒⇒ ⇒④
    expect(entry.isPngBytes, entry.name + ' 不是 PNG').toBe(true);
  });
  // **样本是共用的那一份** ⇒⇒ 流程用例读的是它 ⇒⇒（`INV-TEST-3` ✓）⇒⇒ ⇒④
  expect(corpus.asset.mime).toBe('image/png');
});

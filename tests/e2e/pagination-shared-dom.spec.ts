import {test, expect} from './fixtures';
import {writeFile} from 'node:fs/promises';
import {z} from 'zod';
const artifact = z.object({
  total: z.number(),
  pageElements: z.number(),
  text: z.string().nullable(),
  math: z.number(),
  svg: z.number(),
  images: z.number(),
  mapped: z.number(),
  validMap: z.boolean(),
  lastMapped: z.boolean(),
  css: z.boolean(),
  cssBytes: z.number(),
});
const schema = z.object({
  first: artifact,
  recovered: artifact,
  cancelled: z.string(),
  wasCancelled: z.boolean(),
  baselineStyles: z.number(),
  styleCount: z.number(),
  hosts: z.number(),
  dom: z.object({waiting: z.array(z.string()), blocked: z.boolean()}),
  dimensions: z.object({width: z.number(), height: z.number()}),
  secure: z.boolean(),
});
for (const environment of ['development', 'built', 'http'] as const)
  test(`INV-PAGE-1/INV-PAGE-3/INV-PAGE-4 Paged.js returns complete mapped A4 artifacts and cleans shared DOM in ${environment}`, async ({
    page,
  }, testInfo) => {
    if (environment === 'http')
      await page.route('http://markflow-pagination.test/**', async (route) => {
        const url = new URL(route.request().url()),
          response = await route.fetch({url: 'http://127.0.0.1:4176' + url.pathname + url.search});
        await route.fulfill({response});
      });
    const origin =
      environment === 'development'
        ? 'http://127.0.0.1:4175'
        : environment === 'built'
          ? 'http://127.0.0.1:4176'
          : 'http://markflow-pagination.test';
    await page.goto(origin + '/tests/fixtures/architecture/pagination-dom-probe.html');
    const output = page.locator('[data-state]');
    await expect(output).toHaveAttribute('data-state', 'ready', {timeout: 50000});
    const raw = (await output.textContent()) || 'null';
    await writeFile(testInfo.outputPath('pagination-dom-report.json'), raw);
    const report = schema.parse(JSON.parse(raw));
    expect(report).toMatchObject({
      wasCancelled: true,
      hosts: 0,
      dom: {waiting: [], blocked: false},
    });
    expect(report.dom).not.toHaveProperty('active');
    expect(report.cancelled).toMatch(/cancelled|已取消/);
    // **契约 `INV-PAGE-4`** ⇒⇒ 分页宿主不留残骸 ⇒⇒ 样式回到基线 ⇒⇒ ⇒④
    expect(report.styleCount).toBe(report.baselineStyles);
    for (const result of [report.first, report.recovered]) {
      // **契约 `INV-PAGE-1`** ⇒⇒ 页数 == 页面里数出来的页数 ⇒⇒ 少一页就是没分完 ⇒⇒ ⇒④
      expect(result.total).toBeGreaterThan(1);
      expect(result.pageElements).toBe(result.total);
      // **契约 `INV-PAGE-3`** ⇒⇒ 页里带着正文与行号映射 ⇒⇒ ⇒④
      expect(result).toMatchObject({validMap: true, lastMapped: true, css: true});
      expect(result.math).toBeGreaterThan(0);
      expect(result.svg).toBeGreaterThanOrEqual(2);
      expect(result.images).toBeGreaterThan(0);
      for (const value of ['TABLE_49', 'CODE_69', 'FINAL_A4_END'])
        expect(result.text).toContain(value);
      expect(result.text).not.toContain('MUTATED_AFTER_START');
    }
    expect(report.dimensions.width).toBeGreaterThan(700);
    expect(report.dimensions.width).toBeLessThan(900);
    expect(report.dimensions.height).toBeGreaterThan(1000);
    expect(report.dimensions.height).toBeLessThan(1200);
    if (environment === 'http') expect(report.secure).toBe(false);
  });

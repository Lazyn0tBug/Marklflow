import {test, expect} from './fixtures';
import corpus from '../fixtures/export-source/docx-corpus.json' with {type: 'json'};

/**
 * **DOCX 生成层的层用例** ✓ ⇒⇒
 *
 * **量的是真实现** ✓ ⇒⇒ 真浏览器 ✓ ⇒⇒ 真 OOXML 包 ✓ ⇒⇒ ⇒④
 *
 * **样本是共用的那一份** ✓ ⇒⇒ `tests/fixtures/export-source/docx-corpus.json` ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 与流程用例共用 ⇒⇒（`INV-TEST-3` ✓）⇒⇒ ⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §6（U6a ✓）⇒⇒ ⇒④
 */

interface DocxReport {
  bytes: number;
  isZipHeader: boolean;
  entries: string[];
  firstEntry: string;
  hasContentTypes: boolean;
  hasDocumentXml: boolean;
  documentXmlLength: number;
  documentXmlText: string;
  media: string[];
  issues: {nodeId: string; adaptation: string; message: string}[];
}

test('INV-ART-DOCX-1/INV-ART-DOCX-2/INV-ART-DOCX-3 the DOCX generation layer yields an OOXML package with the text inside', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:4176/tests/fixtures/architecture/docx-generate-probe.html');
  const output = page.locator('[data-state]');
  await expect(output).toHaveAttribute('data-state', 'ready', {timeout: 40000});
  const report = JSON.parse((await output.textContent()) || 'null') as DocxReport;
  console.log('DOCX 生成层：' + JSON.stringify({entries: report.entries, issues: report.issues}));

  // **契约 `INV-ART-DOCX-1`** ⇒⇒ OOXML 包 ⇒⇒ 是 ZIP ⇒⇒ 且**含**那两个部件 ⇒⇒ ⇒④
  // ⇒⇒ ⇒④ **条目顺序不是契约** ✓ ⇒⇒ 那是实现细节 ⇒⇒ 实测顺序见记录 ✓ ⇒⇒ ⇒④
  expect(report.isZipHeader, '不是 ZIP').toBe(true);
  expect(report.hasContentTypes).toBe(true);
  // **契约 `INV-ART-DOCX-2`** ⇒⇒ 包里有 `word/document.xml` ⇒⇒ 正文在里面 ⇒⇒ ⇒④
  expect(report.hasDocumentXml).toBe(true);
  expect(report.documentXmlLength).toBeGreaterThan(100);
  for (const text of corpus.expectedText) {
    expect(report.documentXmlText, '正文里没有「' + text + '」').toContain(text);
  }
  // **契约 `INV-ART-DOCX-3`** ⇒⇒ 公式降级成图片 ⇒⇒ 包里有 `word/media/` 下的图 ⇒⇒ ⇒④
  expect(report.issues.length, '这份样本没有触发降级').toBeGreaterThan(0);
  expect(report.media.length, '降级成图片却没有 media').toBeGreaterThan(0);
});

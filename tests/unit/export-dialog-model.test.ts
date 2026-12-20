// @vitest-environment node
import {readFile} from 'node:fs/promises';
import {describe, expect, it} from 'vitest';
import type {OutputIssue} from '@marklflow/engine/model';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {
  canSubmitExport,
  clampExportSelectionForPageCount,
  classifyExportOutcome,
  createInitialExportSelection,
  docxIssueKey,
  effectiveImageScope,
  exportTargetDescription,
  exportTargetDescriptors,
  exportTargetFullTitle,
  exportTargetProduct,
  isDocxBlocked,
  isPreconsentedDocxMatch,
  isWholeImageTooLong,
  nativePdfBlockReason,
  resolvePreconsentedDocxKey,
  selectExportImageScope,
  selectExportTargetCard,
  selectedExportFormat,
  targetCardForTarget,
  wholeImageLimitNote,
} from '../../src/application/exports/exportDialog';

describe('export dialog pure model', () => {
  it('stays pure and enforces that ExportModal never imports concrete platform export services', async () => {
    const dialogSource = await readFile('src/application/exports/exportDialog.ts', 'utf8');
    expect(checkModuleSource('src/application/exports/exportDialog.ts', dialogSource)).toEqual([]);

    expect(
      checkModuleSource('src/application/exports/exportDialog.ts', 'import React from "react"'),
    ).not.toEqual([]);
    expect(
      checkModuleSource(
        'src/application/exports/exportDialog.ts',
        'import {webExportService} from "../../platform/web/exportService"',
      ),
    ).not.toEqual([]);
    expect(
      checkModuleSource('src/application/exports/exportDialog.ts', 'const el = document.body;'),
    ).not.toEqual([]);

    const modalSource = await readFile('src/components/export/ExportModal.tsx', 'utf8');
    expect(checkModuleSource('src/components/export/ExportModal.tsx', modalSource)).toEqual([]);
    expect(
      checkModuleSource(
        'src/components/export/ExportModal.tsx',
        'import {webExportService} from "@/src/platform/web/exportService"',
      ),
    ).not.toEqual([]);
    expect(
      checkModuleSource(
        'src/components/export/ExportModal.tsx',
        'import {nativeExportService} from "@/src/platform/tauri/exportService"',
      ),
    ).not.toEqual([]);
  });

  it('maps five target cards and options cleanly to all ten export formats', () => {
    const base = createInitialExportSelection();
    expect(selectedExportFormat(base)).toBe('editable-html');
    expect(selectedExportFormat({...base, includeSourcePayload: false})).toBe('reading-html');

    const pdf = selectExportTargetCard(base, 'pdf', 2);
    expect(selectedExportFormat(pdf)).toBe('print-pdf');

    const docx = selectExportTargetCard(base, 'docx', 2);
    expect(selectedExportFormat(docx)).toBe('docx');

    const md = selectExportTargetCard(base, 'markdown', 2);
    expect(selectedExportFormat(md)).toBe('markdown');
    expect(selectedExportFormat({...md, includeAssets: true})).toBe('markdown-bundle');

    const imgPagesPng = selectExportTargetCard(base, 'image', 2);
    expect(imgPagesPng.target).toBe('image-pages');
    expect(targetCardForTarget(imgPagesPng.target)).toBe('image');
    expect(selectedExportFormat(imgPagesPng)).toBe('image-pages-png');
    expect(selectedExportFormat({...imgPagesPng, imageCodec: 'avif'})).toBe('image-pages-avif');

    const imgWholePng = selectExportImageScope(imgPagesPng, 'whole');
    expect(imgWholePng.target).toBe('image-whole');
    expect(targetCardForTarget(imgWholePng.target)).toBe('image');
    expect(selectedExportFormat(imgWholePng)).toBe('image-png');
    // INV-IMG-8: image codec is shared across whole and pages scopes.
    const imgWholeAvif = {...imgWholePng, imageCodec: 'avif' as const};
    expect(selectedExportFormat(imgWholeAvif)).toBe('image-avif');
    expect(selectedExportFormat(selectExportImageScope(imgWholeAvif, 'pages'))).toBe(
      'image-pages-avif',
    );
  });

  it('clamps whole-image scope when page count exceeds the limit (INV-IMG-2)', () => {
    expect(isWholeImageTooLong(undefined)).toBe(false);
    expect(isWholeImageTooLong(5)).toBe(false);
    expect(isWholeImageTooLong(6)).toBe(true);
    expect(wholeImageLimitNote(5)).toBeUndefined();
    expect(wholeImageLimitNote(8)).toContain('本文 8 页');

    expect(effectiveImageScope('whole', 5)).toBe('whole');
    expect(effectiveImageScope('whole', 6)).toBe('pages');

    const selectedWhole = selectExportImageScope(createInitialExportSelection(), 'whole');
    const clamped = clampExportSelectionForPageCount(selectedWhole, 6);
    expect(clamped.imageScope).toBe('pages');
    expect(clamped.target).toBe('image-pages');

    // When another card is active, clamping updates imageScope without hijacking the active card.
    const switchedToHtml = {...selectedWhole, target: 'html' as const};
    const clampedOnHtml = clampExportSelectionForPageCount(switchedToHtml, 6);
    expect(clampedOnHtml.imageScope).toBe('pages');
    expect(clampedOnHtml.target).toBe('html');

    // Re-selecting the image card while over limit lands directly on image-pages.
    const backToImage = selectExportTargetCard(selectedWhole, 'image', 7);
    expect(backToImage.target).toBe('image-pages');
  });

  it('provides paper-size-aware target descriptors, titles, descriptions, and product labels', () => {
    const descriptors = exportTargetDescriptors('B5');
    expect(descriptors.map((item) => item.id)).toEqual([
      'html',
      'pdf',
      'docx',
      'markdown',
      'image',
    ]);
    expect(descriptors[0]?.badge).toBe('推荐');
    expect(exportTargetFullTitle('pdf', 'pages', 'B5')).toBe('PDF 文档（B5）');
    expect(exportTargetFullTitle('image', 'whole', 'A4')).toBe('导出图（整篇一张）');
    expect(exportTargetFullTitle('image', 'pages', 'A4')).toBe('导出图（每页一张）');
    expect(exportTargetDescription('pdf', 'B5')).toContain('B5');
    expect(exportTargetProduct('pdf', 'B5')).toContain('B5');
  });

  it('computes DOCX issue fingerprints, preconsent matching, and submit gating', () => {
    const degraded: OutputIssue[] = [
      {
        nodeId: 'math-0',
        adaptation: 'static',
        message: '公式将转为图片',
        detail: '\\sum i',
      },
    ];
    const unsupported: OutputIssue[] = [
      {
        nodeId: 'embed-1',
        adaptation: 'unsupported',
        message: '不支持的嵌套元素',
      },
    ];

    expect(isDocxBlocked(degraded)).toBe(false);
    expect(isDocxBlocked(unsupported)).toBe(true);

    const key = resolvePreconsentedDocxKey({
      format: 'docx',
      allowSourceFallback: true,
      issues: degraded,
    });
    expect(key).toBe(docxIssueKey(degraded));
    expect(isPreconsentedDocxMatch(key, degraded)).toBe(true);
    expect(isPreconsentedDocxMatch(key, [...degraded, ...degraded])).toBe(false);

    expect(
      resolvePreconsentedDocxKey({
        format: 'docx',
        allowSourceFallback: true,
        issues: unsupported,
      }),
    ).toBeUndefined();
    expect(
      resolvePreconsentedDocxKey({
        format: 'editable-html',
        allowSourceFallback: true,
        issues: degraded,
      }),
    ).toBeUndefined();

    expect(
      canSubmitExport({
        reviewing: false,
        isExporting: false,
        format: 'docx',
        docxIssues: degraded,
        allowSourceFallback: false,
      }),
    ).toBe(false);
    expect(
      canSubmitExport({
        reviewing: false,
        isExporting: false,
        format: 'docx',
        docxIssues: degraded,
        allowSourceFallback: true,
      }),
    ).toBe(true);
    expect(
      canSubmitExport({
        reviewing: false,
        isExporting: false,
        format: 'docx',
        docxIssues: unsupported,
        allowSourceFallback: true,
      }),
    ).toBe(false);
    expect(
      canSubmitExport({
        reviewing: true,
        isExporting: true,
        format: 'docx',
        docxIssues: degraded,
        allowSourceFallback: true,
      }),
    ).toBe(true);
  });

  it('blocks native silent PDF without falling back to web when unavailable', () => {
    expect(
      nativePdfBlockReason('print-pdf', {
        root: 'native',
        nativePdfAvailable: false,
        blockedReason: '此平台不支持静默 PDF 打印（依赖 WebView2 的 PrintToPdf）',
      }),
    ).toBe('此平台不支持静默 PDF 打印（依赖 WebView2 的 PrintToPdf）');
    expect(nativePdfBlockReason('print-pdf', {root: 'native', nativePdfAvailable: false})).toBe(
      '此平台不支持静默 PDF 打印',
    );
    expect(
      nativePdfBlockReason('print-pdf', {root: 'native', nativePdfAvailable: true}),
    ).toBeUndefined();
    expect(
      nativePdfBlockReason('editable-html', {root: 'native', nativePdfAvailable: false}),
    ).toBeUndefined();
    expect(
      nativePdfBlockReason('print-pdf', {root: 'web', nativePdfAvailable: false}),
    ).toBeUndefined();
  });

  it('classifies all ExportResult variants into call status and notice/failure actions', () => {
    expect(classifyExportOutcome({status: 'busy'})).toEqual({
      callStatus: 'error',
      action: {kind: 'none'},
    });

    expect(
      classifyExportOutcome({
        status: 'completed',
        documentId: 'doc-1',
        revision: 1,
        message: '已保存文件',
      }),
    ).toEqual({
      callStatus: 'ok',
      action: {kind: 'notice', message: '已保存文件', tone: 'success'},
    });

    expect(
      classifyExportOutcome({
        status: 'handed-off',
        documentId: 'doc-1',
        revision: 1,
        message: '已提交 PDF 输出请求',
      }),
    ).toEqual({
      callStatus: 'ok',
      action: {kind: 'notice', message: '已提交 PDF 输出请求', tone: 'info'},
    });

    expect(
      classifyExportOutcome({
        status: 'cancelled',
        documentId: 'doc-1',
        revision: 1,
        message: '已取消保存',
      }),
    ).toEqual({
      callStatus: 'cancelled',
      action: {kind: 'notice', message: '已取消保存', tone: 'info'},
    });

    expect(
      classifyExportOutcome({
        status: 'blocked',
        documentId: 'doc-1',
        revision: 1,
        message: '超页限',
        category: 'export-page-limit',
      }),
    ).toEqual({
      callStatus: 'blocked',
      action: {
        kind: 'failure',
        category: 'export-page-limit',
        message: '超页限',
        tone: 'warning',
      },
    });

    expect(
      classifyExportOutcome({
        status: 'failed',
        documentId: 'doc-1',
        revision: 1,
        message: '编码失败',
        category: 'export-image-encode-failed',
      }),
    ).toEqual({
      callStatus: 'error',
      action: {
        kind: 'failure',
        category: 'export-image-encode-failed',
        message: '编码失败',
      },
    });
  });
});

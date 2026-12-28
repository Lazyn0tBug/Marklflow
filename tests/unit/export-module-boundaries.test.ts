// @vitest-environment node
import {it, expect} from 'vitest';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
it('rejects Markdown/LaTeX preparation imports from actual HTML format adapters', () => {
  for (const file of [
    'engine/src/export/htmlExporter.ts',
    'engine/src/export/pdfExporter.ts',
    'engine/src/export/docxExporter.ts',
    'engine/src/export/outputCapabilities.ts',
    'engine/src/render/htmlPaginator.ts',
    'src/platform/web/pdfDelivery.ts',
  ])
    for (const dependency of [
      '../parse/markdown',
      './exportContent',
      './sourceAttachment',
      './markdownBundle',
      '../render/documentRenderer',
      'remark-parse',
      'mathjax',
      '../model/document.ts',
      '../model/document.js',
    ])
      expect(
        checkModuleSource(file, 'import value from ' + JSON.stringify(dependency)),
      ).not.toEqual([]);
  expect(
    checkModuleSource('engine/src/export/htmlExporter.ts', 'import("./exportContent")'),
  ).not.toEqual([]);
  expect(
    checkModuleSource(
      'engine/src/export/markdownBundle.ts',
      'import {parseMarkdownSyntax} from "../parse/markdown"',
    ),
  ).toEqual([]);
});

it('keeps PDF delivery in the platform composition instead of HTML generation', () => {
  for (const file of [
    'engine/src/export/pdfExporter.ts',
    'engine/src/export/htmlExporter.ts',
    'engine/src/export/docxExporter.ts',
    'engine/src/export/exportContent.ts',
    'engine/src/export/documentPrint.ts',
    'engine/src/render/htmlPaginator.ts',
  ])
    for (const module of [
      '../platform/web/pdfDelivery',
      '../platform/web/pdfDelivery.ts',
      '../platform/web/pdfDelivery.js',
    ])
      expect(
        checkModuleSource(file, 'export {deliverPdfHtml} from ' + JSON.stringify(module)),
      ).not.toEqual([]);
  expect(
    checkModuleSource(
      'src/platform/web/exportService.ts',
      'import {deliverPdfHtml} from "./pdfDelivery"',
    ),
  ).toEqual([]);
});

it('approves only the filename adapter exact browser entry', () => {
  expect(
    checkModuleSource(
      'src/application/exports/exportFile.ts',
      'import clean from "filenamify/browser"',
    ),
  ).toEqual([]);
  for (const module of ['filenamify', 'filenamify/browser.js', 'filename-reserved-regex'])
    expect(
      checkModuleSource(
        'src/application/exports/exportFile.ts',
        'import clean from ' + JSON.stringify(module),
      ),
    ).not.toEqual([]);
  expect(
    checkModuleSource(
      'src/application/exports/exportService.ts',
      'import clean from "filenamify/browser"',
    ),
  ).not.toEqual([]);
  expect(
    checkModuleSource('src/platform/web/exportService.ts', 'import clean from "filenamify"'),
  ).not.toEqual([]);
});

it('restricts file-type to its exact asset byte boundary entry', () => {
  expect(
    checkModuleSource(
      'engine/src/export/documentAssets.ts',
      'import {fileTypeFromBuffer} from "file-type"',
    ),
  ).toEqual([]);
  for (const file of [
    'engine/src/export/htmlExporter.ts',
    'src/application/exports/exportService.ts',
  ])
    expect(checkModuleSource(file, 'import {fileTypeFromBuffer} from "file-type"')).not.toEqual([]);
  expect(
    checkModuleSource('engine/src/export/documentAssets.ts', 'import probe from "file-type/core"'),
  ).not.toEqual([]);
});

it('forbids format literals, switch dispatch, and format-specific helpers from regressing into export kernel, dialog model, and ExportModal', () => {
  for (const file of [
    'src/application/exports/exportService.ts',
    'src/application/exports/exportDialog.ts',
    'src/components/export/ExportModal.tsx',
  ]) {
    expect(checkModuleSource(file, 'const x = "docx";')).not.toEqual([]);
    expect(checkModuleSource(file, 'const x = "print-pdf";')).not.toEqual([]);
    expect(
      checkModuleSource(file, 'function f(a: string) { switch (a) { default: return 1; } }'),
    ).not.toEqual([]);
  }
  expect(
    checkModuleSource(
      'src/components/export/ExportModal.tsx',
      'import {groupDocxIssues} from "@marklflow/engine"; export const x = groupDocxIssues;',
    ),
  ).not.toEqual([]);
  // Format plugins themselves ARE allowed to reference their own format literals and helpers.
  expect(
    checkModuleSource(
      'src/application/exports/plugins/docxPlugin.ts',
      'export const format = "docx";',
    ),
  ).toEqual([]);
  expect(
    checkModuleSource(
      'src/components/export/plugins/docxUiPlugin.tsx',
      'import {groupDocxIssues} from "@marklflow/engine"; export const x = groupDocxIssues;',
    ),
  ).toEqual([]);
});

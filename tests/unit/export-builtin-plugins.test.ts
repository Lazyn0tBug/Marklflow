// @vitest-environment node
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it, vi} from 'vitest';
import {ResourceSet} from '@marklflow/engine';
import {EXPORT_FORMATS, ImagePageLimitError} from '@marklflow/engine/model';

import {
  ExportService,
  type ExportInput,
  type ExportKernelHost,
} from '@/src/application/exports/exportService';
import {createBuiltInExportRegistry} from '@/src/application/exports/plugins/builtInPlugins';
import {createDocxExportPlugin} from '@/src/application/exports/plugins/docxPlugin';
import {createHtmlExportPlugin} from '@/src/application/exports/plugins/htmlPlugin';
import {createImageExportPlugin} from '@/src/application/exports/plugins/imagePlugin';
import {createMarkdownExportPlugin} from '@/src/application/exports/plugins/markdownPlugin';
import {createPdfExportPlugin} from '@/src/application/exports/plugins/pdfPlugin';
import {checkModuleSource} from '@/scripts/check-module-boundaries';
import {htmlArtifact} from './export-fixtures';
import {request} from './task-fixtures';

const root = process.cwd();

function createKernelHost() {
  const saved: {name: string; blob: Blob}[] = [];
  const host: ExportKernelHost = {
    prepare: vi.fn(async (doc) => htmlArtifact('<h1>CANONICAL</h1>', doc)),
    selectSave: vi.fn(async (file) => ({
      async save(blob: Blob) {
        saved.push({name: file.name, blob});
        return 'saved' as const;
      },
    })),
  };
  return {host, saved};
}

function makeInput(format: ExportInput['format']): ExportInput {
  return {
    document: request().document,
    format,
    fileName: 'report',
    mathMode: 'mathml',
    allowRemoteAssets: false,
    resources: new ResourceSet(undefined),
  };
}

describe('E2 built-in export format plugins isolation', () => {
  it('keeps all five built-in plugin modules and assembler strictly inside the pure exports layer', () => {
    const files = [
      'src/application/exports/plugins/markdownPlugin.ts',
      'src/application/exports/plugins/htmlPlugin.ts',
      'src/application/exports/plugins/docxPlugin.ts',
      'src/application/exports/plugins/pdfPlugin.ts',
      'src/application/exports/plugins/imagePlugin.ts',
      'src/application/exports/plugins/builtInPlugins.ts',
    ];
    for (const file of files) {
      const source = readFileSync(resolve(root, file), 'utf8');
      expect(checkModuleSource(file, source, root)).toEqual([]);
    }
  });

  it('covers every closed ExportFormat exactly once across the five built-in plugins', () => {
    const registry = createBuiltInExportRegistry({
      generateMarkdownBundle: vi.fn(async () => new Blob()),
      encodeEditableSource: vi.fn(async () => ''),
      generateHtml: vi.fn(async () => ''),
      inspectDocx: vi.fn(() => []),
      generateDocx: vi.fn(async () => new Blob()),
      generatePdfHtml: vi.fn(async () => ''),
      deliverPdf: vi.fn(async () => 'handed-off' as const),
      generateImage: vi.fn(async () => new Blob()),
    });

    expect(registry.list().map((plugin) => plugin.id)).toEqual([
      'markdown',
      'html',
      'docx',
      'pdf',
      'image',
    ]);
    expect(new Set(registry.formats())).toEqual(new Set(EXPORT_FORMATS));
    expect(registry.formats()).toHaveLength(EXPORT_FORMATS.length);
  });

  it('keeps ExportService kernel free of hardcoded format names, switch dispatch, and format error classes', () => {
    const source = readFileSync(resolve(root, 'src/application/exports/exportService.ts'), 'utf8');
    for (const format of EXPORT_FORMATS) {
      expect(source).not.toContain(`'${format}'`);
      expect(source).not.toContain(`"${format}"`);
    }
    expect(source).not.toMatch(/\bswitch\s*\(/);
    expect(source).not.toContain('ImagePageLimitError');
    expect(source).not.toContain('AvifUnsupportedError');
    expect(source).not.toContain('IMAGE_CAPTURE_FAILURES');
  });

  it('routes both web and native platform export services through shared createPlatformExportService', () => {
    const webSource = readFileSync(resolve(root, 'src/platform/web/exportService.ts'), 'utf8');
    const nativeSource = readFileSync(resolve(root, 'src/platform/tauri/exportService.ts'), 'utf8');

    expect(webSource).toContain('createPlatformExportService');
    expect(webSource).not.toContain("from '@marklflow/engine'");
    expect(nativeSource).toContain('createPlatformExportService');
    expect(nativeSource).not.toContain("from '@marklflow/engine'");
  });

  it('allows each built-in plugin to run standalone on a minimal ExportKernelHost', async () => {
    const mdHost = createKernelHost();
    const mdService = new ExportService(mdHost.host, [
      createMarkdownExportPlugin({
        generateMarkdownBundle: vi.fn(async () => new Blob(['bundle'])),
      }),
    ]);
    const mdOutcome = await mdService.run(makeInput('markdown'));
    expect(mdOutcome.status).toBe('completed');
    expect(mdHost.host.prepare).not.toHaveBeenCalled();
    expect(await mdHost.saved[0]?.blob.text()).toBe('# Test');

    const htmlHost = createKernelHost();
    const htmlService = new ExportService(htmlHost.host, [
      createHtmlExportPlugin({
        encodeEditableSource: vi.fn(async () => 'payload'),
        generateHtml: vi.fn(async (_artifact, opts) =>
          opts.editablePayload ? '<html>editable</html>' : '<html>reading</html>',
        ),
      }),
    ]);
    const htmlOutcome = await htmlService.run(makeInput('reading-html'));
    expect(htmlOutcome.status).toBe('completed');
    expect(await htmlHost.saved[0]?.blob.text()).toBe('<html>reading</html>');

    const docxHost = createKernelHost();
    const docxService = new ExportService(docxHost.host, [
      createDocxExportPlugin({
        inspectDocx: vi.fn(() => []),
        generateDocx: vi.fn(async () => new Blob(['docx-bytes'])),
      }),
    ]);
    const docxOutcome = await docxService.run(makeInput('docx'));
    expect(docxOutcome.status).toBe('completed');
    expect(vi.mocked(docxHost.host.prepare).mock.calls[0]?.[1]).toMatchObject({mathMode: 'svg'});

    const pdfHost = createKernelHost();
    const pdfService = new ExportService(pdfHost.host, [
      createPdfExportPlugin({
        generatePdfHtml: vi.fn(async () => '<html>pdf</html>'),
        deliverPdf: vi.fn(async () => 'saved' as const),
      }),
    ]);
    const pdfOutcome = await pdfService.run(makeInput('print-pdf'));
    expect(pdfOutcome.status).toBe('completed');

    const imageHost = createKernelHost();
    const imageService = new ExportService(imageHost.host, [
      createImageExportPlugin({
        generateImage: vi.fn(async () => {
          throw new ImagePageLimitError(6, 5);
        }),
      }),
    ]);
    const imageOutcome = await imageService.run(makeInput('image-png'));
    expect(imageOutcome).toMatchObject({
      status: 'blocked',
      category: 'export-page-limit',
    });
  });
});

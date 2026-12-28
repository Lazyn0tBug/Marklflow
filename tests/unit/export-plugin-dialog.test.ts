// @vitest-environment node
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it, vi} from 'vitest';
import {ResourceSet} from '@marklflow/engine';
import {EXPORT_FORMATS, type OutputIssue} from '@marklflow/engine/model';

import {
  canSubmitExport,
  createInitialExportSelection,
  exportFormatBlockReason,
  exportTargetDescription,
  exportTargetDescriptors,
  exportTargetFullTitle,
  exportTargetProduct,
  resolvePreconsentedDocxKey,
  selectExportTargetCard,
  type ExportPluginDescriptor,
} from '@/src/application/exports/exportDialog';
import {resolveFormat, type ExportTarget} from '@/src/application/exports/exportFile';
import {
  ExportService,
  type ExportFormatPlugin,
  type ExportKernelHost,
} from '@/src/application/exports/exportService';
import {
  BUILT_IN_EXPORT_DESCRIPTORS,
  createBuiltInExportPlugins,
} from '@/src/application/exports/plugins/builtInPlugins';
import {checkModuleSource} from '@/scripts/check-module-boundaries';
import {htmlArtifact} from './export-fixtures';
import {request} from './task-fixtures';

const root = process.cwd();

function createMinimalHost() {
  const host: ExportKernelHost = {
    prepare: vi.fn(async (doc) => htmlArtifact('<p>preflight</p>', doc)),
    selectSave: vi.fn(async () => undefined),
  };
  return host;
}

describe('E3 export plugin descriptors, format resolution, and unified preflight', () => {
  it('keeps descriptor contract and built-in descriptors strictly inside the pure exports layer', () => {
    for (const file of [
      'src/application/exports/descriptor.ts',
      'src/application/exports/plugins/descriptors.ts',
    ]) {
      const source = readFileSync(resolve(root, file), 'utf8');
      expect(checkModuleSource(file, source, root)).toEqual([]);
    }
  });

  it('covers all 5 cards, 6 targets, and 10 closed formats uniquely and matches every built-in plugin meta', () => {
    expect(BUILT_IN_EXPORT_DESCRIPTORS.map((item) => item.cardId)).toEqual([
      'html',
      'pdf',
      'docx',
      'markdown',
      'image',
    ]);

    const targets = BUILT_IN_EXPORT_DESCRIPTORS.flatMap((item) => item.targets);
    const expectedTargets: readonly ExportTarget[] = [
      'html',
      'pdf',
      'docx',
      'markdown',
      'image-whole',
      'image-pages',
    ];
    expect(new Set(targets)).toEqual(new Set(expectedTargets));
    expect(targets).toHaveLength(expectedTargets.length);

    const formats = BUILT_IN_EXPORT_DESCRIPTORS.flatMap((item) => item.formats);
    expect(new Set(formats)).toEqual(new Set(EXPORT_FORMATS));
    expect(formats).toHaveLength(EXPORT_FORMATS.length);

    const plugins = createBuiltInExportPlugins({
      generateMarkdownBundle: vi.fn(async () => new Blob()),
      encodeEditableSource: vi.fn(async () => ''),
      generateHtml: vi.fn(async () => ''),
      inspectDocx: vi.fn(() => []),
      generateDocx: vi.fn(async () => new Blob()),
      generatePdfHtml: vi.fn(async () => ''),
      deliverPdf: vi.fn(async () => 'handed-off' as const),
      generateImage: vi.fn(async () => new Blob()),
      countPages: vi.fn(async () => 2),
    });
    const descriptorById = new Map(BUILT_IN_EXPORT_DESCRIPTORS.map((item) => [item.id, item]));
    for (const plugin of plugins) {
      expect(plugin.meta).toBe(descriptorById.get(plugin.id));
    }
  });

  it('keeps exportDialog.ts and exportFile.ts free of format switch dispatch and hardcoded format branching', () => {
    const dialogSource = readFileSync(
      resolve(root, 'src/application/exports/exportDialog.ts'),
      'utf8',
    );
    expect(dialogSource).not.toMatch(/\bswitch\s*\(/);
    for (const format of EXPORT_FORMATS) {
      expect(dialogSource).not.toContain(`'${format}'`);
      expect(dialogSource).not.toContain(`"${format}"`);
    }

    const fileSource = readFileSync(resolve(root, 'src/application/exports/exportFile.ts'), 'utf8');
    expect(fileSource).not.toMatch(/\bswitch\s*\(/);
    expect(fileSource).not.toContain('options.target ===');
    expect(fileSource).toContain('findDescriptorByTarget');
  });

  it('drives dialog descriptors, format resolution, block reasons, and submit gates from injected descriptors', () => {
    const customDescriptor: ExportPluginDescriptor = {
      id: 'custom-html',
      cardId: 'html',
      targets: ['html'],
      formats: ['editable-html'],
      requiresIssueConsent: true,
      card: (paperSize) => ({
        id: 'html',
        short: '自定义卡',
        full: `自定义全名（${paperSize}）`,
        badge: '测试',
      }),
      fullTitle: (_scope, paperSize) => `自定义标题（${paperSize}）`,
      description: (_target, paperSize) => `自定义说明 ${paperSize}`,
      product: () => '自定义产物',
      resolveFormat: () => 'editable-html',
      selectTarget: () => 'html',
      blockReason: (_format, capability) =>
        capability.root === 'native' ? '自定义原生阻断' : undefined,
      canSubmit: (ctx) => ctx.allowSourceFallback,
    };
    const descriptors = [customDescriptor];

    expect(exportTargetDescriptors('A4', descriptors)).toEqual([
      {id: 'html', short: '自定义卡', full: '自定义全名（A4）', badge: '测试'},
    ]);
    expect(exportTargetFullTitle('html', 'pages', 'B5', descriptors)).toBe('自定义标题（B5）');
    expect(exportTargetDescription('html', 'A3', descriptors)).toBe('自定义说明 A3');
    expect(exportTargetProduct('html', 'A4', descriptors)).toBe('自定义产物');
    expect(
      resolveFormat(
        {target: 'html', includeSourcePayload: false, includeAssets: false},
        descriptors,
      ),
    ).toBe('editable-html');
    expect(
      selectExportTargetCard(createInitialExportSelection(), 'html', 2, 5, descriptors).target,
    ).toBe('html');
    expect(
      exportFormatBlockReason(
        'editable-html',
        {root: 'native', nativePdfAvailable: true},
        descriptors,
      ),
    ).toBe('自定义原生阻断');
    expect(
      canSubmitExport(
        {
          reviewing: false,
          isExporting: false,
          format: 'editable-html',
          docxIssues: [],
          allowSourceFallback: false,
        },
        descriptors,
      ),
    ).toBe(false);
    const issue: OutputIssue = {
      nodeId: 'n1',
      adaptation: 'static',
      message: '降级测试',
    };
    expect(
      resolvePreconsentedDocxKey(
        {format: 'editable-html', allowSourceFallback: true, issues: [issue]},
        descriptors,
      ),
    ).toBeDefined();
  });

  it('routes unified ExportService.preflight and legacy helpers through built-in plugin hooks without freezing session resources', async () => {
    const host = createMinimalHost();
    const issue: OutputIssue = {
      nodeId: 'math-0',
      adaptation: 'static',
      message: '公式降级为图片',
    };
    const inspectDocx = vi.fn(() => [issue]);
    const countPages = vi.fn(async () => 4);

    const service = new ExportService(
      host,
      createBuiltInExportPlugins({
        generateMarkdownBundle: vi.fn(async () => new Blob()),
        encodeEditableSource: vi.fn(async () => ''),
        generateHtml: vi.fn(async () => ''),
        inspectDocx,
        generateDocx: vi.fn(async () => new Blob()),
        generatePdfHtml: vi.fn(async () => ''),
        deliverPdf: vi.fn(async () => 'handed-off' as const),
        generateImage: vi.fn(async () => new Blob()),
        countPages,
      }),
    );

    const resources = new ResourceSet(undefined);
    const freezeSpy = vi.spyOn(resources, 'freeze');
    const doc = request().document;

    expect(service.supportsPreflight('docx', 'issues')).toBe(true);
    expect(service.supportsPreflight('image-png', 'page-count')).toBe(true);
    expect(service.supportsPreflight('editable-html')).toBe(false);
    expect(service.supportsPreflight('markdown')).toBe(false);

    // Formats without preflight return empty without preparing HTML.
    await expect(
      service.preflight('editable-html', doc, {allowRemoteAssets: false, resources}),
    ).resolves.toEqual({});
    expect(host.prepare).not.toHaveBeenCalled();

    // DOCX preflight forces svg mathMode and delegates to inspectDocx.
    const docxPreflight = await service.preflight('docx', doc, {
      mathMode: 'mathml',
      allowRemoteAssets: true,
      resources,
    });
    expect(docxPreflight).toEqual({issues: [issue]});
    expect(vi.mocked(host.prepare).mock.calls[0]?.[1]).toEqual({
      mathMode: 'svg',
      allowRemoteAssets: true,
      assets: resources,
    });

    // Image preflight preserves requested mathMode and delegates to countPages.
    const imagePreflight = await service.preflight('image-pages-png', doc, {
      mathMode: 'mathml',
      allowRemoteAssets: false,
      resources,
    });
    expect(imagePreflight).toEqual({pageCount: 4});
    expect(vi.mocked(host.prepare).mock.calls[1]?.[1]).toEqual({
      mathMode: 'mathml',
      allowRemoteAssets: false,
      assets: resources,
    });

    // Legacy countPages / previewDocxIssues route through plugins even when host omits them.
    await expect(
      service.countPages(doc, {mathMode: 'svg', allowRemoteAssets: false, resources}),
    ).resolves.toBe(4);
    await expect(
      service.previewDocxIssues(doc, {allowRemoteAssets: false, resources}),
    ).resolves.toEqual([issue]);
    expect(freezeSpy).not.toHaveBeenCalled();
  });

  it('supports custom plugin preflight hooks on a minimal ExportKernelHost', async () => {
    const host = createMinimalHost();
    const customPlugin: ExportFormatPlugin = {
      id: 'custom-preflight',
      formats: ['reading-html'],
      inputMode: 'prepared-html',
      preflightCapabilities: ['issues'],
      async preflight(context) {
        await context.prepare();
        return {
          issues: [{nodeId: 'c1', adaptation: 'static', message: '自定义预检提示'}],
        };
      },
      async execute(context) {
        return context.result('completed', 'ok');
      },
    };
    const service = new ExportService(host, [customPlugin]);
    const result = await service.preflight('reading-html', request().document, {
      allowRemoteAssets: false,
      resources: new ResourceSet(undefined),
    });
    expect(result.issues).toHaveLength(1);
    expect(result.issues?.[0]?.message).toBe('自定义预检提示');
  });
});

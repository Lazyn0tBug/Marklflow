import {createHash} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import JSZip from 'jszip';

import {createNewDocument, prepareMarkdownBundleManifest, ResourceSet} from '@marklflow/engine';
import {
  base64Bytes,
  validateArchiveManifest,
  validateArchivePath,
  type ArchiveManifestEntry,
} from '@marklflow/engine/model';
import {ExportService} from '@/src/application/exports/exportService';
import {createBuiltInExportRegistry} from '@/src/application/exports/plugins/builtInPlugins';
import {writeNativeZipManifest} from '@/src/platform/tauri/files';
import {packArchiveEntriesWeb} from '@/src/platform/web/archiveWriter';
import {htmlArtifact} from './export-fixtures';

const PNG_1X1_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

const GIF_1X1_BYTES = new Uint8Array([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00,
  0xff, 0xff, 0xff, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

const SVG_BYTES = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
);

describe('archive manifest contract', () => {
  it('accepts valid POSIX relative archive paths and rejects traversal/drive/control chars', () => {
    for (const ok of ['document.md', 'assets/abc123.png', '图表_001.png', 'a/b/c.avif']) {
      expect(() => validateArchivePath(ok)).not.toThrow();
    }
    for (const bad of [
      '',
      '/etc/passwd',
      'assets/',
      '../escape.txt',
      'assets/../escape.txt',
      './document.md',
      'assets//dup.png',
      'assets\\win.png',
      'C:drive.txt',
      'C:/drive.txt',
      'assets/a:b.png',
      'assets/file.txt:stream',
      'dir:1/file.md',
      'bad\0name.txt',
      'bad\nname.txt',
    ]) {
      expect(() => validateArchivePath(bad)).toThrow();
    }
  });

  it('rejects empty manifests and case-insensitive duplicate archive paths', () => {
    expect(() => validateArchiveManifest([])).toThrow();
    expect(() =>
      validateArchiveManifest([
        {archivePath: 'document.md', source: {kind: 'utf8', text: 'a'}},
        {archivePath: 'Document.md', source: {kind: 'utf8', text: 'b'}},
      ]),
    ).toThrow();
  });

  it('emits authorized-resource for bound local raster images on native and bytes for SVG/embedded/web', async () => {
    const base = createNewDocument('Archive');
    const embeddedSha = createHash('sha256').update(PNG_1X1_BYTES).digest('hex');
    const doc = {
      ...base,
      markdown: '![photo](images/photo.png)\n\n![vec](images/icon.svg)\n\n![emb](embedded.png)',
      assets: [
        {
          id: 'asset-emb',
          source: 'embedded.png',
          mime: 'image/png' as const,
          sha256: embeddedSha,
          data: `data:image/png;base64,${base64Bytes(PNG_1X1_BYTES)}`,
          bytes: PNG_1X1_BYTES.byteLength,
        },
      ],
    };
    const docKey = '123e4567-e89b-42d3-a456-426614174000';
    const resources = new ResourceSet(async (source) => {
      if (source === 'images/photo.gif') return {bytes: GIF_1X1_BYTES};
      if (source === 'images/icon.svg') return {bytes: SVG_BYTES};
      throw new Error(`unexpected source: ${source}`);
    }, docKey);

    const nativeEntries = await prepareMarkdownBundleManifest(
      {
        ...doc,
        markdown: '![photo](images/photo.gif)\n\n![vec](images/icon.svg)\n\n![emb](embedded.png)',
      },
      {
        allowRemoteAssets: false,
        assets: resources.freeze(),
        preferAuthorizedResources: true,
      },
    );
    const byKind = new Map(nativeEntries.map((entry) => [entry.archivePath, entry.source]));
    expect(byKind.get('document.md')?.kind).toBe('utf8');
    expect(byKind.get('manifest.json')?.kind).toBe('utf8');
    const photoEntry = nativeEntries.find(
      (entry) =>
        entry.source.kind === 'authorized-resource' &&
        entry.source.relativePath === 'images/photo.gif',
    );
    expect(photoEntry).toBeDefined();
    expect(photoEntry?.source).toEqual({
      kind: 'authorized-resource',
      documentKey: docKey,
      relativePath: 'images/photo.gif',
    });
    // SVG must stay inline bytes (sanitized), and embedded doc assets must stay inline bytes.
    const svgEntry = nativeEntries.find((entry) => entry.archivePath.endsWith('.svg+xml'));
    expect(svgEntry?.source.kind).toBe('bytes');
    const embeddedEntry = nativeEntries.find(
      (entry) => entry.archivePath === `assets/${embeddedSha}.png`,
    );
    expect(embeddedEntry?.source.kind).toBe('bytes');

    // Web mode never emits authorized-resource.
    const webEntries = await prepareMarkdownBundleManifest(
      {
        ...doc,
        markdown: '![photo](images/photo.gif)\n\n![vec](images/icon.svg)\n\n![emb](embedded.png)',
      },
      {
        allowRemoteAssets: false,
        assets: resources.freeze(),
        preferAuthorizedResources: false,
      },
    );
    expect(webEntries.every((entry) => entry.source.kind !== 'authorized-resource')).toBe(true);
  });
});

describe('Web archive writer', () => {
  it('packs utf8 and bytes entries into a valid ZIP and rejects authorized-resource entries', async () => {
    const entries: ArchiveManifestEntry[] = [
      {archivePath: 'document.md', source: {kind: 'utf8', text: '# Hello'}},
      {archivePath: 'assets/sample.png', source: {kind: 'bytes', data: PNG_1X1_BYTES}},
    ];
    const blob = await packArchiveEntriesWeb(entries, {compression: 'DEFLATE'});
    const loaded = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(await loaded.file('document.md')?.async('string')).toBe('# Hello');
    const pngOut = await loaded.file('assets/sample.png')?.async('uint8array');
    expect(pngOut).toEqual(PNG_1X1_BYTES);

    await expect(
      packArchiveEntriesWeb([
        {
          archivePath: 'assets/local.png',
          source: {
            kind: 'authorized-resource',
            documentKey: '123e4567-e89b-42d3-a456-426614174000',
            relativePath: 'local.png',
          },
        },
      ]),
    ).rejects.toThrow('Web 归档器不支持直接读取授权资源');
  });
});

describe('ExportService archive delivery route', () => {
  it('routes markdown-bundle and image-pages-png via deliverArchive without calling legacy Blob packers', async () => {
    const delivered: {format: string; entries: readonly ArchiveManifestEntry[]}[] = [];
    const legacyBundle = vi.fn(async () => {
      throw new Error(
        'legacy generateMarkdownBundle must not be called when deliverArchive is wired',
      );
    });
    const legacyImage = vi.fn(async () => {
      throw new Error(
        'legacy generateImage must not be called for pages when deliverArchive is wired',
      );
    });

    const registry = createBuiltInExportRegistry({
      encodeEditableSource: async () => '',
      generateHtml: async () => '',
      generatePdfHtml: async () => '',
      deliverPdf: async () => 'saved',
      inspectDocx: () => [],
      generateDocx: async () => new Blob(),
      generateMarkdownBundle: legacyBundle,
      prepareMarkdownBundleManifest: async (doc) => [
        {archivePath: 'document.md', source: {kind: 'utf8', text: doc.markdown}},
      ],
      generateImage: legacyImage,
      generateImagePageEntries: async (_artifact, options) => [
        {
          archivePath: `${options.title}_001.${options.codec}`,
          source: {kind: 'bytes', data: PNG_1X1_BYTES},
        },
      ],
      countPages: async () => 1,
    });

    const service = new ExportService(
      {
        prepare: async (doc) => htmlArtifact('<p>ok</p>', doc),
        selectSave: async () => undefined,
        deliverArchive: async (entries, _file, format) => {
          delivered.push({format, entries});
          return 'saved';
        },
      },
      registry,
    );

    const doc = {...createNewDocument('Route'), markdown: '# Hi'};
    const resources = new ResourceSet(undefined);

    const mdResult = await service.run({
      document: doc,
      format: 'markdown-bundle',
      fileName: 'Route',
      mathMode: 'svg',
      allowRemoteAssets: false,
      resources,
    });
    expect(mdResult.status).toBe('completed');
    expect(legacyBundle).not.toHaveBeenCalled();

    const imgResult = await service.run({
      document: doc,
      format: 'image-pages-png',
      fileName: 'Route',
      mathMode: 'svg',
      allowRemoteAssets: false,
      resources,
    });
    expect(imgResult.status).toBe('completed');
    expect(legacyImage).not.toHaveBeenCalled();

    expect(delivered.map((item) => item.format)).toEqual(['markdown-bundle', 'image-pages-png']);
    expect(delivered[0]?.entries[0]?.archivePath).toBe('document.md');
    expect(delivered[1]?.entries[0]?.archivePath).toBe('Route_001.png');
  });
});

describe('writeNativeZipManifest IPC adapter', () => {
  const invokeSpy = vi.fn();

  beforeEach(() => {
    invokeSpy.mockReset();
    vi.stubGlobal('isTauri', true);
    vi.stubGlobal('__TAURI_INTERNALS__', {
      invoke: (command: string, args?: Record<string, unknown>) => {
        if (command === 'get_runtime_prefs') {
          return Promise.resolve({
            exportRoot: 'native',
            nativePdfAvailable: true,
            logCallTimeoutMs: 20,
          });
        }
        if (command === 'log_event') return Promise.resolve('accepted');
        const {callId: _callId, ...rest} = args ?? {};
        void _callId;
        return invokeSpy(command, rest);
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects invalid archive paths before crossing IPC and serializes bytes as base64', async () => {
    await expect(
      writeNativeZipManifest('target-1', [
        {archivePath: '../escape.txt', source: {kind: 'utf8', text: 'bad'}},
      ]),
    ).rejects.toThrow();
    expect(invokeSpy).not.toHaveBeenCalled();

    invokeSpy.mockResolvedValueOnce(512);
    const total = await writeNativeZipManifest('target-1', [
      {archivePath: 'document.md', source: {kind: 'utf8', text: '# Hi'}},
      {archivePath: 'assets/a.png', source: {kind: 'bytes', data: new Uint8Array([1, 2, 3])}},
      {
        archivePath: 'assets/b.png',
        source: {
          kind: 'authorized-resource',
          documentKey: '123e4567-e89b-42d3-a456-426614174000',
          relativePath: 'img/b.png',
        },
      },
    ]);
    expect(total).toBe(512);
    expect(invokeSpy).toHaveBeenCalledExactlyOnceWith('write_native_zip_manifest', {
      targetKey: 'target-1',
      entries: [
        {archivePath: 'document.md', source: {kind: 'utf8', text: '# Hi'}},
        {
          archivePath: 'assets/a.png',
          source: {kind: 'bytes', dataBase64: base64Bytes(new Uint8Array([1, 2, 3]))},
        },
        {
          archivePath: 'assets/b.png',
          source: {
            kind: 'authorized-resource',
            documentKey: '123e4567-e89b-42d3-a456-426614174000',
            relativePath: 'img/b.png',
          },
        },
      ],
    });
  });
});

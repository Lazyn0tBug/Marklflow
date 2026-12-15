import {sha256Hex} from '@/src/platform/crypto';
import {it, expect, vi} from 'vitest';
vi.mock('@marklflow/engine/src/render/documentRenderer', () => ({
  renderDocument: vi.fn(async () => ({html: '<p>frozen</p>', diagnostics: []})),
  assertArtifact: vi.fn(),
}));
vi.mock('@marklflow/engine/src/export/documentAssets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@marklflow/engine/src/export/documentAssets')>()),
  collectAssets: vi.fn(async (html: string) => ({html, assets: []})),
}));
import {exportHtmlSchema} from '@marklflow/engine/src/model/exportHtml';
import {ENGINE_VERSION} from '@marklflow/engine/src/model/engineVersion';
import {prepareExportContent} from '@marklflow/engine/src/export/exportContent';
import {renderDocument} from '@marklflow/engine/src/render/documentRenderer';
import {collectAssets} from '@marklflow/engine/src/export/documentAssets';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';
it('freezes source and permissions and collects assets once after static rendering', async () => {
  vi.clearAllMocks();
  const doc = createNewDocument(),
    original = doc.markdown,
    options = {mathMode: 'svg' as const, allowRemoteAssets: false};
  const pending = prepareExportContent(doc, options);
  doc.markdown = 'changed';
  options.allowRemoteAssets = true;
  const result = await pending;
  expect(result.source.mdHash).toBe(await sha256Hex(new TextEncoder().encode(original)));
  expect(result.mathMode).toBe('svg');
  expect(result.html).toBe('<p>frozen</p>');
  expect(renderDocument).toHaveBeenCalledOnce();
  // **组织归上下文** ✓（M6c ✓）：合并后的存量（[]）与本地端口（无绑定时 undefined）一起进判法 ✓。
  expect(collectAssets).toHaveBeenCalledExactlyOnceWith('<p>frozen</p>', [], false, undefined);
});
it('does not publish prepared content when resource collection fails', async () => {
  vi.mocked(collectAssets).mockRejectedValueOnce(new Error('asset failure'));
  await expect(prepareExportContent(createNewDocument())).rejects.toThrow('asset failure');
});

it('returns an owned serializable HTML contract without editable source or mutable references', async () => {
  vi.clearAllMocks();
  const doc = createNewDocument('Owned'),
    originalSize = doc.theme.fontSize;
  doc.meta.tags = ['before'];
  const pending = prepareExportContent(doc);
  doc.meta.title = 'changed';
  doc.meta.tags[0] = 'after';
  doc.theme.fontSize = 18;
  doc.theme.margins.top = 99;
  const artifact = await pending;
  expect(artifact.meta.title).toBe('Owned');
  expect(artifact.meta.tags).toEqual(['before']);
  expect(artifact.presentation.variables['--mf-size']).toBe(originalSize + 'px');
  expect(artifact.presentation.page.margins.top).toBe(20);
  expect(artifact).not.toHaveProperty('markdown');
  expect(artifact).not.toHaveProperty('document');
  expect(artifact.source.mdHash).toMatch(/^[a-f0-9]{64}$/);
  // **引擎身份入指纹** ✓（§3.1 第 2 件 ✓）：与配置哈希分开 ⇒⇒ 宿主可 pin ✓。
  expect(artifact.source.engineVersion, 'INV-ART-VER-1').toBe(ENGINE_VERSION);
  for (const value of [
    artifact,
    artifact.source,
    artifact.meta,
    artifact.meta.tags,
    artifact.presentation,
    artifact.presentation.variables,
    artifact.presentation.page,
    artifact.presentation.page.margins,
    artifact.assets,
    artifact.diagnostics,
  ])
    expect(Object.isFrozen(value)).toBe(true);
  expect(exportHtmlSchema.parse(JSON.parse(JSON.stringify(artifact)))).toEqual(artifact);
  expect(() => exportHtmlSchema.parse({...artifact, markdown: 'second source'})).toThrow();
});
it('versions content separately from rendering configuration and includes frozen asset bytes', async () => {
  const doc = createNewDocument('Config');
  const first = await prepareExportContent(doc);
  doc.markdown += ' changed';
  const second = await prepareExportContent(doc);
  expect(second.source.mdHash).not.toBe(first.source.mdHash);
  expect(second.source.renderConfigVersion).toBe(first.source.renderConfigVersion);
  doc.theme.fontSize = 18;
  const themed = await prepareExportContent(doc);
  expect(themed.source.renderConfigVersion).not.toBe(second.source.renderConfigVersion);
  const data = 'data:image/png;base64,AA==',
    asset = {source: '/a.png', data, mime: 'image/png', bytes: 1, sha256: '0'.repeat(64)};
  vi.mocked(collectAssets).mockResolvedValueOnce({
    html: '<img src="' + data + '">',
    assets: [asset],
    pending: [],
    unavailable: [],
  });
  const withAsset = await prepareExportContent(doc);
  asset.data = 'changed';
  expect(withAsset.assets[0]?.data).toBe(data);
  expect(Object.isFrozen(withAsset.assets[0])).toBe(true);
  expect(withAsset.source.renderConfigVersion).not.toBe(themed.source.renderConfigVersion);
});

it('takes title, author, date and language from the YAML header, never the container author', async () => {
  vi.clearAllMocks();
  const doc = createNewDocument('文件名');
  doc.markdown =
    '---\ntitle: 季度报告\nauthor: 石井\ndate: 2026-12-13\nlang: ja-JP\n---\n\n# 正文\n';
  doc.meta.author = 'Imported';
  const artifact = await prepareExportContent(doc);
  expect(artifact.meta).toMatchObject({
    title: '季度报告',
    author: '石井',
    date: '2026-12-13',
    lang: 'ja-JP',
  });
  const plain = createNewDocument('文件名');
  plain.meta.author = 'Imported';
  const without = await prepareExportContent(plain);
  expect(without.meta.title).toBe('文件名');
  expect(without.meta).not.toHaveProperty('author');
  expect(without.meta).not.toHaveProperty('lang');
});

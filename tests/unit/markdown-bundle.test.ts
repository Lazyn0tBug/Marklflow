import {it, expect, vi, afterEach} from 'vitest';
import {Blob as NodeBlob} from 'node:buffer';
import JSZip from 'jszip';
import {
  bundleMarkdown,
  buildMarkdownBundle,
  generateMarkdownBundle,
} from '@marklflow/engine/src/export/markdownBundle';
import {collectAssets} from '@marklflow/engine/src/export/documentAssets';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';
import {ENGINE_VERSION} from '@marklflow/engine/src/model/engineVersion';
import corpus from '../fixtures/export-source/markdown-corpus.json' with {type: 'json'};
const data =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1S8AAAAASUVORK5CYII=';
afterEach(() => vi.unstubAllGlobals());
it('rewrites inline, reference and HTML images while preserving unrelated source bytes', async () => {
  const {assets} = await collectAssets('<img src="' + data + '">');
  const asset = {...assets[0]!, source: '/image.png'};
  const source =
    '\ufeffplain r n\r\n![a](/image.png "r n")\n\n![ref][image]\n\n[image]: /image.png\n\n<img src="/image.png">\n\n`/image.png`';
  const result = bundleMarkdown(source, [asset]);
  expect(result).toContain('plain r n\r\n');
  expect(result).toContain('"r n"');
  expect(result.match(/assets\//g)).toHaveLength(3);
  expect(result).toContain('`/image.png`');
  expect(result.startsWith('\ufeff')).toBe(true);
});
it('INV-ART-MD-1 leaves exact Markdown untouched when no asset references need rewriting', () => {
  // **契约 `INV-ART-MD-1`** ⇒⇒ 源文**逐字** ⇒⇒ 行尾、空白都不改 ✓ ⇒⇒⇒④
  const source = '# Source\r\n\n![missing](other.png)\n';
  expect(bundleMarkdown(source, [])).toBe(source);
});

it('keeps the shared source bytes verbatim except for the asset paths', async () => {
  // **同一份样本** ⇒⇒ 与流程用例**同一份** ⇒⇒⇒④（D6 ✓ ⇒⇒ `INV-TEST-3` ✓）⇒⇒⇒④
  // **契约 `INV-ART-MD-1`** ⇒⇒ 除了资源路径，**其余逐字不变** ✓ ⇒⇒⇒④
  const {assets} = await collectAssets('<img src="' + data + '">');
  const bundled = bundleMarkdown(corpus.markdown, assets);
  expect(bundled).toContain('# 源文样本\r\n\r\n');
  expect(bundled).toContain('**粗体**');
  // **契约 `INV-ART-MDB-1`** ⇒⇒ 资源引用改成包内相对路径 ✓ ⇒⇒⇒④
  expect(bundled).toContain('assets/');
  expect(bundled).not.toContain('data:image/png;base64');
});
it('writes a portable ZIP with byte-identical assets and license/hash manifest', async () => {
  // **契约 `INV-ART-MDB-1` 与 `INV-ART-MDB-2`** ⇒⇒ document.md ✓、manifest.json ✓ ⇒⇒⇒④
  vi.stubGlobal('Blob', NodeBlob);
  const {assets} = await collectAssets('<img src="' + data + '">');
  assets[0]!.license = 'CC0';
  const document = {...createNewDocument('Bundle'), assets, markdown: '![image](' + data + ')'};
  const blob = await buildMarkdownBundle(document);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const asset = assets[0]!,
    path = 'assets/' + asset.sha256 + '.png';
  expect(await zip.file('document.md')!.async('string')).toContain(path);
  expect(await zip.file(path)!.async('base64')).toBe(data.split(',')[1]);
  expect(await zip.file('manifest.json')!.async('string')).toContain('CC0');
  expect(await zip.file('manifest.json')!.async('string')).toContain(asset.sha256);
  // **引擎身份入指纹** ✓（§3.1 第 2 件 ✓）：打包产物的字节携带版本身份 ⇒⇒ 宿主可 pin ✓。
  expect(
    JSON.parse(await zip.file('manifest.json')!.async('string')).engineVersion,
    'INV-ART-VER-1',
  ).toBe(ENGINE_VERSION);
});
it('preserves escaped reference labels as valid Markdown', async () => {
  const {assets} = await collectAssets('<img src="' + data + '">');
  const asset = {...assets[0]!, source: '/image.png'},
    slash = String.fromCharCode(92),
    source =
      '![ref][a' + slash + ']]' + String.fromCharCode(10, 10) + '[a' + slash + ']]: /image.png';
  const result = bundleMarkdown(source, [asset]);
  expect(result).toContain('[a' + slash + ']]: assets/');
});
it('preserves open HTML wrappers, raw text and CRLF while rewriting only image attributes', async () => {
  const {assets} = await collectAssets('<img src="' + data + '">');
  const asset = {...assets[0]!, source: '/image.png'};
  const source =
    '<div class="wrapper">\r\n<IMG SRC=\'/image.png\' alt="a > b">\r\n\r\n# Inner heading\r\n\r\n</div>\r\n';
  expect(bundleMarkdown(source, [asset])).toBe(
    source.replace("SRC='/image.png'", "SRC='assets/" + asset.sha256 + ".png'"),
  );
});
it('keeps comments and raw text intact and rewrites SVG and unquoted image URLs by source offset', async () => {
  const {assets} = await collectAssets('<img src="' + data + '">');
  const asset = {...assets[0]!, source: '/image.png'},
    path = 'assets/' + asset.sha256 + '.png';
  const source =
    '<!-- <img src="/image.png"> -->\n<script>const value="<img src=\'/image.png\'>";</script>\n<img src=/image.png alt="x > y">\n<svg><image xlink:href="/image.png" /></svg>';
  const expected = source
    .replace('src=/image.png', 'src=' + path)
    .replace('xlink:href="/image.png"', 'xlink:href="' + path + '"');
  expect(bundleMarkdown(source, [asset])).toBe(expected);
});

it('saves source with invalid formulas and diagrams without invoking rendering engines', async () => {
  vi.stubGlobal('Blob', NodeBlob);
  const source = {
    ...createNewDocument('Source only'),
    markdown: '$\\unknownMacro$\n\n```mermaid\nnot valid diagram\n```\n\n![asset](' + data + ')',
  };
  const result = await generateMarkdownBundle(source, {allowRemoteAssets: false});
  const zip = await JSZip.loadAsync(await result.arrayBuffer());
  const markdown = await zip.file('document.md')!.async('string');
  expect(markdown).toContain('unknownMacro');
  expect(markdown).toContain('not valid diagram');
  expect(markdown).toContain('assets/');
  expect(zip.file('manifest.json')).not.toBeNull();
});

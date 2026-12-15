import {afterEach, expect, it, vi} from 'vitest';
import {
  collectAssets,
  verifyAssets,
  decodeImage,
  hashBytes,
} from '@marklflow/engine/src/export/documentAssets';
import fixtures from '../fixtures/image-signature/samples.json';
const data = (mime: string, base64: string) => 'data:' + mime + ';base64,' + base64;
afterEach(() => vi.restoreAllMocks());
for (const key of ['png', 'jpeg', 'gif', 'webp', 'avif', 'apng', 'animatedWebp'] as const) {
  it('preserves declared MIME, original bytes and hash for ' + key, async () => {
    const sample = fixtures.samples[key],
      uri = data(sample.declaredMime, sample.base64);
    const result = await collectAssets('<img src="' + uri + '">');
    const asset = result.assets[0]!;
    expect(asset.mime).toBe(sample.declaredMime);
    expect(asset.data).toBe(uri);
    expect(asset.bytes).toBe(sample.bytes);
    expect(asset.sha256).toBe(await hashBytes(decodeImage(uri).bytes));
    await verifyAssets(result.assets);
  });
}
it('collects false declarations and text per reference without breaking the document', async () => {
  const png = fixtures.samples.png;
  const original = (await collectAssets('<img src="' + data('image/png', png.base64) + '">'))
    .assets;
  const before = JSON.stringify(original);
  // **签名不符按引用收集** ✓（§2 组织修订 ✓）：预览不因单条失败而整档失败 ✓ ⇒⇒ 导出在门禁明确失败 ✓。
  const falselyDeclared = await collectAssets(
    '<img src="' + data('image/jpeg', png.base64) + '">',
    original,
  );
  expect(falselyDeclared.unavailable).toEqual([
    {source: data('image/jpeg', png.base64), reason: 'resource-signature-mismatch'},
  ]);
  const unreadable = await collectAssets(
    '<img src="' + data('image/png', btoa('<html>fake image</html>')) + '">',
  );
  expect(unreadable.unavailable).toEqual([
    {
      source: data('image/png', btoa('<html>fake image</html>')),
      reason: 'resource-signature-mismatch',
    },
  ]);
  // **著作型 data:svg 按通用集被接受** ✓（设计《本地资源支持》§7.2 ✓：范围修订取代旧的位图白名单 ✓）：
  // 作者写的 URI 与 data:png 同级 ⇒⇒ 净化义务在"读取"路径（磁盘 / 远端字节 ✓），不在这里 ✓。
  const authored = await collectAssets('<img src="data:image/svg+xml;base64,PHN2Zy8+">');
  expect(authored.assets[0]?.mime).toBe('image/svg+xml');
  expect(authored.assets[0]?.data).toBe('data:image/svg+xml;base64,PHN2Zy8+');
  expect(JSON.stringify(original)).toBe(before);
  const badData = data('image/jpeg', png.base64);
  const mismatched = {...original[0]!, mime: 'image/jpeg' as const, data: badData};
  await expect(verifyAssets([mismatched])).rejects.toThrow('声明类型与签名不一致');
});
it('checks already-read HTTP bytes once and normalizes header case and parameters', async () => {
  const png = fixtures.samples.png,
    bytes = decodeImage(data('image/png', png.base64)).bytes;
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(new Uint8Array(bytes).buffer, {
      headers: {'content-type': ' IMAGE/PNG ; charset=binary '},
    }),
  );
  const result = await collectAssets(
    '<img src="https://example.com/a.png"><img src="https://example.com/a.png">',
    [],
    true,
  );
  expect(fetchSpy).toHaveBeenCalledOnce();
  expect(result.assets).toHaveLength(1);
  expect(result.assets[0]?.data).toBe(data('image/png', png.base64));
});
it('collects HTTP failures per reference without refetch', async () => {
  // **远端失败按引用归因** ✓（§6 ✓、§2 组织修订 ✓）：预览不因单条失败整档失败 ✓。
  const png = decodeImage(data('image/png', fixtures.samples.png.base64)).bytes;
  const cases: [Response, string][] = [
    [
      new Response(new Uint8Array(png).buffer, {headers: {'content-type': 'image/jpeg'}}),
      'resource-signature-mismatch',
    ],
    [new Response('fake', {headers: {'content-type': 'image/png'}}), 'resource-type-disallowed'],
    [new Response(null, {headers: {'content-type': 'image/png'}}), 'resource-read-failed'],
  ];
  for (const [response, reason] of cases) {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
    const result = await collectAssets('<img src="https://example.com/bad.png">', [], true);
    expect(result.unavailable).toEqual([{source: 'https://example.com/bad.png', reason}]);
    expect(result.assets).toEqual([]);
    expect(fetchSpy).toHaveBeenCalledOnce();
    fetchSpy.mockRestore();
  }
});
it('does not equate a recognized PNG header with a completely decoded image', async () => {
  const uri = data('image/png', fixtures.samples.pngIhdrOnly.base64);
  expect((await collectAssets('<img src="' + uri + '">')).assets[0]?.bytes).toBe(33);
  // P0 browser evidence separately proves Image.decode rejects this same fixture.
});

it('cancels an oversized body, releases the stream lock, and records the refusal', async () => {
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(10 * 1024 * 1024 + 1));
    },
    cancel,
  });
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(stream, {headers: {'content-type': 'image/png'}}),
  );
  const result = await collectAssets('<img src="https://example.com/large.png">', [], true);
  expect(result.unavailable).toEqual([
    {source: 'https://example.com/large.png', reason: 'resource-too-large'},
  ]);
  expect(cancel).toHaveBeenCalledOnce();
  expect(stream.locked).toBe(false);
});

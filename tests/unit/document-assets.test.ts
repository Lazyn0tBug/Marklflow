import {expect, it, vi} from 'vitest';
import {
  collectAssets,
  verifyAssets,
  assertSelfContainedCss,
  base64Bytes,
  bytesFromBase64,
  dataUriFromBase64,
  createNewDocument,
  encodeSourcePayload,
  extractPayloadFromHtml,
} from '@marklflow/engine';

import fixtures from '../fixtures/image-signature/samples.json';
const data =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1S8AAAAASUVORK5CYII=';
it('keeps byte-identical embedded images with hashes', async () => {
  const result = await collectAssets('<img src="' + data + '">');
  expect(result.assets).toHaveLength(1);
  await verifyAssets(result.assets);
  const asset = result.assets[0];
  if (!asset) throw new Error('Expected embedded asset');
  await expect(verifyAssets([{...asset, sha256: '0'.repeat(64)}])).rejects.toThrow(
    '资产摘要与数据不符',
  );
});
// 2026-12-16 用户令：日志要明确 ✓ ⇒⇒ 五合一文案拆开 ⇒⇒ 每个判定各说各的 ⇒⇒ 失败串直接指出条件 ✓。
it('verifyAssets names the exact broken condition and asset', async () => {
  const result = await collectAssets('<img src="' + data + '">');
  const asset = result.assets[0];
  if (!asset) throw new Error('Expected embedded asset');
  await expect(verifyAssets([asset, {...asset}])).rejects.toThrow('资产来源重复：');
  await expect(verifyAssets([{...asset, mime: 'image/webp'}])).rejects.toThrow(
    '资产类型与数据不符：',
  );
  await expect(verifyAssets([{...asset, bytes: asset.bytes + 1}])).rejects.toThrow(
    '资产大小与数据不符：',
  );
  await expect(verifyAssets([{...asset, sha256: '0'.repeat(64)}])).rejects.toThrow(
    '资产摘要与数据不符：',
  );
});
it('does not silently fetch external assets without permission', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  // **远端被策略拒绝也是按引用收集** ✓（§6 ✓、§2 组织修订 ✓）：预览不因它整档失败 ✓，
  // 需要它的导出由门禁明确失败 ✓。
  const result = await collectAssets('<img src="https://example.com/private.png">');
  expect(result.unavailable).toEqual([
    {source: 'https://example.com/private.png', reason: 'remote-not-allowed'},
  ]);
  expect(result.assets).toEqual([]);
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});
it('rejects CSS imports and invalid v1 payload structure', () => {
  expect(() => assertSelfContainedCss('@import "https://x";')).toThrow();
  expect(() => assertSelfContainedCss('p{background:url(x)}')).toThrow();
  const doc = createNewDocument('坏数据');
  const bad = {...doc, theme: {...doc.theme, lineHeight: -1}};
  expect(
    extractPayloadFromHtml(
      '<script id="markflow-source-payload">' + encodeSourcePayload(bad) + '</script>',
    ),
  ).toBeNull();
});
it('reads a repeated permitted resource only once and freezes verified bytes', async () => {
  const bytes = Uint8Array.from(atob(data.split(',')[1]!), (c) => c.charCodeAt(0));
  const fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(bytes, {headers: {'content-type': 'image/png'}}));
  try {
    const result = await collectAssets(
      '<img src="https://example.com/image.png"><img src="https://example.com/image.png">',
      [],
      true,
    );
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(result.assets).toHaveLength(1);
    expect(result.html.match(/data:image/g)).toHaveLength(2);
    await verifyAssets(result.assets);
  } finally {
    fetchSpy.mockRestore();
  }
});

it('P0-1 base64Bytes 与废弃的 unescape 技法数学等价（中英混合往返）', () => {
  const text = '标题 Heading ✓ <svg xmlns="http://www.w3.org/2000/svg"/>';
  // 旧技法（btoa(unescape(encodeURIComponent(...)))）与 TextEncoder 分块编码必须产出同一 base64 ✓。
  const legacy = btoa(unescape(encodeURIComponent(text)));
  expect(base64Bytes(new TextEncoder().encode(text))).toBe(legacy);
  // 往返 ✓：解码回来逐字节一致 ✓。
  expect(new TextDecoder().decode(bytesFromBase64(legacy))).toBe(text);
});

it('§8.1 两侧等价：同一字节，web 自算与原生携带事实产出同一资产', async () => {
  const png = Uint8Array.from(atob(fixtures.samples.png.base64), (c) => c.charCodeAt(0));
  const svg = new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg" width="20"><circle r="5"/></svg>',
  );
  // **A：web 侧只有字节** ⇒⇒ sha 与 dataUri 全由引擎自算（远端 / 内嵌同一条路 ✓）。
  const webPng = await collectAssets('<img src="a.png">', [], false, async () => ({bytes: png}));
  const webSvg = await collectAssets('<img src="a.svg">', [], false, async () => ({bytes: svg}));
  const shaOf = (assets: typeof webPng.assets) => assets[0]!.sha256;
  // **B：桌面侧同遍产出的事实**——位图带嗅探与拼好的 dataUri（与 files.ts 适配器同形 ✓）；
  // SVG 恒缺席（原生魔数嗅探不认文本 ⇒⇒ 适配器不造 dataUri ⇒⇒ 引擎净化重建 ✓）。
  const nativePng = await collectAssets('<img src="a.png">', [], false, async () => ({
    bytes: png,
    sha256: shaOf(webPng.assets),
    dataUri: dataUriFromBase64(base64Bytes(png), 'image/png'),
    detectedMime: 'image/png',
  }));
  const nativeSvg = await collectAssets('<img src="a.svg">', [], false, async () => ({
    bytes: svg,
    sha256: shaOf(webSvg.assets),
  }));
  // **逐字段等价** ✓（§8.1 ✓）：携带事实只是省计算 ⇒⇒ 不是改变产物 ⇒⇒ 两宿主同一资产 ✓。
  expect(nativePng.assets, '§8.1 png 两侧等价').toEqual(webPng.assets);
  expect(nativeSvg.assets, '§8.1 svg 两侧等价').toEqual(webSvg.assets);
});

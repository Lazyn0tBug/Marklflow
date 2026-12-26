import {expect, it} from 'vitest';
import {
  collectAssets,
  hashBytes,
  inlineSvgDataUri,
  installEnginePorts,
  ResourceSet,
} from '@marklflow/engine';

import {FileFailure} from '@/src/platform/fileFailure';
import {createSharedEnginePorts} from '@/src/platform/enginePorts';
import fixtures from '../fixtures/image-signature/samples.json';

const pngBytes = () => Uint8Array.from(atob(fixtures.samples.png.base64), (c) => c.charCodeAt(0));
const svgBytes = (text: string) => new TextEncoder().encode(text);
const decodeDataUri = (uri: string) => {
  const payload = /^data:[^,]*,([a-z0-9+/=]+)$/i.exec(uri)?.[1] ?? '';
  return atob(payload);
};

it('reads embedded references through the local port and inlines them (M6-2)', async () => {
  const asked: string[] = [];
  const result = await collectAssets('<img src="pic.png"><p>x</p>', [], false, async (source) => {
    asked.push(source);
    expect(source).toBe('pic.png');
    return {bytes: pngBytes()};
  });
  expect(asked).toEqual(['pic.png']);
  expect(result.assets[0]?.mime).toBe('image/png');
  expect(result.assets[0]?.source).toBe('pic.png');
  expect(result.html).toContain(result.assets[0]!.data);
  expect(result.pending).toEqual([]);
  expect(result.unavailable).toEqual([]);
});

it('link references are not read, not collected, and stay untouched (§7.1, M6-14)', async () => {
  const asked: string[] = [];
  const result = await collectAssets(
    '<a href="notes.md">link</a><img src="pic.png">',
    [],
    false,
    async (source) => {
      asked.push(source);
      return {bytes: pngBytes()};
    },
  );
  expect(asked).toEqual(['pic.png']);
  expect(result.html).toContain('href="notes.md"');
  expect(result.assets.map((a) => a.source)).toEqual(['pic.png']);
  expect(result.pending).toEqual([]);
  expect(result.unavailable).toEqual([]);
});

it('relative references without a local port are recorded as pending (M6-3)', async () => {
  const result = await collectAssets('<img src="pic.png"><img src="pic.png">');
  // **每处引用都记一笔** ✓：状态区按"处"计数 ✓。
  expect(result.pending).toEqual(['pic.png', 'pic.png']);
  expect(result.assets).toEqual([]);
  expect(result.html).toContain('src="pic.png"');
  expect(result.unavailable).toEqual([]);
});

it('a failing read becomes one unavailable entry with the native code kept (M6-2)', async () => {
  const result = await collectAssets('<img src="linked.png">', [], false, async () => {
    throw new FileFailure('resource-link-rejected');
  });
  expect(result.unavailable).toEqual([{source: 'linked.png', reason: 'resource-link-rejected'}]);
  expect(result.html).toContain('src="linked.png"');
  expect(result.assets).toEqual([]);
  // **非端口那类的失败给通用码** ✓：不把实现的报错文案当标识 ✓。
  const generic = await collectAssets('<img src="x.png">', [], false, async () => {
    throw new Error('boom');
  });
  expect(generic.unavailable).toEqual([{source: 'x.png', reason: 'resource-read-failed'}]);
});

it('out-of-bounds references are refused and recorded, not silently broken (M6-8)', async () => {
  const result = await collectAssets(
    '<img src="C:\\evil.png"><img src="\\\\server\\share\\x.png"><img src="//evil.com/x.png">',
  );
  expect(result.unavailable.map((u) => u.reason)).toEqual([
    'resource-out-of-bounds',
    'resource-out-of-bounds',
    'resource-out-of-bounds',
  ]);
});

it('sanitizes a read SVG and inlines it with its namespace (§7.2, Q3, M6-6)', async () => {
  const hostile =
    '<svg xmlns="http://www.w3.org/2000/svg" width="20"><script>alert(1)</script>' +
    '<circle r="5"/></svg>';
  const result = await collectAssets('<img src="icon.svg">', [], false, async () => ({
    bytes: svgBytes(hostile),
  }));
  const asset = result.assets[0]!;
  expect(asset.mime).toBe('image/svg+xml');
  const markup = decodeDataUri(asset.data);
  // **读后净化是硬前提** ✓：脚本进不了内联产物 ✓（data URI 不是安全边界 ✓）。
  expect(markup).not.toContain('script');
  expect(markup).toContain('<circle');
  // **序列化自带命名空间** ✓：不带 ⇒⇒ <img> 解析不出图形 ✓。
  expect(markup).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect(result.html).toContain(asset.data);
});

it('inlineSvgDataUri adds the namespace when the source has none (Q3)', () => {
  const uri = inlineSvgDataUri(svgBytes('<svg width="10"><circle r="4"/></svg>'));
  expect(uri).toBeDefined();
  expect(decodeDataUri(uri!)).toMatch(/^<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
});

// 真实导出形的序言（2026-12-16）：Illustrator 的 <!DOCTYPE> 与 Figma 的前置注释 ⇒⇒
// 序言有界放行 ✓；根前的其他内容仍是"不是可内联的 SVG" ✓。
it('inlineSvgDataUri accepts exported prologs: xml declaration, doctype, leading comments', () => {
  const shapes = [
    '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>',
    '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg xmlns="http://www.w3.org/2000/svg"/>',
    '<!-- created with a design tool -->\n<svg xmlns="http://www.w3.org/2000/svg"/>',
  ];
  for (const shape of shapes) expect(inlineSvgDataUri(svgBytes(shape))).toBeDefined();
  expect(inlineSvgDataUri(svgBytes('<p>before root</p><svg/>'))).toBeUndefined();
});

it('a read SVG that survives as nothing renderable is unavailable, not a broken asset', async () => {
  const result = await collectAssets('<img src="doc.svg">', [], false, async () => ({
    bytes: svgBytes('<html><body>not an svg</body></html>'),
  }));
  expect(result.unavailable).toEqual([{source: 'doc.svg', reason: 'resource-type-disallowed'}]);
  expect(result.assets).toEqual([]);
});

it('external use references are recorded as unavailable, fragments are not (Q4)', async () => {
  const result = await collectAssets(
    '<svg><use href="other.svg#icon"/><use href="#local-shape"/></svg><img src="pic.png">',
    [],
    false,
    async () => ({bytes: pngBytes()}),
  );
  expect(result.unavailable).toEqual([
    {source: 'other.svg#icon', reason: 'use-external-unsupported'},
  ]);
  expect(result.html).toContain('href="#local-shape"');
});

it('a doc-carried asset and its session copy never corrupt the next organize', async () => {
  // 2026-12-16 实单：文档自带资产被第一次 organize 复用并拷进会话缓存 ⇒⇒ 第二次 organize
  // （编辑后再渲染 / 点分页）的并集同名两条 ⇒⇒ 曾被 verifyAssets 判"资产清单损坏或超过限制"。
  const bytes = pngBytes();
  const asset = {
    source: 'pic.png',
    mime: 'image/png',
    bytes: bytes.byteLength,
    sha256: await hashBytes(bytes),
    data: 'data:image/png;base64,' + fixtures.samples.png.base64,
  };
  const set = new ResourceSet(undefined);
  await set.prepare('<img src="pic.png">', [asset]);
  const second = await set.prepare('<img src="pic.png">', [asset]);
  expect(second.assets).toHaveLength(1);
  expect(second.unavailable).toEqual([]);
  expect(second.html).toContain('data:image/png');
});

it('a read prolog SVG is born consistent with its sanitized data across organizes', async () => {
  // 2026-12-16 实单（"流式成功、点分页失败"第三根因 ✓）：带序言的真实导出 SVG ⇒⇒
  // 净化重序列化与原文件不等长 ⇒⇒ facts 沿用原始 bytes/sha 时资产天生"大小与数据不符"
  // ⇒⇒ 第二次 organize 的 verifyAssets 整场炸。修后：SVG 不带 facts、按 data 重算 ✓。
  const exported =
    '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg xmlns="http://www.w3.org/2000/svg" width="20"><circle r="5"/></svg>';
  const set = new ResourceSet(async () => ({bytes: svgBytes(exported)}));
  const first = await set.prepare('<img src="icon.svg">');
  expect(first.assets).toHaveLength(1);
  expect(first.unavailable).toEqual([]);
  // **第二次 organize（点分页那一回）不再整场抛"大小与数据不符"** ✓。
  const second = await set.prepare('<img src="icon.svg">');
  expect(second.assets).toHaveLength(1);
  expect(second.unavailable).toEqual([]);
});

it('doc-carried assets hash once at the boundary; reuse and re-organize never re-hash', async () => {
  // 2026-12-16 收口 ✓：清单进会话验一次（按引用记忆 ✓）⇒⇒ 复用原样、不再解码重算 ⇒⇒
  // 编辑与分页不为同一张图反复付哈希成本 ✓。毒清单每次进会话仍拒（记忆只在验成后落 ✓）。
  const bytes = pngBytes();
  const asset = {
    source: 'pic.png',
    mime: 'image/png',
    bytes: bytes.byteLength,
    sha256: await hashBytes(bytes),
    data: 'data:image/png;base64,' + fixtures.samples.png.base64,
  };
  const base = createSharedEnginePorts();
  let hashed = 0;
  installEnginePorts({
    ...base,
    sha256Hex: async (input) => {
      hashed += 1;
      return base.sha256Hex(input);
    },
  });
  try {
    const set = new ResourceSet(undefined);
    // **清单是同一份引用**（会话文档记录的数组 ✓，编辑不换引用 ✓）⇒⇒ 记忆生效的前提。
    const docAssets = [asset];
    // 第一次：边界验清单（哈希 1 次）⇒⇒ 引用命中清单 ⇒⇒ 原样复用（0 次）。
    await set.prepare('<img src="pic.png">', docAssets);
    expect(hashed).toBe(1);
    // 第二次（编辑后再渲染 / 点分页）：同一引用的记忆 ⇒⇒ 不再哈希 ✓。
    await set.prepare('<img src="pic.png">', docAssets);
    expect(hashed).toBe(1);
  } finally {
    installEnginePorts(base);
  }
  // 毒清单（摘要造假 ⇒⇒ 等长内容损坏那一类）⇒⇒ 每次进会话都在边界被拒 ✓。
  const poisoned = [{...asset, sha256: '0'.repeat(64)}];
  const poisonedSet = new ResourceSet(undefined);
  await expect(poisonedSet.prepare('<img src="pic.png">', poisoned)).rejects.toThrow(
    '资产摘要与数据不符',
  );
  await expect(poisonedSet.prepare('<img src="pic.png">', poisoned)).rejects.toThrow(
    '资产摘要与数据不符',
  );
});

it('a percent-encoded reference reads by its decoded name and keeps the original as the asset key', async () => {
  // 从地址栏/工具拷来的引用是 URL 编码形（2026-12-16 实单）⇒⇒ 磁盘名是解码形 ⇒⇒
  // 读取端口收解码名 ✓；资产键与改写用原文 ⇒⇒ 文档里那条引用不变 ✓。
  const asked: string[] = [];
  const encoded = '%E5%9B%BE1_%E4%B8%9A%E5%8A%A1.png';
  const result = await collectAssets(`<img src="${encoded}">`, [], false, async (source) => {
    asked.push(source);
    expect(source).toBe('图1_业务.png');
    return {bytes: pngBytes()};
  });
  expect(asked).toEqual(['图1_业务.png']);
  expect(result.assets[0]?.source).toBe(encoded);
  expect(result.pending).toEqual([]);
  expect(result.unavailable).toEqual([]);
});

it('a reference whose percent signs are literal is read as-is', async () => {
  // 字面 `%`（解不开）⇒⇒ 原样交给读取端口 ⇒⇒ 不替用户猜 ✓。
  const asked: string[] = [];
  await collectAssets('<img src="50%_off.png">', [], false, async (source) => {
    asked.push(source);
    return {bytes: pngBytes()};
  });
  expect(asked).toEqual(['50%_off.png']);
});

it('a literal name that happens to decode falls back to the original on a miss', async () => {
  // 文件名真含 %XX 字面形态（2026-12-16 复审 ✓）：解码形读不到 ⇒⇒ 回退原文再读一次 ⇒⇒ 不回归不可用 ✓。
  const asked: string[] = [];
  const result = await collectAssets('<img src="a%20b.png">', [], false, async (source) => {
    asked.push(source);
    if (source === 'a b.png') throw new Error('decoded name misses');
    return {bytes: pngBytes()};
  });
  expect(asked).toEqual(['a b.png', 'a%20b.png']);
  expect(result.assets[0]?.source).toBe('a%20b.png');
  expect(result.unavailable).toEqual([]);
});

it('the port call carries the remaining budget (M6-7)', async () => {
  let received = 0;
  await collectAssets('<img src="pic.png">', [], false, async (_source, remainingBytes) => {
    received = remainingBytes;
    return {bytes: pngBytes()};
  });
  // **剩余预算取 min(单项 10MiB, 合计 25MiB - 已用)** ✓ ⇒⇒ 首次就是单项上限 ✓。
  expect(received).toBe(10 * 1024 * 1024);
});

it('a resource that would exceed the total budget is refused per-reference (M6-7)', async () => {
  // **签名校验只看头部** ✓（与产线同一事实 ✓）：完整 PNG 头 + 填充就是一份"合法签名的大图" ✓。
  const sample = pngBytes();
  const bigPng = new Uint8Array(9 * 1024 * 1024);
  bigPng.set(sample);
  const result = await collectAssets(
    '<img src="a.png"><img src="b.png"><img src="c.png">',
    [],
    false,
    async () => ({bytes: bigPng}),
  );
  // **前两项吃掉 18MiB** ✓ ⇒⇒ 第三项装不进合计 25MiB ⇒⇒ 只拒这一处 ✓，文档照常收集 ✓。
  expect(result.assets).toHaveLength(2);
  expect(result.unavailable).toEqual([{source: 'c.png', reason: 'resource-budget-exceeded'}]);
});

it('the budget counts what the set already holds, so a later organize never detonates the set', async () => {
  // 2026-12-16 实单（"加载成功后点分页失败"第二种根因 ✓）：预算曾从零起算 ⇒⇒
  // 每次 organize 各自读进 9MiB 都"合规" ⇒⇒ 缓存累计 27MiB ⇒⇒ 下一次 organize 的
  // verifyAssets 整场炸掉。基线含 existing 后：第三条在**读的当下**就被单条拒绝 ✓。
  const sample = pngBytes();
  const bigPng = new Uint8Array(9 * 1024 * 1024);
  bigPng.set(sample);
  const set = new ResourceSet(async () => ({bytes: bigPng}));
  await set.prepare('<img src="a.png">');
  await set.prepare('<img src="a.png"><img src="b.png">');
  // 第三次（缓存已 18MiB）：c 再读 9MiB ⇒⇒ 27 > 25 ⇒⇒ 单条拒、不炸场 ✓。
  const third = await set.prepare('<img src="a.png"><img src="b.png"><img src="c.png">');
  expect(third.assets.map((a) => a.source)).toEqual(['a.png', 'b.png']);
  expect(third.unavailable).toEqual([{source: 'c.png', reason: 'resource-budget-exceeded'}]);
  // 第四次（点分页那一回）：同一份集合再组织 ⇒⇒ 不再整场抛"资产总量超过限制" ✓。
  const fourth = await set.prepare('<img src="a.png"><img src="b.png"><img src="c.png">');
  expect(fourth.assets).toHaveLength(2);
  expect(fourth.unavailable).toEqual([{source: 'c.png', reason: 'resource-budget-exceeded'}]);
});

it('the session set reuses verified bytes across prepares and reads only new references', async () => {
  const reads: string[] = [];
  const set = new ResourceSet(async (source) => {
    reads.push(source);
    return {bytes: pngBytes()};
  });
  const first = await set.prepare('<img src="a.png">');
  expect(reads).toEqual(['a.png']);
  // **markdown 编辑不淘汰字节** ✓：命中即复用 ✓，只有新引用才读 ✓（§2 组织修订 ✓）。
  const second = await set.prepare('<img src="a.png"><img src="b.png">');
  expect(reads).toEqual(['a.png', 'b.png']);
  expect(second.assets.map((a) => a.source).sort()).toEqual(['a.png', 'b.png']);
  expect(second.html).toContain(first.assets[0]!.data);
  // **换绑 = 换集合** ✓（调用方按绑定键控 ✓）：新集合不带旧字节 ✓（M6-11 ✓）。
  const fresh = new ResourceSet(async () => ({bytes: pngBytes()}));
  expect((await fresh.prepare('<img src="a.png">')).assets).toHaveLength(1);
  expect(reads).toEqual(['a.png', 'b.png']);
});

// @vitest-environment node
import {it, expect} from 'vitest';
import {createHash} from 'node:crypto';
import {parseFragment, serialize, type DefaultTreeAdapterMap} from 'parse5';
import {
  installEnginePorts,
  ResourceSet,
  generateMarkdownBundle,
  createNewDocument,
} from '@marklflow/engine';

import JSZip from 'jszip';
import fixtures from '../fixtures/image-signature/samples.json';

/**
 * **R4 验收 ⑤：无 DOM 宿主能产 Markdown 打包** ✓（[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) §3.1 能力×端口矩阵 ✓）。
 *
 * **模型**：本文件跑在 **node 环境**（无 `document`/`DOMParser`/`window` ✓）⇒⇒ DOM 需求经 `DomHost` 端口
 * 由 **parse5 的第二实现**满足 ✓（不碰任何 DOM 全局 ✓）⇒⇒ 打包路径全程可跑即证"打包只要 sha256 + 结构化 dom 端口" ✓。
 * **占位即证明** ✓：`scheduler` / `parseXml` / `serializeXml` 是抛错占位 ⇒⇒ 打包路径一旦触碰，测试自己会红 ✓。
 */

type Node5 = DefaultTreeAdapterMap['node'];
const isElement = (node: Node5): node is DefaultTreeAdapterMap['element'] =>
  'tagName' in node && 'attrs' in node;

/** **DomElement 的 parse5 包装** ✓：collectAssets 用到的那个面（属性三法 ✓）。 */
function wrapElement(node: DefaultTreeAdapterMap['element']) {
  return {
    hasAttribute(name: string): boolean {
      return node.attrs.some((attr) => (attr.prefix ? attr.prefix + ':' : '') + attr.name === name);
    },
    getAttribute(name: string): string | null {
      const attr = node.attrs.find(
        (item) => (item.prefix ? item.prefix + ':' : '') + item.name === name,
      );
      return attr ? attr.value : null;
    },
    setAttribute(name: string, value: string): void {
      const attr = node.attrs.find(
        (item) => (item.prefix ? item.prefix + ':' : '') + item.name === name,
      );
      if (attr) attr.value = value;
      else node.attrs.push({name, value});
    },
    removeAttribute: () => unreachable('removeAttribute'),
    get innerHTML(): string {
      return unreachable('innerHTML');
    },
    set innerHTML(_value: string) {
      unreachable('innerHTML');
    },
    get parentElement() {
      return unreachable('parentElement');
    },
    closest: () => unreachable('closest'),
    querySelectorAll: () => unreachable('querySelectorAll'),
    get textContent(): string | null {
      // parse5 的文本在子节点上 ✓：拼接即元素文本 ✓（源载荷提取走这条 ✓）。
      let text = '';
      for (const child of node.childNodes) if ('value' in child) text += child.value;
      return text;
    },
    get localName(): string {
      // parse5 的元素名即本地名（命名空间另存 ✓、前缀在属性上 ✓）。
      return node.tagName;
    },
    attributes() {
      return node.attrs.map((attr) => ({
        name: (attr.prefix ? attr.prefix + ':' : '') + attr.name,
        value: attr.value,
      }));
    },
  };
}

/** **手写 `img, svg image` 收集** ✓：parse5 无 CSS 选择器引擎 ⇒⇒ 递归树走查 ✓（选择器就这一个 ✓）。 */
function collectImages(node: Node5, out: DefaultTreeAdapterMap['element'][]): void {
  if (!('childNodes' in node)) return;
  for (const child of node.childNodes) {
    if (!isElement(child)) continue;
    if (child.tagName === 'img') out.push(child);
    if (child.tagName === 'svg') {
      for (const grand of child.childNodes)
        if (isElement(grand) && grand.tagName === 'image') out.push(grand);
    }
    collectImages(child, out);
  }
}

/** **`parseXml` / `serializeXml` 是 SVG 内联才用的** ✓ ⇒⇒ 抛错占位 ⇒⇒ 打包路径碰它们即红 ✓。 */
const unreachable = (what: string): never => {
  throw new Error('无 DOM 宿主不该碰 ' + what + '（打包的能力×端口矩阵不含它 ✓）');
};

installEnginePorts({
  // **node 宿主给 node 的摘要** ✓：宿主装配的自由 ✓（语义操作 ⇒⇒ 不手搓 hex 转换 ✓）。
  sha256Hex: async (bytes) => createHash('sha256').update(bytes).digest('hex'),
  createRenderNonce: () => 'nonce-nodom',
  selfOrigin: () => 'node://no-origin',
  // **node 宿主没有消息通道** ✓：端口契约要求在 ⇒⇒ 落 no-op（本测试不打导入被拒路径 ✓）。
  reportFailure: () => {},
  // **node 宿主没有公式引擎运行时** ✓：本测试不排公式 ⇒⇒ 落 no-op ✓
  // ⇒⇒ 但**端口在** ⇒⇒ 少一条就是装配缺失 ⇒⇒（能力×端口矩阵要能看见它 ✓ ⇒⇒⇒④）
  ensureMathJax: async () => {},
  remoteFetch: () => {
    throw new Error('无 DOM 宿主不读远端');
  },
  dom: {
    parseHtml(html: string) {
      const fragment = parseFragment(html);
      return {
        querySelectorAll: () => {
          const found: DefaultTreeAdapterMap['element'][] = [];
          collectImages(fragment, found);
          return found.map(wrapElement);
        },
        // **占位即证明** ✓：打包路径不查首命中 ⇒⇒ 一旦触碰，测试自己红 ✓。
        querySelector: () => unreachable('querySelector'),
        get innerHTML() {
          return serialize(fragment);
        },
      };
    },
    parseXml: () => unreachable('parseXml'),
    serializeXml: () => unreachable('serializeXml'),
    // **占位即证明** ✓：打包路径不净化 ⇒⇒ 一旦触碰，测试自己红 ✓。
    createPurifier: () => unreachable('createPurifier'),
  },
  scheduler: {step: () => unreachable('scheduler.step')},
});

it('R4-⑤ 无 DOM 宿主（node + parse5 端口）产出 Markdown 打包', async () => {
  const png = fixtures.samples.png.base64;
  const doc = createNewDocument('无 DOM 宿主');
  doc.markdown = '# 无 DOM 宿主\n\n![pic](data:image/png;base64,' + png + ')';
  const bundle = await generateMarkdownBundle(doc, {
    allowRemoteAssets: false,
    assets: new ResourceSet(undefined),
  });
  const zip = await JSZip.loadAsync(await bundle.arrayBuffer());
  const markdown = await zip.file('document.md')!.async('string');
  // 引用按 sha 改写成包内路径 ✓ ⇒⇒ 字节来自引擎的读取与组织 ✓（全程未碰 DOM 全局 ✓）。
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
  const packaged = manifest.assets[0]!.path as string;
  expect(markdown).toContain(packaged);
  // zip 键就是 manifest 的 path（assets/<sha>.<ext> ✓）。
  expect(await zip.file(packaged)?.async('base64')).toBe(png);
  expect(
    createHash('sha256')
      .update(await zip.file(packaged)!.async('uint8array'))
      .digest('hex'),
  ).toBe(manifest.assets[0]!.sha256);
});

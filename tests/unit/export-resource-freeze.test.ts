import {expect, it} from 'vitest';
import JSZip from 'jszip';
import {ResourceSet, type AssetOrganizer} from '@marklflow/engine/src/export/resourceSet';
import {collectAssets} from '@marklflow/engine/src/export/documentAssets';
import {prepareExportContent} from '@marklflow/engine/src/export/exportContent';
import {generateMarkdownBundle} from '@marklflow/engine/src/export/markdownBundle';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';
import fixtures from '../fixtures/image-signature/samples.json';

/**
 * **M6c：导出与打包消费冻结输入** ✓（设计《本地资源支持》§2 ✓、§13 ✓）。
 *
 * 冻结的单位是**资产集的读取决策** ✓ ⇒⇒ 接受操作那一刻拷贝缓存并锚定在途准备 ✓
 * ⇒⇒ 之后的编辑、刷新与换绑不再改变本次导出 ✓（M6-10 ✓、M6-13 ✓）。
 */

const pngBytes = () => Uint8Array.from(atob(fixtures.samples.png.base64), (c) => c.charCodeAt(0));
const imgHtml = (name: string) => '<img src="' + name + '">';

it('M6-10 冻结的组织用接受时刻的字节，换绑后的新集合才读新字节', async () => {
  let version = 1;
  const reads: number[] = [];
  const reader = async () => {
    reads.push(version);
    return {bytes: Uint8Array.from([...pngBytes(), version])};
  };
  const before = new ResourceSet(reader);
  const first = await before.prepare(imgHtml('pic.png'));
  // "磁盘改了"：下一次读取会拿到 v2——换绑（新集合）代表刷新后的会话 ✓（M6-11 ✓）。
  version = 2;
  const frozen = before.freeze();
  const after = new ResourceSet(reader);
  const refreshed = await after.prepare(imgHtml('pic.png'));
  expect(refreshed.assets[0]?.data).not.toBe(first.assets[0]?.data);
  // **进行中的导出仍使用原冻结输入** ✓（M6-10 ✓）：不重读、不改用新字节 ✓。
  const organized = await frozen.organize(imgHtml('pic.png'));
  expect(organized.assets[0]?.data).toBe(first.assets[0]?.data);
  expect(reads).toEqual([1, 2]);
});

it('§2 在途的那次准备被锚定：冻结组织等它、共用其读取，不再碰磁盘', async () => {
  let release: (product: {bytes: Uint8Array}) => void = () => {};
  let readerStarted: () => void = () => {};
  const started = new Promise<void>((resolve) => (readerStarted = resolve));
  let version = 1;
  const reader = async () => {
    if (version === 1) {
      readerStarted();
      return new Promise<{bytes: Uint8Array}>((resolve) => (release = resolve));
    }
    return {bytes: Uint8Array.from([...pngBytes(), version])};
  };
  const set = new ResourceSet(reader);
  const preparing = set.prepare(imgHtml('pic.png'));
  // **握手** ✓：等读取真的挂起 ⇒⇒ 此刻"准备仍在进行"成立 ⇒⇒ 接受操作落在这里 ✓（§2 ✓）。
  await started;
  const frozen = set.freeze();
  release({bytes: Uint8Array.from([...pngBytes(), 1])});
  const prepared = await preparing;
  version = 2;
  const organized = await frozen.organize(imgHtml('pic.png'));
  expect(organized.assets[0]?.data).toBe(prepared.assets[0]?.data);
});

it('冻结的组织不写回会话缓存：导出是只读消费者', async () => {
  const set = new ResourceSet(async () => ({bytes: pngBytes()}));
  await set.prepare(imgHtml('pic.png'));
  const latest = set.latest;
  const frozen = set.freeze();
  await frozen.organize(imgHtml('pic.png') + imgHtml('other.png'));
  // **会话状态未被导出的读取触碰** ✓ ⇒⇒ `other.png` 没进缓存、`latest` 没被替换 ✓。
  expect(set.latest).toBe(latest);
  const again = await set.prepare(imgHtml('pic.png') + imgHtml('other.png'));
  expect(again.assets.map((asset) => asset.source)).toEqual(['pic.png', 'other.png']);
  expect(set.latest).not.toBe(latest);
});

it('HTML 导出消费组织上下文的产物，不另起第二条组织路径（§2 组织修订）', async () => {
  const organized = await collectAssets(imgHtml('pic.png'), [], false, async () => ({
    bytes: pngBytes(),
  }));
  let asked = 0;
  const context: AssetOrganizer = {
    organize: async (html) => {
      asked += 1;
      expect(html).toContain('pic.png');
      return organized;
    },
  };
  const doc = createNewDocument();
  doc.markdown = '![pic](pic.png)';
  const artifact = await prepareExportContent(doc, {mathMode: 'svg', assets: context});
  expect(asked).toBe(1);
  expect(artifact.html).toBe(organized.html);
  expect(artifact.assets).toEqual(organized.assets);
});

it('M6-13 Markdown 打包消费同一份冻结输入，引用改写用组织出的资产', async () => {
  const organized = await collectAssets(imgHtml('pic.png'), [], false, async () => ({
    bytes: pngBytes(),
  }));
  let asked = 0;
  const frozen: AssetOrganizer = {
    organize: async () => {
      asked += 1;
      return organized;
    },
  };
  const doc = createNewDocument();
  doc.markdown = '![pic](pic.png)';
  const bundle = await generateMarkdownBundle(doc, {allowRemoteAssets: false, assets: frozen});
  expect(asked).toBe(1);
  const zip = await JSZip.loadAsync(await bundle.arrayBuffer());
  const markdown = await zip.file('document.md')!.async('string');
  const expected = 'assets/' + organized.assets[0]!.sha256 + '.png';
  expect(markdown).toContain(expected);
  expect(zip.file(expected)).toBeDefined();
});

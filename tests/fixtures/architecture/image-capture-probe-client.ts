import {installWebEnginePorts} from '@/src/platform/web/enginePorts';
// 探针页也是宿主 ✓：与应用启动同一套端口装配（引擎不知道宿主 ✓）。
installWebEnginePorts();
import {generateImages} from '@marklflow/engine/src/export/imageCapture';
import {generateImageWeb} from '@/src/platform/web/imageExport';
import {prepareExportContent} from '@marklflow/engine/src/export/exportContent';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';
import corpus from '../export-source/image-corpus.json';

/**
 * **捕获层与组装层的探针** ✓ ⇒⇒ 在**真浏览器**里量真实现 ✓ ⇒⇒⇒④
 *
 * **量哪两层** ⇒⇒
 * - **捕获层**（`generateImages` ✓）⇒⇒ 页 ⇒⇒ 画布 ⇒⇒⇒④
 * - **组装层**（`generateImageWeb` ✓）⇒⇒ 字节 ⇒⇒ 产物文件 ⇒⇒⇒④
 *
 * **样本** ⇒⇒ `tests/fixtures/export-source/image-corpus.json` ✓ ⇒⇒
 * ⇒⇒⇒④ 与流程用例**同一份** ⇒⇒（`INV-TEST-3` ✓）⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §6（U3 ✓）⇒⇒⇒④
 */

const output = document.querySelector('[data-state]');

/** **是不是 PNG** ⇒⇒ 那八个魔数字节 ✓ ⇒⇒⇒④ */
function isPngBytes(value: Uint8Array): boolean {
  return (
    value[0] === 0x89 &&
    value[1] === 0x50 &&
    value[2] === 0x4e &&
    value[3] === 0x47 &&
    value[4] === 0x0d &&
    value[5] === 0x0a &&
    value[6] === 0x1a &&
    value[7] === 0x0a
  );
}

/** **画布上那一种颜色有多少个像素** ⇒⇒ 用来证"文档里那张图真的进去了" ✓ ⇒⇒⇒④ */
function countColour(canvas: HTMLCanvasElement, colour: readonly [number, number, number]): number {
  const ctx = canvas.getContext('2d');
  if (!ctx) return -1;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let count = 0;
  for (let index = 0; index < data.length; index += 4) {
    const r = data[index] ?? 0,
      g = data[index + 1] ?? 0,
      b = data[index + 2] ?? 0;
    if (
      Math.abs(r - colour[0]) < 24 &&
      Math.abs(g - colour[1]) < 24 &&
      Math.abs(b - colour[2]) < 24
    )
      count += 1;
  }
  return count;
}

/** **画布上有没有墨** ⇒⇒ 与捕获层自己的判据**同一个口径** ✓ ⇒⇒⇒④ */
function hasInk(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let index = 3; index < data.length; index += 4) if ((data[index] ?? 0) !== 0) return true;
  return false;
}

void (async () => {
  try {
    const doc = createNewDocument('图样本');
    doc.markdown = corpus.markdown;
    // **冻结条件与导出那一次一样** ⇒⇒ 页与图才是同一份 ⇒⇒⇒④
    const artifact = await prepareExportContent(doc, {mathMode: 'svg', allowRemoteAssets: false});
    const captured = await generateImages(artifact, {title: 'sample', scope: 'pages'});
    const capture = captured.map((page) => ({
      page: page.page,
      width: page.width,
      height: page.height,
      pngBytes: page.png.length,
      isPngBytes: isPngBytes(page.png),
      hasInk: hasInk(page.canvas),
      redPixels: countColour(page.canvas, corpus.asset.red as unknown as [number, number, number]),
    }));
    // **组装层** ⇒⇒ 分页图 ⇒⇒ ZIP ⇒⇒⇒④
    const zip = await generateImageWeb(artifact, {
      title: 'sample',
      codec: 'png',
      scope: 'pages',
      quality: 80,
    });
    const zipBytes = new Uint8Array(await zip.arrayBuffer());
    const entries = await readZipEntries(zipBytes);
    const report: Record<string, unknown> = {
      capture,
      capturePageCount: captured.length,
      assembled: {
        bytes: zipBytes.length,
        isZipHeader: zipBytes[0] === 0x50 && zipBytes[1] === 0x4b,
        entries,
      },
    };
    if (output) {
      output.textContent = JSON.stringify(report);
      output.setAttribute('data-state', 'ready');
    }
  } catch (error) {
    if (output) {
      output.textContent = String(error);
      output.setAttribute('data-state', 'error');
    }
  }
})();

/** **读 ZIP 里的条目名与首字节** ⇒⇒ 组装层的契约就这两样 ✓ ⇒⇒⇒④ */
async function readZipEntries(
  bytes: Uint8Array,
): Promise<{name: string; isPngBytes: boolean; size: number}[]> {
  const {default: JSZip} = await import('jszip');
  const zip = await JSZip.loadAsync(bytes);
  const names = Object.keys(zip.files).sort();
  const entries: {name: string; isPngBytes: boolean; size: number}[] = [];
  for (const name of names) {
    const file = zip.files[name];
    if (!file || file.dir) continue;
    const content = new Uint8Array(await file.async('uint8array'));
    entries.push({name, isPngBytes: isPngBytes(content), size: content.length});
  }
  return entries;
}

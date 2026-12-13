import {encodeAvif} from '../../../src/core/platform/web/imageExport';
import {AvifUnsupportedError} from '../../../src/core/model/exportErrors';

/**
 * **编码层的探针** ✓ ⇒⇒ 在**真浏览器**里量真实现 ✓ ⇒⇒ ⇒④
 *
 * **为什么要有这一页** ⇒⇒ 编码层要一张**真画布** ⇒⇒ jsdom 没有画布 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 而"浏览器能不能编 AVIF"这件事**本身**就是环境事实 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 只能在真浏览器里量 ⇒⇒ ⇒④
 *
 * **量什么** ⇒⇒ 浏览器给回的类型 ✓、字节是不是 AVIF ✓、字节是不是 PNG ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 编成了 ⇒⇒ 把字节解回图片 ⇒⇒ 看颜色对不对 ⇒⇒ ⇒④
 *
 * **样本** ⇒⇒ 8×8 的 rgb(12,34,56) ⇒⇒ 与 Rust 侧那份用例**同一个颜色** ⇒⇒ ⇒④
 * ⇒⇒ ⇒④（`INV-TEST-3`：同一份样本贯穿各层 ✓）⇒⇒ ⇒④
 */

const output = document.querySelector('[data-state]');

/** **那一小块的颜色** ✓ ⇒⇒ 与 Rust 侧那份用例同色 ✓ ⇒⇒ ⇒④ */
const COLOUR = [12, 34, 56] as const;

function paint(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('没有画布');
  ctx.fillStyle = `rgb(${COLOUR[0]}, ${COLOUR[1]}, ${COLOUR[2]})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

/** **是不是 PNG** ⇒⇒ 那八个魔数字节 ✓ ⇒⇒ ⇒④ */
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

/** **第 4–8 字节是不是 ftyp** ⇒⇒ 且前 64 字节里有 avif 品牌 ✓ ⇒⇒ ⇒④ */
function isAvifBytes(value: Uint8Array): boolean {
  const text = new TextDecoder().decode(value.subarray(0, 64));
  return text.slice(4, 8) === 'ftyp' && text.includes('avif');
}

/** **把字节解回图片** ⇒⇒ 看颜色对不对 ⇒⇒ ⇒④ */
async function decodedColour(bytes: Uint8Array): Promise<number[] | null> {
  try {
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
  } catch {
    return null;
  }
}

void (async () => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    paint(canvas);
    const report: Record<string, unknown> = {
      // **浏览器自己说的类型** ✓ ⇒⇒ 它说 PNG 就是编不出来 ✓ ⇒⇒ ⇒④
      claimedType: 'unknown',
      bytesLength: 0,
      isAvifBytes: false,
      isPngBytes: false,
      decodedColour: null,
      colourMatches: false,
      outcome: 'unknown',
      errorName: '',
    };
    try {
      const blob = await encodeAvif(canvas);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      report.claimedType = blob.type;
      report.bytesLength = bytes.length;
      report.isAvifBytes = isAvifBytes(bytes);
      report.isPngBytes = isPngBytes(bytes);
      const colour = await decodedColour(bytes);
      report.decodedColour = colour;
      report.colourMatches =
        colour !== null &&
        colour[0] === COLOUR[0] &&
        colour[1] === COLOUR[1] &&
        colour[2] === COLOUR[2];
      report.outcome = 'encoded';
    } catch (error) {
      // **编不出来** ⇒⇒ 报出**是哪一种错** ⇒⇒ 端到端据此判"明说"还是"闷掉" ✓ ⇒⇒ ⇒④
      report.outcome = 'refused';
      report.errorName = error instanceof AvifUnsupportedError ? 'AvifUnsupportedError' : 'other';
      report.errorMessage = String(error);
    }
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

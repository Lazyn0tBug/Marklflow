import type {ArchiveManifestEntry, ExportHtmlArtifact} from '@marklflow/engine/model';
import {
  AvifUnsupportedError,
  ImageAssemblyError,
  ImageEncodeError,
  validateArchiveManifest,
} from '@marklflow/engine/model';

import {generateImages} from '@marklflow/engine';
import {
  imagePageName,
  type ImageCodec,
  type ImageScope,
} from '../../application/exports/exportFile';
import {packArchiveEntriesWeb} from './archiveWriter';

/**
 * **模型：Web 根的图片导出** ✓ ⇒⇒
 *
 * **实体**：捕获的页 ⇒⇒ 画布 ⇒⇒ 目标格式的字节 ✓ ⇒⇒
 * **关系**：PNG 字节与画布**并存** ⇒⇒ 画布要交给浏览器自己的编码器 ✓ ⇒⇒
 * **不变量**：AVIF **不自动退回 PNG** ⇒⇒ 判据是**字节头** ✓（类型只是早退 ✓）⇒⇒（`INV-IMG-4` ✓）⇒⇒
 * **边界**：质量由浏览器决定 ⇒⇒ `quality` 参数在此无效 ✓（`INV-IMG-5` ✓）⇒⇒ 不负责保存 ✓ ⇒⇒
 * **出处**：设计 §8.6 ✓ ⇒⇒
 */

/**
 * **编出来的字节是不是 AVIF** ⇒⇒ 判据是**类型 + 字节头** ✓ ⇒⇒⇒④
 *
 * **为什么类型不够** ⇒⇒ 类型是**浏览器自己说的** ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ "说了是 AVIF"与"字节确实是 AVIF"是两回事 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 契约是字节级的 ⇒⇒ 判据也得是字节级的 ⇒⇒⇒④
 *
 * **为什么单独成一步** ⇒⇒ 这一步是**判据** ⇒⇒ 不碰画布 ⇒⇒⇒④
 * ⇒⇒⇒④ 于是它能被直接测 ⇒⇒ 不必为了测它去造一张画布 ⇒⇒⇒④
 * ⇒⇒⇒④（与 Rust 侧那份同构：`encode_avif_bytes` 与命令层拆开 ✓）⇒⇒⇒④
 *
 * **静默退回不算成功** ⇒⇒ 浏览器编不出 AVIF 时会给回 PNG ⇒⇒⇒④
 * ⇒⇒⇒④ 那种字节**绝不冒充 AVIF** ⇒⇒ 契约 `INV-ART-AVIF-2` ✓ ⇒⇒⇒④
 *
 * **两种"没成"要分开** ⇒⇒⇒④
 * ⇒⇒⇒④ **类型就不是 AVIF** ⇒⇒ 那是**这个浏览器编不出** ⇒⇒ 环境事实 ⇒⇒ 改选 PNG 就能成 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ **类型说是、字节不是** ⇒⇒ 那是**编码出了问题** ⇒⇒ 不是用户的错 ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 两者的机器码不同 ⇒⇒ 定位与说法都不同 ⇒⇒⇒④
 */
export async function assertEncodedAvif(blob: Blob | null): Promise<Blob> {
  // **类型是早退的那一道** ⇒⇒ 浏览器自己说了不是 AVIF ⇒⇒ 不用再读字节 ⇒⇒⇒④
  // ⇒⇒⇒④ **强制点是下面那一步**（字节头 ✓）⇒⇒ 去掉类型这一行，用例照样绿 ✓ ⇒⇒⇒④
  if (!blob || blob.type !== 'image/avif') throw new AvifUnsupportedError();
  // **只读文件头** ⇒⇒ 判据是"这是不是一个 AVIF 文件" ⇒⇒ 不是把整张图读一遍 ⇒⇒⇒④
  const head = new Uint8Array(await blob.slice(0, AVIF_HEADER_BYTES).arrayBuffer());
  if (!isAvifHeader(head)) throw new ImageEncodeError('invalid-bytes');
  return blob;
}

/** **判文件头** ⇒⇒ 第 4–8 字节是 `ftyp` ⇒⇒ 且前 64 字节里有 `avif` 品牌 ⇒⇒⇒④ */
export function isAvifHeader(head: Uint8Array): boolean {
  if (head.length < 12) return false;
  const text = new TextDecoder().decode(head);
  return text.slice(4, 8) === 'ftyp' && text.includes('avif');
}

/** **读多少字节当文件头** ⇒⇒ 64 字节装得下 major 与 compatible 品牌 ✓ ⇒⇒⇒④ */
const AVIF_HEADER_BYTES = 64;

/**
 * 一张画布 ⇒⇒ AVIF 字节 ✓ ⇒⇒ **验类型** ⇒⇒ 静默退回 PNG 时**不算成功** ✓ ⇒⇒
 *
 * **为什么用浏览器自己的编码器** ⇒⇒ 应用因此**不含 WASM 编码器** ⇒⇒⇒④
 */
export async function encodeAvif(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((value) => resolve(value), 'image/avif'),
  );
  // **静默退回的判据就是这个类型** ✓ ⇒⇒ 不是 image/avif ⇒⇒ 就是没编出来 ✓ ⇒⇒
  return assertEncodedAvif(blob);
}

/** 一页 ⇒⇒ 目标格式的字节 ✓ ⇒⇒ */
async function encodePage(
  canvas: HTMLCanvasElement,
  png: Uint8Array,
  codec: ImageCodec,
): Promise<Uint8Array> {
  if (codec === 'png') return png;
  const blob = await encodeAvif(canvas);
  return new Uint8Array(await blob.arrayBuffer());
}

/** 分页图清单（Web 端主路径）：逐页捕获编码后产出中立 `ArchiveManifestEntry[]` ✓。 */
export async function generateImagePageEntriesWeb(
  artifact: ExportHtmlArtifact,
  options: {title: string; codec: ImageCodec; quality: number},
): Promise<ArchiveManifestEntry[]> {
  void options.quality; // Web 根的编码质量由浏览器决定 ⇒⇒ 质量参数只作用于原生根 ✓
  const captured = await generateImages(artifact, {title: options.title, scope: 'pages'});
  if (captured.length === 0) throw new ImageAssemblyError('no-pages');
  const entries: ArchiveManifestEntry[] = [];
  for (const page of captured) {
    const bytes = await encodePage(page.canvas, page.png, options.codec);
    entries.push({
      archivePath: imagePageName(options.title, page.page, options.codec),
      source: {kind: 'bytes', data: bytes},
    });
  }
  validateArchiveManifest(entries);
  return entries;
}

/**
 * **导出图片** ✓ ⇒⇒ 整篇一张 / 每页一张打包成 zip ✓ ⇒⇒⇒④
 *
 * **组装层归组装层** ⇒⇒ "没有可导出的页面"与"打包没成"都是**组装**的事 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 机器码指得到层 ⇒⇒ 定位不靠读日志正文 ✓ ⇒⇒⇒④
 */
export async function generateImageWeb(
  artifact: ExportHtmlArtifact,
  options: {title: string; codec: ImageCodec; scope: ImageScope; quality: number},
): Promise<Blob> {
  void options.quality; // Web 根的编码质量由浏览器决定 ⇒⇒ 质量参数只作用于原生根 ✓
  if (options.scope === 'whole') {
    const captured = await generateImages(artifact, {title: options.title, scope: 'whole'});
    const [first] = captured;
    if (!first) throw new ImageAssemblyError('no-pages');
    const bytes = await encodePage(first.canvas, first.png, options.codec);
    return new Blob([bytes as BlobPart], {
      type: options.codec === 'png' ? 'image/png' : 'image/avif',
    });
  }
  const entries = await generateImagePageEntriesWeb(artifact, {
    title: options.title,
    codec: options.codec,
    quality: options.quality,
  });
  return await packArchiveEntriesWeb(entries, {
    compression: 'STORE',
    imageAssemblyErrorOnFailure: true,
  });
}

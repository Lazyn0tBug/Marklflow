import JSZip from 'jszip';
import type {ExportHtmlArtifact} from '../../model/exportHtml';
import {generateImages} from '../../export/imageCapture';
import {
  imagePageName,
  type ImageCodec,
  type ImageScope,
} from '../../../application/exports/exportFile';

/**
 * **Web 根的图片导出** ✓ ⇒⇒
 *
 * **AVIF 用浏览器原生编码器** ✓ ⇒⇒ 应用因此**不含 WASM 编码器** ✓ ⇒⇒ ⇒⇒
 *
 * **`toBlob('image/avif')` 可能静默给出 PNG** ✓ ⇒⇒ ⇒⇒ 此时**不自动退回** ✓ ⇒⇒
 * ⇒⇒ 抛出 `AvifUnsupportedError` ✓ ⇒⇒ 由上层**警告并把选择权交给用户** ✓ ⇒⇒ ⇒⇒
 */

/** **AVIF 编不出来** ⇒⇒ 上层据此警告用户并让用户决定是否退回 PNG ✓ ⇒⇒ */
export class AvifUnsupportedError extends Error {
  constructor() {
    super('此浏览器不支持 AVIF 编码');
    this.name = 'AvifUnsupportedError';
  }
}

/** 一张画布 ⇒ ⇒ AVIF 字节 ✓ ⇒⇒ **验类型** ⇒⇒ 静默退回 PNG 时**不算成功** ✓ ⇒⇒ */
async function encodeAvif(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((value) => resolve(value), 'image/avif'),
  );
  // **静默退回的判据就是这个类型** ✓ ⇒⇒ 不是 image/avif ⇒⇒ 就是没编出来 ✓ ⇒⇒ ⇒⇒
  if (!blob || blob.type !== 'image/avif') throw new AvifUnsupportedError();
  return blob;
}

/** 一页 ⇒ ⇒ 目标格式的字节 ✓ ⇒⇒ */
async function encodePage(
  canvas: HTMLCanvasElement,
  png: Uint8Array,
  codec: ImageCodec,
): Promise<Uint8Array> {
  if (codec === 'png') return png;
  const blob = await encodeAvif(canvas);
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * **导出图片** ✓ ⇒⇒ 整篇一张 / 每页一张打包成 zip ✓ ⇒⇒ ⇒⇒
 */
export async function generateImageWeb(
  artifact: ExportHtmlArtifact,
  options: {title: string; codec: ImageCodec; scope: ImageScope; quality: number},
): Promise<Blob> {
  void options.quality; // Web 根的编码质量由浏览器决定 ⇒⇒ 质量参数只作用于原生根 ✓
  const captured = await generateImages(artifact, {title: options.title, scope: options.scope});
  if (options.scope === 'whole') {
    const [first] = captured;
    if (!first) throw new Error('图片导出：没有可导出的页面');
    const bytes = await encodePage(first.canvas, first.png, options.codec);
    return new Blob([bytes as BlobPart], {
      type: options.codec === 'png' ? 'image/png' : 'image/avif',
    });
  }
  const zip = new JSZip();
  for (const page of captured) {
    const bytes = await encodePage(page.canvas, page.png, options.codec);
    zip.file(imagePageName(options.title, page.page, options.codec), bytes);
  }
  return zip.generateAsync({type: 'blob'});
}

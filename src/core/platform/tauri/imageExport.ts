import JSZip from 'jszip';
import type {ExportHtmlArtifact} from '../../model/exportHtml';
import {generateImages} from '../../export/imageCapture';
import {
  imagePageName,
  type ImageCodec,
  type ImageScope,
} from '../../../application/exports/exportFile';

/**
 * **原生根的图片导出** ✓ ⇒⇒
 *
 * **AVIF 由 Rust 侧编** ✓ ⇒⇒ （`image` 的 avif 编码器 ⇒⇒ 内封装 ravif ✓ ⇒⇒ 纯 Rust ✓）
 * ⇒⇒ **质量取文档设置** ✓、**速度固定 6** ✓ ⇒⇒ ⇒⇒
 *
 * **原生侧不会静默退回** ✓ ⇒⇒ 编码是我们自己做的 ⇒⇒ 编不出来就是**报错** ✓ ⇒⇒ ⇒⇒
 */

/** 一页 PNG ⇒ ⇒ AVIF 字节 ✓ ⇒⇒ 交给 Rust 侧的 `encode_avif` ✓ ⇒⇒ */
async function encodeAvifNative(png: Uint8Array, quality: number): Promise<Uint8Array> {
  const native = await import('@tauri-apps/api/core');
  if (!native.isTauri()) throw new Error('原生图片编码仅在桌面应用中可用');
  // **字节按数组传** ⇒⇒ Tauri 的 IPC 是 JSON ⇒⇒ ⇒⇒ 一页 PNG 的数组不小 ⇒⇒
  // 这是原生侧唯一的额外开销 ⇒⇒ 换来的是**纯 Rust 编码**与**无 WASM 依赖** ✓ ⇒⇒ ⇒⇒
  const value = await native.invoke('encode_avif', {png: Array.from(png), quality});
  if (!Array.isArray(value)) throw new Error('原生图片编码：返回形状不对');
  return Uint8Array.from(value as number[]);
}

/** 导出图片 ✓ ⇒⇒ 整篇一张 / 每页一张打包成 zip ✓ ⇒⇒ ⇒⇒ */
export async function generateImageNative(
  artifact: ExportHtmlArtifact,
  options: {title: string; codec: ImageCodec; scope: ImageScope; quality: number},
): Promise<Blob> {
  const captured = await generateImages(artifact, {title: options.title, scope: options.scope});
  if (options.scope === 'whole') {
    const [first] = captured;
    if (!first) throw new Error('图片导出：没有可导出的页面');
    const bytes =
      options.codec === 'png' ? first.png : await encodeAvifNative(first.png, options.quality);
    return new Blob([bytes as BlobPart], {
      type: options.codec === 'png' ? 'image/png' : 'image/avif',
    });
  }
  const zip = new JSZip();
  for (const page of captured) {
    const bytes =
      options.codec === 'png' ? page.png : await encodeAvifNative(page.png, options.quality);
    zip.file(imagePageName(options.title, page.page, options.codec), bytes);
  }
  return zip.generateAsync({type: 'blob'});
}

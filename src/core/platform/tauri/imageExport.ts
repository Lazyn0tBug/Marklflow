import JSZip from 'jszip';
import type {ExportHtmlArtifact} from '../../model/exportHtml';
import {ImageAssemblyError, ImageEncodeError} from '../../model/exportErrors';
import {generateImages} from '../../export/imageCapture';
import {
  imagePageName,
  type ImageCodec,
  type ImageScope,
} from '../../../application/exports/exportFile';

/**
 * **模型：原生根的图片导出** ✓ ⇒⇒
 *
 * **实体**：捕获的页 ⇒ ⇒ PNG 字节 ⇒ ⇒ AVIF 字节（Rust 编 ✓）✓ ⇒⇒
 * **关系**：PNG 字节经 IPC 交 Rust ⇒ ⇒ 原生侧**不会静默退回** ✓ ⇒⇒
 * **不变量**：编不出来即报错 ✓（`INV-IMG-4` ✓）；质量取文档设置 ✓（`INV-IMG-5` ✓）⇒⇒
 * **边界**：不负责保存对话框 ✓ ⇒ ⇒ 不负责页数判定 ✓ ⇒ ⇒ ⇒⇒
 * **出处**：设计 §8.6 ✓ ⇒ ⇒ ⇒⇒
 */

/**
 * 一页 PNG ⇒ ⇒ AVIF 字节 ✓ ⇒⇒ 交给 Rust 侧的 `encode_avif` ✓ ⇒⇒
 *
 * **为什么编在 Rust 侧** ⇒⇒ `image` 的 avif 编码器内封装 ravif ✓ ⇒⇒ **纯 Rust** ✓
 * ⇒⇒ 应用因此**不含 WASM 编码器** ✓ ⇒⇒ ⇒⇒
 */
async function encodeAvifNative(png: Uint8Array, quality: number): Promise<Uint8Array> {
  const native = await import('@tauri-apps/api/core');
  // **没有编码器** ⇒⇒ 那是**编码层**的事 ⇒⇒ ⇒④
  if (!native.isTauri()) throw new ImageEncodeError('encoder-unavailable');
  // **字节按数组传** ⇒⇒ Tauri 的 IPC 是 JSON ⇒⇒ ⇒⇒ 一页 PNG 的数组不小 ⇒⇒
  // 这是原生侧唯一的额外开销 ⇒⇒ 换来的是**纯 Rust 编码**与**无 WASM 依赖** ✓ ⇒⇒ ⇒⇒
  const value = await native.invoke('encode_avif', {png: Array.from(png), quality});
  // **返回形状不对** ⇒⇒ 那是**编码层**的事 ⇒⇒ ⇒④
  if (!Array.isArray(value)) throw new ImageEncodeError('invalid-bytes');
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
    if (!first) throw new ImageAssemblyError('no-pages');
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
  try {
    return await zip.generateAsync({type: 'blob'});
  } catch (error) {
    // **打包没成** ⇒⇒ 那是组装层的事 ⇒⇒ ⇒④
    throw new ImageAssemblyError('pack-failed');
  }
}

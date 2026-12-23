import type {ArchiveManifestEntry, PaperSize} from '@marklflow/engine/model';

import type {ExportFile} from '../../application/exports/exportFile';
import type {PdfDeliveryReceipt, SaveReceipt} from '../../application/exports/exportService';
import {createPlatformExportService} from '../exportPlugins';
import {printNativePdf, selectNativeSave, writeNativeZipManifest} from './files';
import {generateImageNative, generateImagePageEntriesNative} from './imageExport';

/**
 * 原生根的 PDF 交付：目标由人在原生保存对话框里选 ✓，打印走静默路径 ✓。
 *
 * **取消 ⇒ 没有 key ⇒ 什么都不写** ✓；
 * **提交失败 ⇒ 回执不是 saved ⇒ 算失败 ✓**（原文件未动 ✓ ✓）。
 * 目标在 finally 里释放 ✓ —— 成败都撤 ✓ ✓。
 *
 * **那张纸一起过去** ✓ ⇒⇒ 原生侧按它设页面尺寸 ✓ ⇒⇒ 产物与预览同一张纸 ✓
 * ⇒⇒ 契约 `INV-PAPER-2` ✓ ⇒⇒⇒④
 */
export async function deliverPdfNative(
  html: string,
  file: ExportFile,
  paperSize: PaperSize = 'A4',
): Promise<PdfDeliveryReceipt> {
  const target = await selectNativeSave(file.name);
  if (!target) return 'cancelled';
  try {
    const receipt = await printNativePdf(target.key, html, paperSize);
    return receipt === 'saved' ? 'saved' : 'failed';
  } catch {
    return 'failed';
  } finally {
    await target.release();
  }
}

/**
 * 原生根的流式 ZIP 归档交付（《原生执行器端口与双端演进契约》§3 ✓）：
 * - 先在前端完成中立归档清单制备，再打开原生保存对话框；用户取消不落盘 ✓；
 * - 交给 Rust `write_native_zip_manifest` 流式装包 + 原子替换，`finally` 兜底回收授权句柄 ✓；
 * - 运行时不加载 `jszip` ✓。
 */
export async function deliverArchiveNative(
  entries: readonly ArchiveManifestEntry[],
  file: ExportFile,
): Promise<SaveReceipt | 'cancelled'> {
  const target = await selectNativeSave(file.name);
  if (!target) return 'cancelled';
  try {
    await writeNativeZipManifest(target.key, entries);
    return 'saved';
  } finally {
    await target.release();
  }
}

/**
 * 原生根的导出服务 ✓。
 *
 * **生成那一份与 Web 根是同一套格式插件** ✓ —— 差别只在**谁来写** ✓（浏览器下载 ✓ ／ 原生静默 ✓）。
 */
export const nativeExportService = createPlatformExportService({
  // 字节格式也走原生保存对话框 ✓：名字落在用户选的位置上 ✓ ✓。
  selectSave: (file) => selectNativeSave(file.name),
  deliverArchive: deliverArchiveNative,
  deliverPdf: deliverPdfNative,
  generateImage: generateImageNative,
  generateImagePageEntries: generateImagePageEntriesNative,
  preferAuthorizedResources: true,
});

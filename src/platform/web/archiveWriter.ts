import {
  ImageAssemblyError,
  validateArchiveManifest,
  type ArchiveManifestEntry,
} from '@marklflow/engine/model';

import type {ExportFile, ExportFormat} from '../../application/exports/exportFile';
import type {ExportKernelHost, SaveReceipt} from '../../application/exports/exportService';
import {selectWebSave} from './byteDelivery';

const MARKDOWN_BUNDLE_WEB_MAX_BYTES = 50 * 1024 * 1024;

export interface WebArchivePackOptions {
  compression?: 'STORE' | 'DEFLATE';
  maxBytes?: number;
  maxBytesMessage?: string;
  imageAssemblyErrorOnFailure?: boolean;
}

/**
 * **模型：Web 端归档清单打包器（与原生 Rust 流式 ZIP 共享同一份 `ArchiveManifestEntry` 契约）** ✓
 *
 * **实体**：中立归档清单 ⇒⇒ 懒加载 `jszip` ⇒⇒ ZIP `Blob` ✓；
 * **边界**：仅运行在 Web 组合根，拒绝 `authorized-resource`（Web 无原生句柄直读能力）✓；
 * 桌面原生导出走 `write_native_zip_manifest`，运行时不触发本模块与 `jszip` ✓。
 */
export async function packArchiveEntriesWeb(
  entries: readonly ArchiveManifestEntry[],
  options: WebArchivePackOptions = {},
): Promise<Blob> {
  validateArchiveManifest(entries);
  const {default: JSZip} = await import('jszip');
  const zip = new JSZip();
  for (const entry of entries) {
    if (entry.source.kind === 'utf8') {
      zip.file(entry.archivePath, entry.source.text);
    } else if (entry.source.kind === 'bytes') {
      zip.file(entry.archivePath, entry.source.data);
    } else {
      throw new Error(`Web 归档器不支持直接读取授权资源：${entry.archivePath}`);
    }
  }
  const compression = options.compression ?? 'STORE';
  let bytes: Uint8Array;
  try {
    bytes = await zip.generateAsync({type: 'uint8array', compression});
  } catch (error) {
    if (options.imageAssemblyErrorOnFailure) {
      throw new ImageAssemblyError('pack-failed');
    }
    throw error;
  }
  if (options.maxBytes !== undefined && bytes.byteLength > options.maxBytes) {
    throw new Error(options.maxBytesMessage ?? `归档包超过大小限制`);
  }
  return new Blob([Uint8Array.from(bytes).buffer], {type: 'application/zip'});
}

/** Web 根统一归档交付：先按清单打包，再经浏览器保存选址 / 下载回退落盘。 */
export async function deliverArchiveWeb(
  entries: readonly ArchiveManifestEntry[],
  file: ExportFile,
  format: ExportFormat,
  selectSave: ExportKernelHost['selectSave'] = selectWebSave,
): Promise<SaveReceipt | 'cancelled'> {
  const isImagePages = format === 'image-pages-png' || format === 'image-pages-avif';
  const blob = await packArchiveEntriesWeb(
    entries,
    format === 'markdown-bundle'
      ? {
          compression: 'DEFLATE',
          maxBytes: MARKDOWN_BUNDLE_WEB_MAX_BYTES,
          maxBytesMessage: 'Markdown资源包超过50MB限制',
        }
      : {
          compression: 'STORE',
          imageAssemblyErrorOnFailure: isImagePages,
        },
  );
  const target = await selectSave(file);
  if (!target) return 'cancelled';
  return await target.save(blob);
}

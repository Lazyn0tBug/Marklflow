import type {ArchiveManifestEntry, DocumentRecord} from '@marklflow/engine/model';
import type {AssetOrganizer} from '@marklflow/engine';

import type {ExportFormatPlugin} from '../plugin';
import {markdownExportMeta} from './descriptors';

export {markdownExportMeta};

/**
 * **Markdown 源格式插件（`markdown` / `markdown-bundle`）** ✓ ⇒⇒
 *
 * **模型**：直接消费源文与冻结资产（`inputMode: 'source'`），刻意不经 HTML 制备，
 * 确保 `markdown` 产物与源文逐字节一致（`INV-ART-MD-1` ✓）。
 */
export interface MarkdownPluginPorts {
  generateMarkdownBundle(
    doc: DocumentRecord,
    options: {allowRemoteAssets: boolean; assets: AssetOrganizer},
  ): Promise<Blob>;
  /** 可选中立归档清单生成端口：与 `context.deliverArchive` 联用时实现原生零 `jszip` 流式装包 ✓。 */
  prepareMarkdownBundleManifest?(
    doc: DocumentRecord,
    options: {allowRemoteAssets: boolean; assets: AssetOrganizer},
  ): Promise<readonly ArchiveManifestEntry[]>;
}

export function createMarkdownExportPlugin(ports: MarkdownPluginPorts): ExportFormatPlugin {
  return {
    id: 'markdown',
    formats: ['markdown', 'markdown-bundle'],
    // Source saving is deliberately separate and never renders formulas or diagrams.
    inputMode: 'source',
    meta: markdownExportMeta,
    async execute(context) {
      if (context.format === 'markdown') {
        return await context.deliverBytes(
          new Blob([context.document.markdown], {type: 'text/markdown;charset=utf-8'}),
        );
      }
      if (ports.prepareMarkdownBundleManifest && context.deliverArchive) {
        const entries = await ports.prepareMarkdownBundleManifest(context.document, {
          allowRemoteAssets: context.allowRemoteAssets,
          assets: context.frozenAssets,
        });
        return await context.deliverArchive(entries);
      }
      return await context.deliverBytes(
        await ports.generateMarkdownBundle(context.document, {
          allowRemoteAssets: context.allowRemoteAssets,
          assets: context.frozenAssets,
        }),
      );
    },
  };
}

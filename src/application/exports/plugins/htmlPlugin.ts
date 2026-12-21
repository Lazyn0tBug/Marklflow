import type {DocumentRecord, ExportHtmlArtifact} from '@marklflow/engine/model';

import {requirePreparedArtifact, type ExportFormatPlugin} from '../plugin';
import {htmlExportMeta} from './descriptors';

export {htmlExportMeta};

/**
 * **HTML 网页格式插件（`editable-html` / `reading-html`）** ✓ ⇒⇒
 *
 * **模型**：消费内核制备的规范 HTML 产物（AR02 ✓）；`editable-html` 附加可恢复源载荷，
 * `reading-html` 输出轻量自包含网页 ✓。
 */
export interface HtmlPluginPorts {
  encodeEditableSource(doc: DocumentRecord, artifact: ExportHtmlArtifact): Promise<string>;
  generateHtml(artifact: ExportHtmlArtifact, options: {editablePayload?: string}): Promise<string>;
}

export function createHtmlExportPlugin(ports: HtmlPluginPorts): ExportFormatPlugin {
  return {
    id: 'html',
    formats: ['editable-html', 'reading-html'],
    inputMode: 'prepared-html',
    meta: htmlExportMeta,
    async execute(context) {
      const artifact = requirePreparedArtifact(context);
      const options =
        context.format === 'editable-html'
          ? {editablePayload: await ports.encodeEditableSource(context.document, artifact)}
          : {};
      return await context.deliverBytes(
        new Blob([await ports.generateHtml(artifact, options)], {
          type: 'text/html;charset=utf-8',
        }),
      );
    },
  };
}

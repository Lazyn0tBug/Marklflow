import {
  countPages as countPagesFromCapture,
  encodeEditableSource,
  exportDocumentToDocx,
  generateExportHtml,
  generateMarkdownBundle,
  generatePdfHtml,
  inspectDocx,
  prepareExportContent,
} from '@marklflow/engine';

import {
  ExportService,
  createExportRegistry,
  type ExportFormatPlugin,
  type ExportKernelHost,
} from '../application/exports/exportService';
import {createBuiltInExportPlugins} from '../application/exports/plugins/builtInPlugins';
import type {ImagePluginPorts} from '../application/exports/plugins/imagePlugin';
import type {PdfPluginPorts} from '../application/exports/plugins/pdfPlugin';

/**
 * **跨端共享导出插件装配（Web 与原生共用）** ✓ ⇒⇒
 *
 * **模型**：所有内置格式插件共享同一份引擎生成原语；Web 与原生组合根只需注入
 * 平台专属交付原语（保存选址 `selectSave`、打印交付 `deliverPdf`、图片捕获编码 `generateImage`），
 * 不再各自重复拼接格式级端口 ✓。新增格式插件只需在 `builtInPlugins.ts` 登记，双端组合根零改动 ✓。
 */
export interface PlatformExportDelivery {
  selectSave: ExportKernelHost['selectSave'];
  deliverPdf: PdfPluginPorts['deliverPdf'];
  generateImage: ImagePluginPorts['generateImage'];
}

export function createPlatformExportService(
  delivery: PlatformExportDelivery,
  extraPlugins: readonly ExportFormatPlugin[] = [],
): ExportService {
  const host: ExportKernelHost = {
    prepare: prepareExportContent,
    selectSave: delivery.selectSave,
    countPages: countPagesFromCapture,
    inspectDocx,
  };
  const registry = createExportRegistry([
    ...createBuiltInExportPlugins({
      encodeEditableSource,
      generateHtml: generateExportHtml,
      generatePdfHtml,
      deliverPdf: delivery.deliverPdf,
      inspectDocx,
      generateDocx: exportDocumentToDocx,
      generateMarkdownBundle,
      generateImage: delivery.generateImage,
    }),
    ...extraPlugins,
  ]);
  return new ExportService(host, registry);
}

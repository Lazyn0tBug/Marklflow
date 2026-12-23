import {
  countPages as countPagesFromCapture,
  encodeEditableSource,
  generateExportHtml,
  generateMarkdownBundle,
  generatePdfHtml,
  prepareExportContent,
  prepareMarkdownBundleManifest,
} from '@marklflow/engine';
// **docx 只住在子路径** ✓：barrel 是启动静态面，带着 docx 就把 vendor-docx 拖进首屏 ✓（engine/docx.ts ✓）。
import {exportDocumentToDocx, inspectDocx} from '@marklflow/engine/docx';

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
 * 平台专属交付原语（保存选址 `selectSave`、流式归档交付 `deliverArchive`、
 * 打印交付 `deliverPdf`、图片捕获编码 `generateImage` / `generateImagePageEntries`），
 * 不再各自重复拼接格式级端口 ✓。新增格式插件只需在 `builtInPlugins.ts` 登记，双端组合根零改动 ✓。
 */
export interface PlatformExportDelivery {
  selectSave: ExportKernelHost['selectSave'];
  deliverArchive?: ExportKernelHost['deliverArchive'];
  deliverPdf: PdfPluginPorts['deliverPdf'];
  generateImage: ImagePluginPorts['generateImage'];
  generateImagePageEntries?: ImagePluginPorts['generateImagePageEntries'];
  /** 仅桌面原生根为 true：让 `markdown-bundle` 的本地光栅图直走原生磁盘读取、不跨 IPC ✓。 */
  preferAuthorizedResources?: boolean;
}

export function createPlatformExportService(
  delivery: PlatformExportDelivery,
  extraPlugins: readonly ExportFormatPlugin[] = [],
): ExportService {
  const host: ExportKernelHost = {
    prepare: prepareExportContent,
    selectSave: delivery.selectSave,
    ...(delivery.deliverArchive ? {deliverArchive: delivery.deliverArchive} : {}),
  };
  const preferAuthorizedResources = delivery.preferAuthorizedResources === true;
  const registry = createExportRegistry([
    ...createBuiltInExportPlugins({
      encodeEditableSource,
      generateHtml: generateExportHtml,
      generatePdfHtml,
      deliverPdf: delivery.deliverPdf,
      inspectDocx,
      generateDocx: exportDocumentToDocx,
      generateMarkdownBundle,
      prepareMarkdownBundleManifest: (doc, options) =>
        prepareMarkdownBundleManifest(doc, {...options, preferAuthorizedResources}),
      generateImage: delivery.generateImage,
      ...(delivery.generateImagePageEntries
        ? {generateImagePageEntries: delivery.generateImagePageEntries}
        : {}),
      countPages: countPagesFromCapture,
    }),
    ...extraPlugins,
  ]);
  return new ExportService(host, registry);
}

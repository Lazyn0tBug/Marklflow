import {createExportRegistry, type ExportFormatPlugin, type ExportRegistry} from '../plugin';
import {createDocxExportPlugin, type DocxPluginPorts} from './docxPlugin';
import {createHtmlExportPlugin, type HtmlPluginPorts} from './htmlPlugin';
import {createImageExportPlugin, type ImagePluginPorts} from './imagePlugin';
import {createMarkdownExportPlugin, type MarkdownPluginPorts} from './markdownPlugin';
import {createPdfExportPlugin, type PdfPluginPorts} from './pdfPlugin';

export {
  BUILT_IN_EXPORT_DESCRIPTORS,
  docxExportMeta,
  htmlExportMeta,
  imageExportMeta,
  markdownExportMeta,
  pdfExportMeta,
} from './descriptors';

/**
 * **内置五大格式插件装配表** ✓ ⇒⇒
 *
 * 新增格式时只需新增一个独立插件模块并加入此处清单，导出内核 `ExportService` 零改动 ✓。
 */
export interface BuiltInExportPluginPorts
  extends MarkdownPluginPorts, HtmlPluginPorts, DocxPluginPorts, PdfPluginPorts, ImagePluginPorts {}

export function createBuiltInExportPlugins(
  ports: BuiltInExportPluginPorts,
): readonly ExportFormatPlugin[] {
  return [
    createMarkdownExportPlugin(ports),
    createHtmlExportPlugin(ports),
    createDocxExportPlugin(ports),
    createPdfExportPlugin(ports),
    createImageExportPlugin(ports),
  ];
}

export function createBuiltInExportRegistry(ports: BuiltInExportPluginPorts): ExportRegistry {
  return createExportRegistry(createBuiltInExportPlugins(ports));
}

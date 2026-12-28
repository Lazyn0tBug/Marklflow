import type {ExportHtmlArtifact, PaperSize} from '@marklflow/engine/model';

import type {ExportFile} from '../exportFile';
import {requirePreparedArtifact, type ExportFormatPlugin, type PdfDeliveryReceipt} from '../plugin';
import {pdfExportMeta} from './descriptors';

export {pdfExportMeta};

/**
 * **PDF 打印格式插件（`print-pdf`）** ✓ ⇒⇒
 *
 * **模型**：由冻结 HTML 生成打印文档并携带纸张尺寸交给宿主打印交付端口；
 * Web 端回执 `handed-off` 明确告知结果未知，原生端按真实落盘回执区分 `saved` / `cancelled` / `failed` ✓。
 */
export interface PdfPluginPorts {
  generatePdfHtml(artifact: ExportHtmlArtifact, options: {title: string}): Promise<string>;
  /** 打印交付 ✓：**纸张尺寸随去** ✓ ⇒⇒ 宿主窗口与文档同一张纸 ✓（设计 §7 ✓）。 */
  deliverPdf(html: string, file: ExportFile, paperSize?: PaperSize): Promise<PdfDeliveryReceipt>;
}

export function createPdfExportPlugin(ports: PdfPluginPorts): ExportFormatPlugin {
  return {
    id: 'pdf',
    formats: ['print-pdf'],
    inputMode: 'prepared-html',
    meta: pdfExportMeta,
    async execute(context) {
      const artifact = requirePreparedArtifact(context);
      const receipt = await ports.deliverPdf(
        await ports.generatePdfHtml(artifact, {title: context.file.baseName}),
        context.file,
        artifact.presentation.page.size,
      );
      if (receipt === 'cancelled') return context.result('cancelled', '已取消保存');
      if (receipt === 'failed')
        return context.result('failed', 'PDF 导出失败：目标未被写入，原文件未动');
      if (receipt === 'saved') return context.result('completed', '已保存 PDF 文件');
      // **交出去了，结果未知** ⇒⇒ 浏览器判不出打印还是取消 ⇒⇒⇒④
      // ⇒⇒⇒④ ⇒⇒ 那是"handed-off"而不是"completed" ⇒⇒ 界面不说成功 ✓ ⇒⇒⇒④
      // ⇒⇒⇒④ ⇒⇒ 文案用设计定的那句 ⇒⇒ 出处：导出与打印方案 §51 ✓ ⇒⇒⇒④
      return context.result('handed-off', '已提交 PDF 输出请求，请在系统对话框中完成保存。');
    },
  };
}

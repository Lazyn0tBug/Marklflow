import type {ExportHtmlArtifact, OutputIssue} from '@marklflow/engine/model';

import {requirePreparedArtifact, type ExportFormatPlugin} from '../plugin';

/**
 * **Word 原生文档格式插件（`docx`）** ✓ ⇒⇒
 *
 * **模型**：制备阶段统一使用 `svg` 公式形态以便兼容性审计与图形保底；
 * 存在 `unsupported` 项时直接阻断，存在可降级项时经 `review.confirmDocx` 确认后再产字节 ✓。
 */
export interface DocxPluginPorts {
  inspectDocx(artifact: ExportHtmlArtifact): readonly OutputIssue[];
  generateDocx(
    artifact: ExportHtmlArtifact,
    options: {allowSourceFallback: boolean},
  ): Promise<Blob>;
}

export function createDocxExportPlugin(ports: DocxPluginPorts): ExportFormatPlugin {
  return {
    id: 'docx',
    formats: ['docx'],
    inputMode: 'prepared-html',
    resolveMathMode: () => 'svg',
    async execute(context) {
      const artifact = requirePreparedArtifact(context);
      const issues = ports.inspectDocx(artifact);
      if (issues.some((issue) => issue.adaptation === 'unsupported'))
        return context.result('blocked', '存在不支持的内容，请修改后再导出', issues);
      if (issues.length && !(await context.review?.confirmDocx(issues, context.label)))
        return context.result('cancelled', '未确认转换，已取消导出', issues);
      return await context.deliverBytes(
        await ports.generateDocx(artifact, {allowSourceFallback: issues.length > 0}),
      );
    },
  };
}

import type {DocumentRecord} from '@marklflow/engine/model';
import {extractOutline} from '@marklflow/engine/parse';
import type {PreviewRendererPort} from './contracts';

/**
 * 文档实时渲染自检（纯应用层编排）。
 *
 * 经由共享 `PreviewRendererPort` 对当前文档冻结快照执行 mathml / svg 双模式渲染校验，
 * 避免表现层组件绕过共享渲染层直接调用引擎渲染入口。
 */
export async function runRenderSelfCheck(
  doc: DocumentRecord,
  renderer: PreviewRendererPort,
): Promise<string[]> {
  const frozen = structuredClone(doc);
  const logs: string[] = [];
  const controller = new AbortController();
  try {
    logs.push('检查冻结修订 ' + frozen.id + ' / Rev ' + frozen.revision);
    logs.push('大纲标题：' + extractOutline(frozen.markdown).length);
    for (const mode of ['mathml', 'svg'] as const) {
      const output = await renderer.render({
        document: {
          ...frozen,
          options: {...frozen.options, mathMode: mode},
        },
        kind: 'preview.flow',
        priority: 'foreground',
        signal: controller.signal,
      });
      logs.push(
        mode +
          '：生成 ' +
          output.html.length +
          ' 字符，警告 ' +
          (output.diagnosticCount ?? 0) +
          ' 项',
      );
    }
    logs.push(
      '当前样本渲染检查完成。未执行离线、分页、DOCX阅读器或系统打印验收；不能据此放行1.0。',
    );
  } catch (error) {
    logs.push('检查失败：' + String(error));
  }
  return logs;
}

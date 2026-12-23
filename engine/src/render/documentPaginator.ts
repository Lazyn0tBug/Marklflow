import {documentSchema} from '../model/documentSchema';
import type {DocumentRecord} from '../model/document';
import {renderDocument, throwIfAborted, type RenderDiagnostic} from './documentRenderer';
import {ResourceSet} from '../export/resourceSet';
import {DOCUMENT_CSS, documentStyle} from './documentPresentation';
import {paginatePreparedContent} from './htmlPaginator';
import type {LayoutReadiness} from '../export/documentPrint';
import type {DomScheduling} from './domScheduling';
import type {PaginatedDocument as PaginatedContent} from './htmlPaginator';
/** 分页产物 ✓：附渲染诊断 ✓（**横幅不进 html** ✓ ⇒⇒ 应用面消费 ✓）⇒⇒④。 */
export type PaginatedDocument = PaginatedContent & {diagnostics?: RenderDiagnostic[]};
/** Preview alone owns source parsing; export layout enters htmlPaginator directly. */
export async function paginateDocument(
  input: DocumentRecord,
  signal?: AbortSignal,
  scheduling: Omit<DomScheduling, 'signal'> = {},
  /** **会话资产集** ✓（设计《本地资源支持》§2 组织修订 ✓）：分页只消费准备产物 ✓，**不持本地端口** ✓。 */
  resources?: ResourceSet,
): Promise<PaginatedDocument> {
  const doc = documentSchema.parse(input),
    priority = scheduling.priority;
  throwIfAborted(signal);
  const rendered = await renderDocument(doc.markdown, doc.options.mathMode, signal, {
    ...scheduling,
    mermaidTheme: doc.theme.mermaidTheme,
  });
  // **分页与流式同一口径** ✓：资源级错误不拒整档 ✓（占位与横幅随 html 走 ✓）⇒⇒④。
  // **无集合 ⇒ 无绑定的那份** ✓：相对引用记为待处理 ✓（M6-3 ✓）——与有集合时同一语义 ✓。
  // **预览自动抓外链** ✓（2026-12-16 增补 ✓）：`remote: true` ⇒⇒ http 引用进资产（与流式同策 ✓）；
  // 导出仍按 `allowRemoteAssets` 选项冻结 ✓。
  const {html} = await (resources ?? new ResourceSet(undefined)).prepare(
    rendered.html,
    doc.assets,
    true,
  );
  throwIfAborted(signal);
  // **预览分页的图片就绪口径 = 降级** ✓：资产管线对未解析引用故意保留原 src（§2/§6：单条失败不整档失败 ✓）
  // ⇒⇒ 分页预览与流式同尺（裂图照排 ✓），不因一条坏引用整场判负 ✓；导出直入 htmlPaginator，仍按 `required` 门禁 ✓。
  const readiness: LayoutReadiness = {images: 'degraded'};
  const paginated = await paginatePreparedContent(
    {
      html,
      presentation: {
        css: DOCUMENT_CSS,
        variables: documentStyle(doc.theme),
        page: {size: doc.theme.paperSize, margins: doc.theme.margins},
      },
    },
    signal,
    priority ? {priority} : {},
    readiness,
  );
  // **分页与流式同一口径** ✓：诊断随数据出 ✓（横幅不进 html ✓ ⇒⇒ 状态台/消息区消费 ✓）⇒⇒④。
  return {...paginated, diagnostics: rendered.diagnostics};
}

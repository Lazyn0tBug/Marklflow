import {documentSchema} from '../model/documentSchema';
import type {DocumentRecord} from '../model/document';
import {renderDocument, assertArtifact, throwIfAborted} from './documentRenderer';
import {ResourceSet} from '@/src/core/export/resourceSet';
import {DOCUMENT_CSS, documentStyle} from './documentPresentation';
import {paginatePreparedContent, type PaginatedDocument} from './htmlPaginator';
import type {DomScheduling} from './domScheduling';
export type {PaginatedDocument} from './htmlPaginator';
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
  const rendered = await renderDocument(doc.markdown, doc.options.mathMode, signal, scheduling);
  assertArtifact(rendered);
  // **无集合 ⇒ 无绑定的那份** ✓：相对引用记为待处理 ✓（M6-3 ✓）——与有集合时同一语义 ✓。
  const {html} = await (resources ?? new ResourceSet(undefined)).prepare(rendered.html, doc.assets);
  throwIfAborted(signal);
  return paginatePreparedContent(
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
  );
}

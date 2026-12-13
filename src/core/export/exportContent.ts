import type {DocumentRecord} from '../model/document';
import {documentSchema} from '../model/documentSchema';
import {exportHtmlSchema, type ExportHtmlArtifact} from '../model/exportHtml';
import {renderDocument, assertArtifact} from '../render/documentRenderer';
import {DOCUMENT_CSS, documentStyle} from '../render/documentPresentation';
import {sha256Hex} from '../platform/crypto';
import {collectAssets, assertSelfContainedCss} from './documentAssets';
import {documentTitle, readFrontMatter} from '../parse/frontMatter';
/** One accepted source snapshot becomes one owned HTML artifact; no source attachments leak out. */
export async function prepareExportContent(
  input: DocumentRecord,
  options: {mathMode?: 'mathml' | 'svg'; allowRemoteAssets?: boolean} = {},
): Promise<ExportHtmlArtifact> {
  const doc = documentSchema.parse(input),
    mode = options.mathMode ?? doc.options.mathMode,
    remote = options.allowRemoteAssets ?? false;
  assertSelfContainedCss(DOCUMENT_CSS);
  const rendered = await renderDocument(doc.markdown, mode, undefined, {
    priority: 'export',
    retainMathML: true,
  });
  assertArtifact(rendered);
  const collected = await collectAssets(rendered.html, doc.assets, remote);
  const encode = (text: string) => new TextEncoder().encode(text);
  if (encode(collected.html).byteLength + encode(DOCUMENT_CSS).byteLength > 50 * 1024 * 1024)
    throw new Error('HTML导出内容超过50MB限制');
  const mdHash = await sha256Hex(encode(doc.markdown));
  // Advance this renderer contract when engine/policy behavior changes; never hash transient SVG IDs.
  const renderConfigVersion = await sha256Hex(
    encode(
      JSON.stringify({
        contract: 'export-html-v3',
        theme: doc.theme,
        options: {...doc.options, mathMode: mode},
        css: DOCUMENT_CSS,
        assets: collected.assets.map((asset) => [asset.source, asset.sha256]),
      }),
    ),
  );
  const artifact = exportHtmlSchema.parse({
    schemaVersion: 1,
    source: {documentId: doc.id, revision: doc.revision, mdHash, renderConfigVersion},
    meta: exportMeta(doc),
    html: collected.html,
    presentation: {
      css: DOCUMENT_CSS,
      variables: documentStyle(doc.theme),
      page: {size: doc.theme.paperSize, margins: doc.theme.margins},
    },
    mathMode: mode,
    assets: collected.assets,
    diagnostics: rendered.diagnostics,
  });
  return artifact;
}
/**
 * **产物带的文档资料** ⇒⇒ 标题的先后由 `documentTitle` 一处定 ⇒⇒ 导出对话框的预设名用的是同一处 ⇒④
 * ⇒⇒ 作者、日期、语言**只取 YAML 头** ⇒⇒ 文档容器里的作者是占位字（如「Imported」）⇒⇒ 不写进产物 ⇒④
 */
function exportMeta(doc: DocumentRecord): ExportHtmlArtifact['meta'] {
  const {fields} = readFrontMatter(doc.markdown);
  return {
    title: documentTitle(doc.markdown, doc.meta.title),
    createdAt: doc.meta.createdAt,
    updatedAt: doc.meta.updatedAt,
    ...(doc.meta.tags ? {tags: doc.meta.tags} : {}),
    ...(fields.author ? {author: fields.author} : {}),
    ...(fields.date ? {date: fields.date} : {}),
    ...(fields.lang ? {lang: fields.lang} : {}),
  };
}

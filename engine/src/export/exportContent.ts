import type {DocumentRecord} from '../model/document';
import {documentSchema} from '../model/documentSchema';
import {ENGINE_VERSION} from '../model/engineVersion';
import {
  exportHtmlSchema,
  type DocumentFontOverrides,
  type ExportHtmlArtifact,
} from '../model/exportHtml';
import {renderDocument} from '../render/documentRenderer';
import {
  DOCUMENT_CSS,
  documentStyle,
  resolveDocumentExportFonts,
} from '../render/documentPresentation';
import {enginePorts} from './enginePorts';
import {assertSelfContainedCss, assertNoUnresolvedResources} from './documentAssets';
import {ResourceSet, type AssetOrganizer} from './resourceSet';
import {documentTitle, readFrontMatter} from '../parse/frontMatter';
/** One accepted source snapshot becomes one owned HTML artifact; no source attachments leak out. */
export async function prepareExportContent(
  input: DocumentRecord,
  options: {
    mathMode?: 'mathml' | 'svg';
    allowRemoteAssets?: boolean;
    /** **组织上下文** ✓（M6c ✓）：接受操作传 `freeze()` 的冻结形态 ✓；缺省用无状态组织（无本地、不落缓存 ✓）。 */
    assets?: AssetOrganizer;
    /** 可选文档三域字体覆写（使 HTML / PDF / DOCX 导出对齐应用级文档字体配置）。 */
    fonts?: DocumentFontOverrides | undefined;
  } = {},
): Promise<ExportHtmlArtifact> {
  const doc = documentSchema.parse(input),
    mode = options.mathMode ?? doc.options.mathMode,
    remote = options.allowRemoteAssets ?? false;
  assertSelfContainedCss(DOCUMENT_CSS);
  const rendered = await renderDocument(doc.markdown, mode, undefined, {
    priority: 'export',
    retainMathML: true,
    diagramTheme: doc.theme.diagramTheme,
  });
  // **导出所见即预览所见** ✓：渲染层已把资源缺失变成原位占位与诊断横幅 ✓
  // ⇒⇒ 冻结那份 html 就是交付那份事实 ✓（§2.1 导出与预览一致 ✓）；
  // **伪资产仍在组织层拒绝** ✓（`assertNoUnresolvedResources` 与解码校验 ✓）⇒⇒④。
  // **导出只消费已组织的资源** ✓（§2 组织修订 ✓）：不自持读取 ✓ ⇒⇒ 不存在第二条导出路径 ✓。
  const collected = await (options.assets ?? new ResourceSet(undefined)).organize(rendered.html, {
    remote,
    docAssets: doc.assets ?? [],
  });
  // **导出对未解析的资源明确失败** ✓ ⇒⇒ 不产出缺图文件 ✓（§6 ✓、§2 组织修订 ✓）。
  assertNoUnresolvedResources(collected, 'HTML导出');
  const encode = (text: string) => new TextEncoder().encode(text);
  if (encode(collected.html).byteLength + encode(DOCUMENT_CSS).byteLength > 50 * 1024 * 1024)
    throw new Error('HTML导出内容超过50MB限制');
  const sha256Hex = enginePorts().sha256Hex;
  const mdHash = await sha256Hex(encode(doc.markdown));
  // Advance this renderer contract when engine/policy behavior changes; never hash transient SVG IDs.
  const exportFonts = resolveDocumentExportFonts(doc.theme, options.fonts);
  const renderConfigVersion = await sha256Hex(
    encode(
      JSON.stringify({
        contract: 'export-html-v3',
        theme: doc.theme,
        options: {...doc.options, mathMode: mode},
        ...(options.fonts ? {fonts: options.fonts} : {}),
        css: DOCUMENT_CSS,
        assets: collected.assets.map((asset) => [asset.source, asset.sha256]),
      }),
    ),
  );
  const artifact = exportHtmlSchema.parse({
    schemaVersion: 1,
    source: {
      documentId: doc.id,
      revision: doc.revision,
      mdHash,
      renderConfigVersion,
      engineVersion: ENGINE_VERSION,
    },
    meta: exportMeta(doc),
    html: collected.html,
    presentation: {
      css: DOCUMENT_CSS,
      variables: documentStyle(doc.theme, options.fonts),
      fonts: exportFonts,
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

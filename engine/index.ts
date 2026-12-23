/**
 * **引擎门面** ✓（[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) §3.1 ✓）。
 *
 * **模型**：引擎是**文档编译器** ✓ ⇒⇒ `parse → resolve（资产组织）→ render → paginate → emit（产物）` ✓ ⇒⇒
 * 门面 = **契约的物化**：一个入口 = API + 类型 + 诊断码表 + 版本 ✓ ⇒⇒ 宿主只见门面 ✓，
 * 不见引擎内部模块 ✓（`check-module-boundaries` 静态断言 ✓）。
 * **装配**：宿主启动时 `installEnginePorts` 一次 ✓（未安装明确报错 ✓）；**事务**：`ResourceSet.freeze()`
 * 即导出事务开始 ✓（M6c ✓）——产物从冻结输入确定性产出 ✓。
 * **不归它管** ✓：交付（保存/打印/下载 ✓）、捕获的宿主接线 ✓、UI 与用户时机 ✓（§3.1 负边界 ✓）；
 * `model / parse / policy` 纯层不在此列 ✓（它们同时是应用的领域模型 ✓，分层另有门禁 ✓）。
 */

/** **引擎行为契约版本** ✓：行为变更即升版（§3.1 产物契约 ✓）；已并入产物指纹（artifact.source 与 bundle manifest ✓）。 */
export {ENGINE_VERSION} from './src/model/engineVersion';

// ---- 端口装配（宿主启动 / 测试 setup 各一次） ----
// **只导 install** ✓（④ 清单审查 ✓）：取端口（`enginePorts()`）是引擎内部动作 ✓——宿主是装配方，不取回 ✓。
export {
  installEnginePorts,
  type EnginePorts,
  type DomHost,
  type DomElement,
  type DomElementList,
  type DomContainer,
  type XmlDocument,
} from './src/export/enginePorts';

// ---- 渲染与分页 ----
export {renderDocument, assertArtifact, uniqueSvgIds} from './src/render/documentRenderer';
export {paginateDocument, type PaginatedDocument} from './src/render/documentPaginator';
export {documentStyle, DOCUMENT_CSS} from './src/render/documentPresentation';
export {
  DOCUMENT_PAPER_CSS_VARS,
  DOCUMENT_PAPER_LIST,
  DOCUMENT_PAPER_PALETTES,
  paperPaletteToCssVars,
  resolveDocumentPaperPalette,
  type DocumentPaperPalette,
  type DocumentPaperTokens,
} from './src/render/documentPalettes';
export {
  CODE_PALETTE_CSS_VARS,
  CODE_PALETTE_LIST,
  CODE_PALETTES,
  codePaletteToCssVars,
  resolveCodePalette,
  type CodeBlockPalette,
  type CodePaletteTokens,
} from './src/render/codePalettes';
export {
  FORMULA_PALETTE_CSS_VARS,
  FORMULA_PALETTE_LIST,
  FORMULA_PALETTES,
  formulaPaletteToCssVars,
  resolveFormulaPalette,
  type FormulaPalette,
  type FormulaPaletteTokens,
} from './src/render/formulaPalettes';
export {
  highlightCode,
  normalizeCodeLanguage,
  type CodeTokenKind,
  type SupportedCodeLanguage,
} from './src/render/codeHighlight';
export {pageCss} from './src/render/pagePresentation';
export {escapeHtml, sanitizeDocumentHtml, documentColor} from './src/render/htmlPolicy';
export {parseMarkdownDocument, parseMarkdownToHtml} from './src/render/markdownHtml';
export {prepareMath} from './src/render/mathRender';
export {loadMathJaxAdapter} from './src/render/mathJaxAdapter';
export {parseDotToGraph, renderDotToSVG} from './src/render/graphvizRender';
export {
  renderDotDiagram,
  createBuiltInDiagramAdapters,
  createDiagramRenderContext,
  createDiagramRegistry,
  type DiagramEngineAdapter,
  type DiagramRenderContext,
  type DiagramRendererRegistry,
} from './src/render/diagramRender';
export {renderMermaidDiagram} from './src/render/mermaidRender';
export {paginatePreparedContent, paginationStageStyle} from './src/render/htmlPaginator';
export {createPagedAdapter, loadPagedAdapter} from './src/render/pagedJsAdapter';
export {SharedDom, CleanupList} from './src/render/domScheduling';
export type {
  DomScheduling,
  DomPriority,
  TaskClock,
  ExecutionResources,
} from './src/render/domScheduling';

// ---- 资产组织（resources 面）与事务 ----
export {
  ResourceSet,
  type AssetOrganizer,
  type PreparedResources,
  type LocalResourceReader,
  type LocalResourceProduct,
} from './src/export/resourceSet';
export {
  verifyAssets,
  collectAssets,
  inlineSvgDataUri,
  decodeImage,
  assertSelfContainedCss,
  applyDocumentAssets,
  base64Bytes,
  bytesFromBase64,
  dataUriFromBase64,
  hashBytes,
} from './src/export/documentAssets';

// ---- 产物（emit）：字节生产一族 ----
export {prepareExportContent} from './src/export/exportContent';
export {
  generateMarkdownBundle,
  bundleMarkdown,
  buildMarkdownBundle,
  prepareMarkdownBundleEntries,
  prepareMarkdownBundleManifest,
} from './src/export/markdownBundle';
export {encodeEditableSource} from './src/export/sourceAttachment';
export {editableHtmlSource} from './src/export/editableSource';
export {generatePdfHtml} from './src/export/pdfExporter';
export {generateExportHtml} from './src/export/htmlExporter';
export {exportDocumentToDocx} from './src/export/docxExporter';
export {planDocxFormula, docxFormulaSource} from './src/export/mathmlToOoml';
export {generateImages, countPages, IMAGE_WHOLE_PAGE_LIMIT} from './src/export/imageCapture';
export {
  withDeadline,
  waitForLayout,
  printCss,
  type LayoutReadiness,
} from './src/export/documentPrint';

// ---- 文档构造与恢复载荷编码（storage 的引擎纯编码半 ✓；宿主的持久化另走平台层 ✓） ----
export {
  createNewDocument,
  createInitialDocument,
  extractPayloadFromHtml,
  encodeSourcePayload,
} from './src/storage/storage';

// ---- 产物检查（诊断的引擎侧形状） ----
export {
  inspectDocx,
  groupDocxIssues,
  DOCX_FORMULA_IMAGE_MESSAGE,
  type OutputIssue,
} from './src/export/outputCapabilities';

// ---- 格式注册表（§3.1 第 6 件 ✓）：引擎声明"能产什么、各要什么"（后缀/mime/捕获/数学约束 ✓）----
export {
  EXPORT_FORMAT_SPECS,
  type ExportFormatSpec,
  type ExportFormat,
  type MathMode,
} from './src/model/exportFormats';

// ---- 诊断码表（机器码的归属与版本化 ✓，§3.1 第 3 件 ✓）----
// **宿主只译码不读引擎内部** ✓；本表增删改 = 行为变更 = `ENGINE_VERSION` 升版 ✓。
export {
  ENGINE_DIAGNOSTIC_CODES,
  RESOURCE_READ_REASONS,
  type EngineDiagnosticCode,
  type ResourceReadReason,
  type ImageCaptureCode,
  type ImageEncodeCode,
  type ImageAssemblyCode,
} from './src/model/diagnosticCodes';

// ---- 宿主 API 探测的统一包装 ----
export {apiObject, apiMethod, apiPromise} from './src/render/externalApi';

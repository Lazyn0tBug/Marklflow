import type {ExportPluginDescriptor} from '../descriptor';

/**
 * **内置五大格式族静态描述符清单（零 DOM，供弹窗与文件名解析共用）** ✓ ⇒⇒
 *
 * **顺序约定**：`BUILT_IN_EXPORT_DESCRIPTORS` 决定导出对话框横向目标轨的展示顺序
 * （HTML → PDF → Word → Markdown → 导出图）✓；各格式插件模块分别引用对应描述符作为 `meta` ✓。
 */

export const htmlExportMeta: ExportPluginDescriptor = {
  id: 'html',
  cardId: 'html',
  targets: ['html'],
  formats: ['editable-html', 'reading-html'],
  card: () => ({id: 'html', short: 'HTML 网页', full: 'HTML 网页', badge: '推荐'}),
  fullTitle: () => 'HTML 网页',
  description: () =>
    '独立自包含排版网页。带源载荷时可再编辑、可恢复原始 Markdown；不带则更轻便，适合公开发布。',
  product: () => '一个自包含的 .html 文件',
  resolveFormat: (options) => (options.includeSourcePayload ? 'editable-html' : 'reading-html'),
};

export const pdfExportMeta: ExportPluginDescriptor = {
  id: 'pdf',
  cardId: 'pdf',
  targets: ['pdf'],
  formats: ['print-pdf'],
  card: (paperSize) => ({id: 'pdf', short: 'PDF 文档', full: `PDF 文档（${paperSize}）`}),
  fullTitle: (_scope, paperSize) => `PDF 文档（${paperSize}）`,
  description: (_target, paperSize) =>
    `使用 ${paperSize} 排版，保留可选取、可检索的正文。文件名由系统保存窗口最终确定。`,
  product: (_target, paperSize) => `一个按 ${paperSize} 排版的 .pdf 文件，正文可选可检索`,
  resolveFormat: () => 'print-pdf',
  blockReason: (_format, capability) =>
    capability.root === 'native' && !capability.nativePdfAvailable
      ? (capability.blockedReason ?? '此平台不支持静默 PDF 打印')
      : undefined,
};

export const docxExportMeta: ExportPluginDescriptor = {
  id: 'docx',
  cardId: 'docx',
  targets: ['docx'],
  formats: ['docx'],
  requiresIssueConsent: true,
  card: () => ({id: 'docx', short: 'Word 文档', full: 'Word 原生文档 (.docx)'}),
  fullTitle: () => 'Word 原生文档 (.docx)',
  description: () =>
    '生成真正 OpenXML 格式，原生标题、段落、列表与表格映射为原生对象；公式在结构可表达时输出为原生公式，Word/WPS 的显示效果需另行验证。',
  product: () => '一个真正的 OpenXML .docx 文件，标题、段落、列表与表格都是原生对象',
  resolveFormat: () => 'docx',
  canSubmit: (context) => {
    if (context.docxIssues.some((issue) => issue.adaptation === 'unsupported')) return false;
    if (context.docxIssues.length > 0 && !context.allowSourceFallback) return false;
    return true;
  },
};

export const markdownExportMeta: ExportPluginDescriptor = {
  id: 'markdown',
  cardId: 'markdown',
  targets: ['markdown'],
  formats: ['markdown', 'markdown-bundle'],
  card: () => ({id: 'markdown', short: 'Markdown 源', full: 'Markdown 源'}),
  fullTitle: () => 'Markdown 源',
  description: () =>
    '导出源文。勾选后受支持的图片引用改为包内相对路径，并附资源清单；不勾选则只导出源文。',
  product: () => '一个 .md 源文（勾选打包则是含资源清单的 .zip）',
  resolveFormat: (options) => (options.includeAssets ? 'markdown-bundle' : 'markdown'),
};

export const imageExportMeta: ExportPluginDescriptor = {
  id: 'image',
  cardId: 'image',
  targets: ['image-whole', 'image-pages'],
  formats: ['image-png', 'image-avif', 'image-pages-png', 'image-pages-avif'],
  card: () => ({id: 'image', short: '导出图', full: '导出图'}),
  fullTitle: (scope) => (scope === 'whole' ? '导出图（整篇一张）' : '导出图（每页一张）'),
  description: (target) =>
    target === 'image-whole'
      ? '与打印同一份分页结果，逐页截取后合成一张。整篇限五页，超过请改用分页图。'
      : '与打印同一份分页结果，逐页截图后打包成 ZIP，内含 名称_页号.扩展名。',
  product: (target) =>
    target === 'image-whole'
      ? '一张把整篇合成的图，格式由下面的选择定'
      : '一个 .zip 包，内含每页一张图，格式由下面的选择定',
  resolveFormat: (options) => {
    if (options.target === 'image-whole') {
      return options.imageCodec === 'avif' ? 'image-avif' : 'image-png';
    }
    return options.imageCodec === 'avif' ? 'image-pages-avif' : 'image-pages-png';
  },
  selectTarget: (selection, pageCount, limit) => {
    const tooLong = pageCount !== undefined && pageCount > limit;
    const scope = selection.imageScope === 'whole' && tooLong ? 'pages' : selection.imageScope;
    return scope === 'whole' ? 'image-whole' : 'image-pages';
  },
};

export const BUILT_IN_EXPORT_DESCRIPTORS: readonly ExportPluginDescriptor[] = [
  htmlExportMeta,
  pdfExportMeta,
  docxExportMeta,
  markdownExportMeta,
  imageExportMeta,
];

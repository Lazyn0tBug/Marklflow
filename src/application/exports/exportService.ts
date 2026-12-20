import type {
  DocumentRecord,
  ExportHtmlArtifact,
  OutputIssue,
  ImageAssemblyFailure,
  ImageCaptureFailure,
  ImageEncodeFailure,
  PaperSize,
} from '@marklflow/engine/model';
import {
  AvifUnsupportedError,
  ImageAssemblyError,
  ImageCaptureError,
  ImageEncodeError,
  ImagePageLimitError,
  documentSchema,
} from '@marklflow/engine/model';

import type {AssetOrganizer, ResourceSet} from '@marklflow/engine';
import {
  exportFile,
  type ExportFile,
  type ExportFormat,
  type ImageCodec,
  type ImageScope,
} from './exportFile';
import {
  createExportRegistry,
  type ExportFormatPlugin,
  type ExportKernelHost,
  type ExportOutcomeStatus,
  type ExportPluginContext,
  type ExportRegistry,
  type ExportResult,
  type ExportReview,
  type PdfDeliveryReceipt,
} from './plugin';

import type {MessageCategory} from '../messageCategories';
/**
 * **模型：导出服务（插件化导出内核）** ✓ ⇒⇒
 *
 * **实体**：输入（文档 + 产物 + 文件名 ✓）⇒⇒ 冻结快照 ⇒⇒ 注册表插件执行 ⇒⇒ 回执（这次交付成没成 ✓）⇒⇒
 * **关系**：内核守通用不变量（`busy` 锁、冻结、按需规范 HTML 制备、统一保存路 ✓）⇒⇒ 具体格式生成与错误归类由 `ExportFormatPlugin` 承担 ✓ ⇒⇒
 * **不变量**：图片类走 `deliver(blob)` ⇒⇒ **不共用打印对话框** ✓（`INV-IMG-7` ✓）⇒⇒
 * **边界**：不判页数 ✓ ⇒⇒ 那在捕获层 ✓（`INV-IMG-2` ✓）⇒⇒
 * **出处**：设计 §8.6、§8F ✓ ⇒⇒
 */
export type {ExportFormat} from './exportFile';
export {
  createExportRegistry,
  type ByteSaveTarget,
  type ExportFormatPlugin,
  type ExportKernelHost,
  type ExportOutcomeStatus,
  type ExportPluginContext,
  type ExportPluginInputMode,
  type ExportRegistry,
  type ExportResult,
  type ExportReview,
  type PdfDeliveryReceipt,
  type SaveReceipt,
} from './plugin';

export interface ExportInput {
  document: DocumentRecord;
  format: ExportFormat;
  fileName: string;
  mathMode: 'mathml' | 'svg';
  allowRemoteAssets: boolean;
  /** **当前文档的会话资产集** ✓（M6c ✓）：`run` 在**接受操作那一刻**冻结它 ✓（§2 ✓）。 */
  resources: ResourceSet;
}

export interface ExportPorts extends ExportKernelHost {
  inspectDocx(artifact: ExportHtmlArtifact): readonly OutputIssue[];
  encodeEditableSource(doc: DocumentRecord, artifact: ExportHtmlArtifact): Promise<string>;
  generatePdfHtml(artifact: ExportHtmlArtifact, options: {title: string}): Promise<string>;
  generateMarkdownBundle(
    doc: DocumentRecord,
    options: {allowRemoteAssets: boolean; assets: AssetOrganizer},
  ): Promise<Blob>;
  /**
   * **图片导出** ✓ ⇒⇒ 与 PDF 同源 ⇒⇒ “打印哪些，就截哪些” ✓ ⇒⇒
   *
   * **整篇一张** ⇒⇒ 上限五页 ⇒⇒ 超过即拒（不静默截断 ✓）⇒⇒
   * **每页一张** ⇒⇒ 打包成 ZIP ⇒⇒ ZIP 内命名 `<基名>_<三位页号>.<扩展名>` ✓ ⇒⇒
   */
  generateImage(
    artifact: ExportHtmlArtifact,
    options: {
      title: string;
      codec: ImageCodec;
      scope: ImageScope;
      quality: number;
    },
  ): Promise<Blob>;
  /** **这份文档有几页** ✓ ⇒⇒ 分页是**平台能力**（要 DOM ✓）⇒⇒ 走端口 ✓ ⇒⇒ */
  countPages(artifact: ExportHtmlArtifact): Promise<number>;
  generateHtml(artifact: ExportHtmlArtifact, options: {editablePayload?: string}): Promise<string>;
  generateDocx(
    artifact: ExportHtmlArtifact,
    options: {allowSourceFallback: boolean},
  ): Promise<Blob>;
  /**
   * 打印交付 ✓：**纸张尺寸随去** ✓ ⇒⇒ 宿主窗口与文档同一张纸 ✓（设计 §7 ✓）。
   */
  deliverPdf(html: string, file: ExportFile, paperSize?: PaperSize): Promise<PdfDeliveryReceipt>;
}

/**
 * **捕获没成的四种** ⇒⇒ 各给各的机器码 ⇒⇒ 日志里分得开 ⇒⇒⇒④
 *
 * **分"能不能改条件"** ⇒⇒ 能 ⇒⇒ 那是**被挡住**（换个条件能成 ✓）⇒⇒⇒④
 * ⇒⇒ 不能 ⇒⇒ 那是**这次没成** ⇒⇒⇒④
 *
 * **出处**：`docs/reviews/image-export-capture-xml-2026-12-13.md` ⇒⇒⇒④
 */
const IMAGE_CAPTURE_FAILURES: Record<
  ImageCaptureFailure,
  {category: MessageCategory; message: string; blocked: boolean}
> = {
  rejected: {
    category: 'export-image-rejected',
    message: '导出图失败：这份内容无法转成图片',
    blocked: false,
  },
  blank: {
    category: 'export-image-blank',
    message: '导出图失败：这一页在图里是空的，请改用 PDF 导出',
    blocked: true,
  },
  'pagination-timeout': {
    category: 'export-image-pagination-timeout',
    message: '导出图失败：页面分页未完成，请稍后再试或改用 PDF 导出',
    blocked: true,
  },
  'canvas-unavailable': {
    category: 'export-image-canvas-unavailable',
    message: '导出图失败：浏览器没有可用的画布',
    blocked: false,
  },
};
/**
 * **编码层与组装层各有各的机器码** ⇒⇒ 定位指得到层 ⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §8（U5 ✓）⇒⇒⇒④
 */
const IMAGE_ENCODE_FAILURES: Record<
  ImageEncodeFailure,
  {category: MessageCategory; message: string}
> = {
  'invalid-bytes': {
    category: 'export-image-encode-failed',
    message: '导出图失败：编码出来的字节不是目标格式',
  },
  'encoder-unavailable': {
    category: 'export-image-encode-failed',
    message: '导出图失败：没有可用的编码器',
  },
};

const IMAGE_ASSEMBLY_FAILURES: Record<
  ImageAssemblyFailure,
  {category: MessageCategory; message: string}
> = {
  'no-pages': {
    category: 'export-image-assemble-failed',
    message: '导出图失败：没有可导出的页面',
  },
  'pack-failed': {
    category: 'export-image-assemble-failed',
    message: '导出图失败：产物组装失败',
  },
};

function requirePreparedArtifact(context: ExportPluginContext): ExportHtmlArtifact {
  if (!context.artifact) {
    throw new Error(`导出插件缺少已制备的 HTML 产物：${context.format}`);
  }
  return context.artifact;
}

/**
 * **E1 过渡兼容适配器**：把既有 `ExportPorts` 包装为 5 个内建格式插件，
 * 使 `ExportService` 立即统一走注册表内核（E2 将 5 个插件拆至独立模块并移除此处适配）✓。
 */
function createLegacyBuiltInRegistry(ports: ExportPorts): ExportRegistry {
  const markdownPlugin: ExportFormatPlugin = {
    id: 'markdown',
    formats: ['markdown', 'markdown-bundle'],
    // Source saving is deliberately separate and never renders formulas or diagrams.
    inputMode: 'source',
    async execute(context) {
      if (context.format === 'markdown') {
        return await context.deliverBytes(
          new Blob([context.document.markdown], {type: 'text/markdown;charset=utf-8'}),
        );
      }
      return await context.deliverBytes(
        await ports.generateMarkdownBundle(context.document, {
          allowRemoteAssets: context.allowRemoteAssets,
          assets: context.frozenAssets,
        }),
      );
    },
  };

  const htmlPlugin: ExportFormatPlugin = {
    id: 'html',
    formats: ['editable-html', 'reading-html'],
    inputMode: 'prepared-html',
    async execute(context) {
      const artifact = requirePreparedArtifact(context);
      const options =
        context.format === 'editable-html'
          ? {editablePayload: await ports.encodeEditableSource(context.document, artifact)}
          : {};
      return await context.deliverBytes(
        new Blob([await ports.generateHtml(artifact, options)], {
          type: 'text/html;charset=utf-8',
        }),
      );
    },
  };

  const docxPlugin: ExportFormatPlugin = {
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

  const pdfPlugin: ExportFormatPlugin = {
    id: 'pdf',
    formats: ['print-pdf'],
    inputMode: 'prepared-html',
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

  const imagePlugin: ExportFormatPlugin = {
    id: 'image',
    formats: ['image-png', 'image-avif', 'image-pages-png', 'image-pages-avif'],
    inputMode: 'prepared-html',
    async execute(context) {
      const artifact = requirePreparedArtifact(context);
      // **两类"没成"不是崩溃** ⇒⇒ 各自给一句**可行动**的话 ⇒⇒
      // ⇒⇒ 页数超限 ⇒⇒ 告诉用户改用分页图 ✓ ⇒⇒ AVIF 编不出来 ⇒⇒
      // ⇒⇒ 告诉用户改选 PNG ✓ ⇒⇒ **都不自动退回** ✓ ⇒⇒
      try {
        return await context.deliverBytes(
          await ports.generateImage(artifact, {
            title: context.file.baseName,
            // **编码与范围由产物自己说** ✓ ⇒⇒ 那张卡上的单选才不会被丢掉 ✓ ⇒⇒
            codec:
              context.format === 'image-avif' || context.format === 'image-pages-avif'
                ? 'avif'
                : 'png',
            scope:
              context.format === 'image-pages-png' || context.format === 'image-pages-avif'
                ? 'pages'
                : 'whole',
            quality: context.document.options.imageQuality,
          }),
        );
      } catch (error) {
        // **两种"被挡住"各给各的机器码** ✓ ⇒⇒ 日志里分得开 ✓ ⇒⇒
        if (error instanceof ImagePageLimitError)
          return context.result(
            'blocked',
            `整篇一张限 ${error.limit} 页（本文 ${error.pages} 页），请改用分页图`,
            undefined,
            'export-page-limit',
          );
        if (error instanceof AvifUnsupportedError)
          return context.result(
            'blocked',
            '此浏览器不支持 AVIF 编码，请改选 PNG 后再导出',
            undefined,
            'export-avif-unsupported',
          );
        if (error instanceof ImageEncodeError) {
          const failure = IMAGE_ENCODE_FAILURES[error.reason];
          return context.result('failed', failure.message, undefined, failure.category);
        }
        if (error instanceof ImageAssemblyError) {
          const failure = IMAGE_ASSEMBLY_FAILURES[error.reason];
          return context.result('failed', failure.message, undefined, failure.category);
        }
        if (error instanceof ImageCaptureError) {
          // **捕获没成** ⇒⇒ 四种各给各的机器码 ⇒⇒ 日志里分得开 ⇒⇒⇒④
          const failure = IMAGE_CAPTURE_FAILURES[error.reason];
          return context.result(
            failure.blocked ? 'blocked' : 'failed',
            failure.message,
            undefined,
            failure.category,
          );
        }
        throw error;
      }
    },
  };

  return createExportRegistry([markdownPlugin, htmlPlugin, docxPlugin, pdfPlugin, imagePlugin]);
}

function isExportRegistry(
  value: ExportRegistry | readonly ExportFormatPlugin[],
): value is ExportRegistry {
  return !Array.isArray(value);
}

/** One accepted export, one canonical HTML preparation, no preview/cache dependency or retry queue. */
export class ExportService {
  private active = false;
  private label: string | undefined;
  private readonly host: ExportKernelHost;
  private readonly registry: ExportRegistry;

  constructor(ports: ExportPorts);
  constructor(host: ExportKernelHost, plugins: ExportRegistry | readonly ExportFormatPlugin[]);
  constructor(
    portsOrHost: ExportPorts | ExportKernelHost,
    plugins?: ExportRegistry | readonly ExportFormatPlugin[],
  ) {
    this.host = portsOrHost;
    this.registry = plugins
      ? isExportRegistry(plugins)
        ? plugins
        : createExportRegistry(plugins)
      : createLegacyBuiltInRegistry(portsOrHost as ExportPorts);
  }

  get busy(): boolean {
    return this.active;
  }
  get sourceLabel(): string | undefined {
    return this.label;
  }
  get plugins(): readonly ExportFormatPlugin[] {
    return this.registry.list();
  }
  supportsFormat(format: ExportFormat): boolean {
    return this.registry.has(format);
  }

  /**
   * **这份文档有几页** ✓ ⇒⇒ 界面据此**提前禁用**超限的那张图卡 ✓ ⇒⇒
   *
   * **为什么要问服务而不问界面** ✓ ⇒⇒ 冻结产物只有服务这边有 ✓ ⇒⇒
   *
   * **冻结条件必须与导出那一次一样** ✓ ⇒⇒ 否则**页数会不一样** ✓ ⇒⇒
   * ⇒⇒ （公式走 MathML 还是 SVG ✓、远端图片收不收 ✓ ⇒⇒ 都影响分页 ✓）⇒⇒
   * ⇒⇒ 提前禁用**按另一份条件算** ⇒⇒ 那张卡可能该禁没禁 ⇒⇒
   */
  async countPages(
    doc: DocumentRecord,
    options: {mathMode: 'mathml' | 'svg'; allowRemoteAssets: boolean; resources: ResourceSet},
  ): Promise<number> {
    if (!this.host.countPages) {
      throw new Error('当前导出宿主未提供分页计数能力');
    }
    // **预告用会话语义的组织** ✓：与预览共享缓存和刷新 ✓，不是接受操作的冻结 ✓（M6c ✓）。
    const artifact = await this.host.prepare(doc, {...options, assets: options.resources});
    return this.host.countPages(artifact);
  }

  /**
   * **选中 Word 那一刻就知道的降级项** ✓ ⇒⇒ 界面据此在**选格式时**摆出提示与同意 ⇒⇒⇒④
   *
   * **为什么不等点导出再算** ⇒⇒ 设计 §4.5.4：「Word 公式不可原生编辑等差异**在选择格式时出现**」⇒⇒⇒④
   * ⇒⇒ 等点了再算 ⇒⇒ 提示要第一次点击才长出来 ⇒⇒ 于是要点两次 ⇒⇒⇒④
   * ⇒⇒ 出处：`docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` §2 ⇒⇒⇒④
   *
   * **冻结条件与 DOCX 导出那一次一样** ✓ ⇒⇒ 公式一律走 SVG（与 `run` 的 docx 分支同一条）⇒⇒⇒④
   * ⇒⇒ 这里**只是预告** ⇒⇒ 真正导出时 `run` 仍会再查一遍 ⇒⇒ 降级项变了就照旧问 ⇒⇒⇒④
   */
  async previewDocxIssues(
    doc: DocumentRecord,
    options: {allowRemoteAssets: boolean; resources: ResourceSet},
  ): Promise<readonly OutputIssue[]> {
    if (!this.host.inspectDocx) {
      throw new Error('当前导出宿主未提供 DOCX 兼容性检查能力');
    }
    const artifact = await this.host.prepare(doc, {
      mathMode: 'svg',
      allowRemoteAssets: options.allowRemoteAssets,
      // **预告用会话语义的组织** ✓：与 `countPages` 同一道理 ✓，不是接受操作的冻结 ✓。
      assets: options.resources,
    });
    return this.host.inspectDocx(artifact);
  }

  async run(input: ExportInput, review?: ExportReview): Promise<ExportResult> {
    if (this.active) return {status: 'busy'};
    this.active = true;
    try {
      const {format, mathMode, allowRemoteAssets} = input;
      /**
       * **接受操作那一刻冻结** ✓（§2 ✓、M6-10 ✓、M6-13 ✓）：同步段固定资产输入 ⇒⇒ 之后的编辑、
       * 刷新与换绑不再改变本次导出 ⇒⇒ 也不为导出另行重读磁盘 ✓。
       */
      const frozen = input.resources.freeze();
      const doc = documentSchema.parse(input.document);
      const plugin = this.registry.resolveOrThrow(format);
      const file = exportFile(input.fileName, format);
      const label = (doc.meta.title || doc.id) + '，Rev ' + doc.revision;
      this.label = label;
      const result = (
        status: ExportOutcomeStatus,
        message: string,
        issues?: readonly OutputIssue[],
        category?: MessageCategory,
      ): ExportResult => ({
        status,
        documentId: doc.id,
        revision: doc.revision,
        message: message + '（来源：' + label + '）',
        ...(issues ? {issues} : {}),
        ...(category ? {category} : {}),
      });
      /**
       * The bytes are produced before a destination is chosen, so the picker and the write happen in one
       * gesture, and a refused or unsupported output never asks the user for a location.
       */
      const deliverBytes = async (blob: Blob): Promise<ExportResult> => {
        const target = await this.host.selectSave(file);
        if (!target) return result('cancelled', '已取消保存');
        const receipt = await target.save(blob);
        // The receipt states where the bytes are, never that a call merely resolved.
        return result(
          'completed',
          receipt === 'saved'
            ? '已保存文件'
            : receipt === 'recovered-download'
              ? '所选位置未生成文件，已改为浏览器下载'
              : receipt === 'activation-expired'
                ? '未能唤起保存位置选择框，已改为浏览器下载'
                : '已生成并发起下载',
        );
      };

      const resolvedMathMode = plugin.resolveMathMode?.(mathMode, format) ?? mathMode;
      const artifact =
        plugin.inputMode === 'prepared-html'
          ? await this.host.prepare(doc, {
              mathMode: resolvedMathMode,
              allowRemoteAssets,
              assets: frozen,
            })
          : undefined;

      const context: ExportPluginContext = {
        document: doc,
        format,
        file,
        mathMode: resolvedMathMode,
        allowRemoteAssets,
        frozenAssets: frozen,
        label,
        ...(artifact ? {artifact} : {}),
        ...(review ? {review} : {}),
        deliverBytes,
        result,
      };
      return await plugin.execute(context);
    } finally {
      this.active = false;
      this.label = undefined;
    }
  }
}

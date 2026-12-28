import type {
  ArchiveManifestEntry,
  DocumentFontOverrides,
  DocumentRecord,
  ExportHtmlArtifact,
  OutputIssue,
} from '@marklflow/engine/model';
import {documentSchema} from '@marklflow/engine/model';
import type {ResourceSet} from '@marklflow/engine';

import type {MessageCategory} from '../messageCategories';
import {exportFile, type ExportFormat} from './exportFile';
import {
  createExportRegistry,
  type ExportFormatPlugin,
  type ExportKernelHost,
  type ExportOutcomeStatus,
  type ExportPluginContext,
  type ExportPreflightCapability,
  type ExportPreflightOptions,
  type ExportPreflightResult,
  type ExportRegistry,
  type ExportResult,
  type ExportReview,
  type SaveReceipt,
} from './plugin';
import {createBuiltInExportRegistry, type BuiltInExportPluginPorts} from './plugins/builtInPlugins';

/**
 * **模型：导出服务（格式无关的插件化导出内核）** ✓ ⇒⇒
 *
 * **实体**：输入（文档 + 产物 + 文件名 ✓）⇒⇒ 冻结快照 ⇒⇒ 注册表插件预检/执行 ⇒⇒ 回执（这次交付成没成 ✓）⇒⇒
 * **关系**：内核只守通用不变量（单一 `busy` 锁、同步冻结、按需规范 HTML 制备、统一预检分派与保存路 ✓）；
 * 具体格式生成、专有预检、审查与私有错误归类全部下沉至 `src/application/exports/plugins/*` ✓ ⇒⇒
 * **不变量**：图片类走 `deliverBytes(blob)` ⇒⇒ **不共用打印对话框** ✓（`INV-IMG-7` ✓）⇒⇒
 * **边界**：不认识任何具体格式名，不判页数（`INV-IMG-2` ✓）⇒⇒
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
  type ExportPluginDescriptor,
  type ExportPluginInputMode,
  type ExportPreflightCapability,
  type ExportPreflightContext,
  type ExportPreflightOptions,
  type ExportPreflightResult,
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
  /** 可选应用级文档字体覆写（使 HTML / PDF / DOCX 导出对齐文档字体设置）。 */
  fonts?: DocumentFontOverrides | undefined;
}

/** **兼容全量端口表**：由内核宿主原语与内置格式插件端口组合而成，供既有测试与调用方兼容使用 ✓。 */
export interface ExportPorts
  extends Omit<ExportKernelHost, 'inspectDocx' | 'countPages'>, BuiltInExportPluginPorts {
  /** **这份文档有几页** ✓ ⇒⇒ 分页是**平台能力**（要 DOM ✓）⇒⇒ 走端口 ✓ ⇒⇒ */
  countPages(artifact: ExportHtmlArtifact): Promise<number>;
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
      : createBuiltInExportRegistry(portsOrHost as ExportPorts);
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
  supportsPreflight(format: ExportFormat, capability?: ExportPreflightCapability): boolean {
    const plugin = this.registry.resolve(format);
    if (!plugin?.preflight) return false;
    if (!capability) return true;
    return plugin.preflightCapabilities?.includes(capability) ?? false;
  }

  /**
   * **统一格式预检入口** ✓ ⇒⇒ 委托对应格式插件的 `preflight` 钩子，
   * 制备参数与正式导出保持一致（会话语义，不冻结会话 ✓）；无预检钩子的格式直接返回空对象 ✓。
   */
  async preflight(
    format: ExportFormat,
    doc: DocumentRecord,
    options: ExportPreflightOptions,
  ): Promise<ExportPreflightResult> {
    const plugin = this.registry.resolveOrThrow(format);
    if (!plugin.preflight) return {};
    const requestedMathMode = options.mathMode ?? 'svg';
    const resolvedMathMode =
      plugin.resolveMathMode?.(requestedMathMode, format) ?? requestedMathMode;
    return await plugin.preflight({
      document: doc,
      format,
      mathMode: resolvedMathMode,
      allowRemoteAssets: options.allowRemoteAssets,
      resources: options.resources,
      prepare: (mathModeOverride) =>
        this.host.prepare(doc, {
          mathMode: mathModeOverride ?? resolvedMathMode,
          allowRemoteAssets: options.allowRemoteAssets,
          // **预告用会话语义的组织** ✓：与预览共享缓存和刷新 ✓，不是接受操作的冻结 ✓（M6c ✓）。
          assets: options.resources,
          ...(options.fonts ? {fonts: options.fonts} : {}),
        }),
    });
  }

  /**
   * **这份文档有几页** ✓ ⇒⇒ 优先委托注册表中声明 `'page-count'` 能力的插件预检钩子 ✓；
   * 仅当最小自定义注册表未注册分页插件时回落宿主端口 ✓。
   */
  async countPages(
    doc: DocumentRecord,
    options: {
      mathMode: 'mathml' | 'svg';
      allowRemoteAssets: boolean;
      resources: ResourceSet;
      fonts?: DocumentFontOverrides | undefined;
    },
  ): Promise<number> {
    const provider = this.registry
      .list()
      .find((plugin) => plugin.preflight && plugin.preflightCapabilities?.includes('page-count'));
    if (provider) {
      const result = await this.preflight(provider.formats[0]!, doc, options);
      if (result.pageCount !== undefined) return result.pageCount;
    }
    if (!this.host.countPages) {
      throw new Error('当前导出宿主未提供分页计数能力');
    }
    // **预告用会话语义的组织** ✓：与预览共享缓存和刷新 ✓，不是接受操作的冻结 ✓（M6c ✓）。
    const artifact = await this.host.prepare(doc, {
      ...options,
      assets: options.resources,
      ...(options.fonts ? {fonts: options.fonts} : {}),
    });
    return this.host.countPages(artifact);
  }

  /**
   * **选中 Word 那一刻就知道的降级项** ✓ ⇒⇒ 优先委托注册表中声明 `'issues'` 能力的插件预检钩子 ✓；
   * 真正导出时 `run` 仍会再查一遍 ⇒⇒ 降级项变了就照旧问 ✓。
   */
  async previewDocxIssues(
    doc: DocumentRecord,
    options: {allowRemoteAssets: boolean; resources: ResourceSet},
  ): Promise<readonly OutputIssue[]> {
    const provider = this.registry
      .list()
      .find((plugin) => plugin.preflight && plugin.preflightCapabilities?.includes('issues'));
    if (provider) {
      const result = await this.preflight(provider.formats[0]!, doc, {
        mathMode: 'svg',
        ...options,
      });
      if (result.issues !== undefined) return result.issues;
    }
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
      const receiptToResult = (receipt: SaveReceipt): ExportResult =>
        result(
          'completed',
          receipt === 'saved'
            ? '已保存文件'
            : receipt === 'recovered-download'
              ? '所选位置未生成文件，已改为浏览器下载'
              : receipt === 'activation-expired'
                ? '未能唤起保存位置选择框，已改为浏览器下载'
                : '已生成并发起下载',
        );
      /**
       * The bytes are produced before a destination is chosen, so the picker and the write happen in one
       * gesture, and a refused or unsupported output never asks the user for a location.
       */
      const deliverBytes = async (blob: Blob): Promise<ExportResult> => {
        const target = await this.host.selectSave(file);
        if (!target) return result('cancelled', '已取消保存');
        const receipt = await target.save(blob);
        // The receipt states where the bytes are, never that a call merely resolved.
        return receiptToResult(receipt);
      };
      const hostDeliverArchive = this.host.deliverArchive;
      const deliverArchive = hostDeliverArchive
        ? async (entries: readonly ArchiveManifestEntry[]): Promise<ExportResult> => {
            const receipt = await hostDeliverArchive(entries, file, format);
            if (receipt === 'cancelled') return result('cancelled', '已取消保存');
            return receiptToResult(receipt);
          }
        : undefined;

      const resolvedMathMode = plugin.resolveMathMode?.(mathMode, format) ?? mathMode;
      const artifact =
        plugin.inputMode === 'prepared-html'
          ? await this.host.prepare(doc, {
              mathMode: resolvedMathMode,
              allowRemoteAssets,
              assets: frozen,
              ...(input.fonts ? {fonts: input.fonts} : {}),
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
        ...(deliverArchive ? {deliverArchive} : {}),
        result,
      };
      return await plugin.execute(context);
    } finally {
      this.active = false;
      this.label = undefined;
    }
  }
}

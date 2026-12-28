import type {
  ArchiveManifestEntry,
  DocumentFontOverrides,
  DocumentRecord,
  ExportHtmlArtifact,
  OutputIssue,
} from '@marklflow/engine/model';
import type {AssetOrganizer, ResourceSet} from '@marklflow/engine';

import type {MessageCategory} from '../messageCategories';
import type {ExportPluginDescriptor} from './descriptor';
import type {ExportFile, ExportFormat} from './exportFile';

export {
  findDescriptorByCard,
  findDescriptorByFormat,
  findDescriptorByTarget,
  type ExportDialogSelection,
  type ExportPluginDescriptor,
  type ExportRootCapability,
  type ExportSubmitGateContext,
  type ExportTargetDescriptor,
  type TargetCardId,
} from './descriptor';

/**
 * **模型：导出格式插件契约与注册表（模块级内建插件）** ✓ ⇒⇒
 *
 * **实体**：
 * - 导出内核（`ExportService`）：守通用不变量（单一 `busy` 锁、`resources.freeze()`、
 *   规范 HTML 按需制备、统一字节落盘、预检分派与 `ExportResult` 包装）✓
 * - 格式插件（`ExportFormatPlugin`）：按格式族封装元数据、可选预检、生成、专有审查与私有错误归类 ✓
 * - 注册表（`ExportRegistry`）：封闭产物名（`ExportFormat`）到唯一插件的确定性路由 ✓
 *
 * **不变量**：
 * - 同一 `ExportFormat` 只能由一个插件声明，重复注册立即报错、不静默覆盖 ✓
 * - 插件 `id` 唯一、且至少声明一个产物 ✓
 * - 纯应用层模块：不引 React、不碰 DOM、不引平台实现 ✓
 */

export type ExportPluginInputMode = 'source' | 'prepared-html';

export type ExportPreflightCapability = 'issues' | 'page-count';

export interface ExportPreflightOptions {
  readonly mathMode?: 'mathml' | 'svg';
  readonly allowRemoteAssets: boolean;
  /** **预告用会话语义的组织** ✓：与预览共享缓存和刷新 ✓，不是接受操作的冻结 ✓（M6c ✓）。 */
  readonly resources: ResourceSet;
  readonly fonts?: DocumentFontOverrides | undefined;
}

export interface ExportPreflightResult {
  readonly issues?: readonly OutputIssue[];
  readonly pageCount?: number;
}

export interface ExportPreflightContext {
  readonly document: DocumentRecord;
  readonly format: ExportFormat;
  readonly mathMode: 'mathml' | 'svg';
  readonly allowRemoteAssets: boolean;
  readonly resources: ResourceSet;
  /** 按需以会话语义制备规范 HTML 产物（与正式导出参数一致，但不冻结会话）✓。 */
  prepare(mathModeOverride?: 'mathml' | 'svg'): Promise<ExportHtmlArtifact>;
}

/** saved: the chosen path holds the bytes. download-started: the browser owns the delivery. recovered-download: the chosen path stayed empty, so the browser took over. activation-expired: the browser refused a destination picker outside a fresh user gesture. */
export type SaveReceipt =
  | 'saved'
  | 'download-started'
  | 'recovered-download'
  | 'activation-expired';

/**
 * PDF 交付的结果 ✓：
 * - `handed-off` ✓：交给浏览器的打印对话框了 ✓ —— 它自己说不准 ✓（取消与失败分不开 ✓）✓
 * - `saved` ✓：目标提交成功 ✓（原生路径 ✓）
 * - `cancelled` ✓：用户取消 ✓ —— **没写任何文件** ✓
 * - `failed` ✓：打印或提交失败 ✓ —— **原文件未动** ✓
 */
export type PdfDeliveryReceipt = 'handed-off' | 'saved' | 'cancelled' | 'failed';

export interface ByteSaveTarget {
  save(blob: Blob): Promise<SaveReceipt>;
}

export interface ExportReview {
  confirmDocx(issues: readonly OutputIssue[], sourceLabel: string): Promise<boolean>;
}

export type ExportOutcomeStatus = 'completed' | 'handed-off' | 'cancelled' | 'blocked' | 'failed';

export type ExportResult =
  | {status: 'busy'}
  | {
      /**
       * **'handed-off' 是"交出去了，结果未知"** ✓ ⇒⇒
       * ⇒⇒ 打印对话框是系统窗口 ⇒⇒ 浏览器**判不出**用户是打印了还是取消了 ✓ ⇒⇒⇒④
       * ⇒⇒⇒④ ⇒⇒ 于是界面**不能把它说成成功** ⇒⇒ 语气是"告知"不是"成功" ✓ ⇒⇒⇒④
       * ⇒⇒⇒④ ⇒⇒ 设计已定：`docs/design/output-delivery-observability-2026-12-20.md` §49、§51 ✓ ⇒⇒⇒④
       */
      status: ExportOutcomeStatus;
      documentId: string;
      revision: number;
      message: string;
      issues?: readonly OutputIssue[];
      /**
       * **更细的机器码** ✓ ⇒⇒ "被挡住"有好几种 ⇒⇒ 各给各的码 ⇒⇒
       * ⇒⇒ 日志里分得开 ⇒⇒ 才查得出是哪一种 ✓ ⇒⇒
       */
      category?: MessageCategory;
    };

/**
 * **导出内核最小宿主原语** ✓：内核只依赖规范 HTML 制备与统一字节保存选址，
 * 其余格式专属能力由各格式插件自行持有，不再膨胀内核端口表 ✓。
 */
export interface ExportKernelHost {
  prepare(
    doc: DocumentRecord,
    options: {
      mathMode: 'mathml' | 'svg';
      allowRemoteAssets: boolean;
      /** **组织上下文** ✓（M6c ✓）：预告传会话集合 ✓；接受操作后传**冻结形态** ✓（§11 ✓）。 */
      assets: AssetOrganizer;
      fonts?: DocumentFontOverrides | undefined;
    },
  ): Promise<ExportHtmlArtifact>;
  selectSave(file: ExportFile): Promise<ByteSaveTarget | undefined>;
  /** 可选流式归档交付通路：按中立 `ArchiveManifestEntry[]` 清单直接打包并落盘（原生端零 `jszip`）✓。 */
  deliverArchive?(
    entries: readonly ArchiveManifestEntry[],
    file: ExportFile,
    format: ExportFormat,
  ): Promise<SaveReceipt | 'cancelled'>;
  countPages?(artifact: ExportHtmlArtifact): Promise<number>;
  inspectDocx?(artifact: ExportHtmlArtifact): readonly OutputIssue[];
}

export interface ExportPluginContext {
  readonly document: DocumentRecord;
  readonly format: ExportFormat;
  readonly file: ExportFile;
  readonly mathMode: 'mathml' | 'svg';
  readonly allowRemoteAssets: boolean;
  /** **接受操作那一刻已冻结的资产组织器** ✓（M6c ✓）。 */
  readonly frozenAssets: AssetOrganizer;
  readonly label: string;
  /** 当 `plugin.inputMode === 'prepared-html'` 时由内核统一制备传入 ✓（AR02 ✓）。 */
  readonly artifact?: ExportHtmlArtifact;
  readonly review?: ExportReview;
  /** 统一字节落盘通路 ✓：先产字节再选址写盘，归类四态回执 ✓。 */
  deliverBytes(blob: Blob): Promise<ExportResult>;
  /** 统一归档清单落盘通路 ✓：按中立条目清单交付 ZIP（桌面走原生流式写入，Web 走懒加载 `jszip`）✓。 */
  deliverArchive?(entries: readonly ArchiveManifestEntry[]): Promise<ExportResult>;
  /** 按内核统一口径构造带来源标识的 `ExportResult` ✓。 */
  result(
    status: ExportOutcomeStatus,
    message: string,
    issues?: readonly OutputIssue[],
    category?: MessageCategory,
  ): ExportResult;
}

export interface ExportFormatPlugin {
  /** 格式族唯一标识（如 `'html'` / `'pdf'` / `'docx'` / `'markdown'` / `'image'`）✓。 */
  readonly id: string;
  /** 该插件承接的封闭导出产物名集合 ✓。 */
  readonly formats: readonly ExportFormat[];
  /**
   * 输入形态 ✓：
   * - `'source'`：直接消费源文与冻结资产（如 Markdown / Markdown 资源包），不触发 HTML 制备 ✓
   * - `'prepared-html'`：由内核先制备唯一规范 HTML 产物（AR02 ✓）后再执行插件 ✓
   */
  readonly inputMode: ExportPluginInputMode;
  /** 可选纯静态弹窗描述符（卡片元数据、格式解析、平台阻断与提交准入）✓。 */
  readonly meta?: ExportPluginDescriptor;
  /** 声明该插件预检钩子可提供的负载能力（如 `'issues'` / `'page-count'`）✓。 */
  readonly preflightCapabilities?: readonly ExportPreflightCapability[];
  /** 可选公式形态覆写（如 DOCX 制备阶段统一使用 `'svg'` 以便降级审查与图形保底 ✓）。 */
  resolveMathMode?(requested: 'mathml' | 'svg', format: ExportFormat): 'mathml' | 'svg';
  /** 可选预检钩子：供界面在打开弹窗或切换格式时查询兼容性降级项或分页数 ✓。 */
  preflight?(context: ExportPreflightContext): Promise<ExportPreflightResult>;
  /** 执行导出，负责格式生成、专有审查与本格式私有错误归类 ✓。 */
  execute(context: ExportPluginContext): Promise<ExportResult>;
}

export interface ExportRegistry {
  resolve(format: ExportFormat): ExportFormatPlugin | undefined;
  resolveOrThrow(format: ExportFormat): ExportFormatPlugin;
  has(format: ExportFormat): boolean;
  list(): readonly ExportFormatPlugin[];
  formats(): readonly ExportFormat[];
}

/**
 * **创建导出格式插件注册表** ✓：
 * - 校验非空、插件 ID 唯一、产物声明非空且不重复；冲突即报错，不静默覆盖 ✓。
 */
export function createExportRegistry(plugins: readonly ExportFormatPlugin[]): ExportRegistry {
  if (plugins.length === 0) {
    throw new Error('导出插件注册表不能为空');
  }
  const byId = new Set<string>();
  const byFormat = new Map<ExportFormat, ExportFormatPlugin>();
  const ordered: ExportFormatPlugin[] = [];

  for (const plugin of plugins) {
    const id = plugin.id.trim();
    if (!id) {
      throw new Error('导出插件缺少有效的 id');
    }
    if (byId.has(id)) {
      throw new Error(`导出插件 id 重复：${id}`);
    }
    if (plugin.formats.length === 0) {
      throw new Error(`导出插件「${id}」未声明任何导出产物`);
    }
    byId.add(id);
    ordered.push(plugin);
    for (const format of plugin.formats) {
      const existing = byFormat.get(format);
      if (existing) {
        throw new Error(`导出产物「${format}」被插件「${existing.id}」与「${id}」重复注册`);
      }
      byFormat.set(format, plugin);
    }
  }

  const formatList = [...byFormat.keys()];

  return {
    resolve(format) {
      return byFormat.get(format);
    },
    resolveOrThrow(format) {
      const plugin = byFormat.get(format);
      if (!plugin) {
        throw new Error('不支持的导出格式');
      }
      return plugin;
    },
    has(format) {
      return byFormat.has(format);
    },
    list() {
      return ordered;
    },
    formats() {
      return formatList;
    },
  };
}

/** **取已制备的规范 HTML 产物** ✓：声明 `inputMode: 'prepared-html'` 的格式插件统一使用此守卫 ✓。 */
export function requirePreparedArtifact(context: ExportPluginContext): ExportHtmlArtifact {
  if (!context.artifact) {
    throw new Error(`导出插件缺少已制备的 HTML 产物：${context.format}`);
  }
  return context.artifact;
}

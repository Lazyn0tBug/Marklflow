import type {OutputIssue, PaperSize} from '@marklflow/engine/model';

import type {ExportFormat, ExportOptions, ExportTarget, ImageCodec, ImageScope} from './exportFile';

/**
 * **模型：导出格式插件纯静态描述符契约（零 DOM、零引擎重运行期依赖）** ✓ ⇒⇒
 *
 * **实体**：
 * - 格式描述符（`ExportPluginDescriptor`）：声明卡键、承接目标/产物、文案、格式解析、平台阻断与提交准入 ✓
 * - 辅助查找（`findDescriptorByCard` / `findDescriptorByTarget` / `findDescriptorByFormat`）：
 *   供对话框纯模型与文件名解析统一按注册清单分派 ✓
 *
 * **边界**：仅依赖 `@marklflow/engine/model` 与 `./exportFile` 类型，可被无 DOM 工具链
 * （如 `tsconfig.tools.json` 下的 `check:export-artifacts`）安全引入 ✓。
 */

/** 轨上的卡键：导出图与导出分页图并成一张卡 `'image'`，由详情卡的范围决定具体目标。 */
export type TargetCardId = ExportTarget | 'image';

/** 导出目标轨上每张卡的纯描述（不含图标组件，图标由 UI 层按 `id` 绑定）。 */
export interface ExportTargetDescriptor {
  id: TargetCardId;
  short: string;
  full: string;
  badge?: string;
}

/** 导出对话框中与格式、范围和开关有关的纯选择状态。 */
export interface ExportDialogSelection {
  target: ExportTarget;
  includeSourcePayload: boolean;
  includeAssets: boolean;
  imageCodec: ImageCodec;
  imageScope: ImageScope;
  allowRemoteAssets: boolean;
}

/** 导出根能力快照（与 `platform/exportRoot.ExportRootChoice` 结构兼容，避免纯层反向依赖平台层）。 */
export interface ExportRootCapability {
  root: 'web' | 'native';
  nativePdfAvailable: boolean;
  blockedReason?: string;
}

export interface ExportSubmitGateContext {
  readonly reviewing: boolean;
  readonly isExporting: boolean;
  readonly format: ExportFormat;
  readonly docxIssues: readonly OutputIssue[];
  readonly allowSourceFallback: boolean;
}

export interface ExportPluginDescriptor {
  /** 格式族唯一标识（与对应 `ExportFormatPlugin.id` 一致）✓。 */
  readonly id: string;
  /** 导出目标轨上的卡键 ✓。 */
  readonly cardId: TargetCardId;
  /** 该格式族承接的对话框目标集合 ✓。 */
  readonly targets: readonly ExportTarget[];
  /** 该格式族承接的封闭导出产物集合 ✓。 */
  readonly formats: readonly ExportFormat[];
  /** 是否在存在可降级预检问题时要求用户预同意 ✓（如 DOCX 兼容性确认 ✓）。 */
  readonly requiresIssueConsent?: boolean;
  /** 横向目标轨上的卡片短名、全名与可选角标 ✓。 */
  card(paperSize: PaperSize): ExportTargetDescriptor;
  /** 详情卡完整标题（支持按二级范围与纸张尺寸细化）✓。 */
  fullTitle(scope: ImageScope, paperSize: PaperSize): string;
  /** 详情卡说明文案 ✓。 */
  description(target: ExportTarget, paperSize: PaperSize): string;
  /** 详情卡产物摘要 ✓。 */
  product(target: ExportTarget, paperSize: PaperSize): string;
  /** 目标 + 选项开关 ⇒⇒ 具体导出产物 ✓。 */
  resolveFormat(options: ExportOptions): ExportFormat;
  /** 选中目标卡时按上下文决定具体 `ExportTarget`（默认取 `targets[0]`）✓。 */
  selectTarget?(
    selection: ExportDialogSelection,
    pageCount: number | undefined,
    limit: number,
  ): ExportTarget;
  /** 平台根能力阻断判定（如原生根无静默 PDF 时明说阻断、不回落 Web）✓。 */
  blockReason?(format: ExportFormat, capability: ExportRootCapability): string | undefined;
  /** 提交准入判定（如存在不支持项或未确认降级项时禁止提交）✓。 */
  canSubmit?(context: ExportSubmitGateContext): boolean;
}

export function findDescriptorByCard(
  descriptors: readonly ExportPluginDescriptor[],
  card: TargetCardId,
): ExportPluginDescriptor | undefined {
  return descriptors.find((item) => item.cardId === card);
}

export function findDescriptorByTarget(
  descriptors: readonly ExportPluginDescriptor[],
  target: ExportTarget,
): ExportPluginDescriptor | undefined {
  return descriptors.find((item) => item.targets.includes(target));
}

export function findDescriptorByFormat(
  descriptors: readonly ExportPluginDescriptor[],
  format: ExportFormat,
): ExportPluginDescriptor | undefined {
  return descriptors.find((item) => item.formats.includes(format));
}

import {IMAGE_WHOLE_PAGE_LIMIT} from '@marklflow/engine';
import type {OutputIssue, PaperSize} from '@marklflow/engine/model';

import type {MessageCategory} from '../messageCategories';
import {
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
import {resolveFormat, type ExportFormat, type ExportTarget, type ImageScope} from './exportFile';
import type {ExportResult} from './exportService';
import {BUILT_IN_EXPORT_DESCRIPTORS} from './plugins/descriptors';

export type {
  ExportDialogSelection,
  ExportPluginDescriptor,
  ExportRootCapability,
  ExportSubmitGateContext,
  ExportTargetDescriptor,
  TargetCardId,
};

/**
 * **导出对话框纯编排模型** ✓ ⇒⇒
 *
 * **实体**：选择态（目标 / 范围 / 编码 / 选项 ✓）⇒⇒ 插件描述符驱动的目标目录与文案 ⇒⇒ DOCX 同意指纹 ⇒⇒ 导出结果归类 ✓ ⇒⇒
 * **不变量**：
 * - 各格式族卡片文案、目标映射、格式解析、平台阻断与提交准入全部由 `ExportPluginDescriptor` 声明，本模块不再硬编码格式分支 ✓
 * - 导出图两目标并成一张卡（`'image'`），由 `imageScope` 决定 `image-whole` / `image-pages` ✓
 * - 整篇一张超限时（`pageCount > limit`），有效范围与目标落回 `pages` / `image-pages` ✓（`INV-IMG-2`）
 * - 导出图一份编码选择管两个范围 ✓（`INV-IMG-8`）
 * - 原生根无静默 PDF 时明说阻断、不回落 Web ✓
 * **边界**：纯模型，不引 React、不碰 DOM、不引平台实现 ✓。
 */

export type ExportCallOutcome = 'ok' | 'cancelled' | 'blocked' | 'error';

export type ExportOutcomeAction =
  | {
      kind: 'failure';
      category: MessageCategory;
      message: string;
      tone?: 'warning';
    }
  | {
      kind: 'notice';
      message: string;
      tone: 'success' | 'info';
    }
  | {kind: 'none'};

export interface ExportOutcomeClassification {
  callStatus: ExportCallOutcome;
  issues?: readonly OutputIssue[];
  action: ExportOutcomeAction;
}

export function createInitialExportSelection(): ExportDialogSelection {
  return {
    target: BUILT_IN_EXPORT_DESCRIPTORS[0]!.targets[0]!,
    includeSourcePayload: true,
    includeAssets: false,
    imageCodec: 'png',
    imageScope: 'pages',
    allowRemoteAssets: false,
  };
}

export function isWholeImageTooLong(
  pageCount: number | undefined,
  limit: number = IMAGE_WHOLE_PAGE_LIMIT,
): boolean {
  return pageCount !== undefined && pageCount > limit;
}

export function wholeImageLimitNote(
  pageCount: number | undefined,
  limit: number = IMAGE_WHOLE_PAGE_LIMIT,
): string | undefined {
  if (!isWholeImageTooLong(pageCount, limit)) return undefined;
  return `导出图（整篇一张）用不了：整篇一张限 ${limit} 页（本文 ${pageCount} 页），请改用导出分页图。`;
}

export function effectiveImageScope(
  scope: ImageScope,
  pageCount: number | undefined,
  limit: number = IMAGE_WHOLE_PAGE_LIMIT,
): ImageScope {
  return scope === 'whole' && isWholeImageTooLong(pageCount, limit) ? 'pages' : scope;
}

export function targetCardForTarget(
  target: ExportTarget,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): TargetCardId {
  return findDescriptorByTarget(descriptors, target)?.cardId ?? target;
}

export function selectExportTargetCard(
  selection: ExportDialogSelection,
  card: TargetCardId,
  pageCount: number | undefined,
  limit: number = IMAGE_WHOLE_PAGE_LIMIT,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): ExportDialogSelection {
  const descriptor = findDescriptorByCard(descriptors, card);
  const nextTarget: ExportTarget =
    descriptor?.selectTarget?.(selection, pageCount, limit) ??
    descriptor?.targets[0] ??
    (card as ExportTarget);
  return {...selection, target: nextTarget};
}

export function selectExportImageScope(
  selection: ExportDialogSelection,
  scope: ImageScope,
): ExportDialogSelection {
  return {
    ...selection,
    imageScope: scope,
    target: scope === 'whole' ? 'image-whole' : 'image-pages',
  };
}

export function clampExportSelectionForPageCount(
  selection: ExportDialogSelection,
  pageCount: number | undefined,
  limit: number = IMAGE_WHOLE_PAGE_LIMIT,
): ExportDialogSelection {
  if (isWholeImageTooLong(pageCount, limit) && selection.imageScope === 'whole') {
    return {
      ...selection,
      imageScope: 'pages',
      target: selection.target === 'image-whole' ? 'image-pages' : selection.target,
    };
  }
  return selection;
}

export function selectedExportFormat(
  selection: ExportDialogSelection,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): ExportFormat {
  return resolveFormat(
    {
      target: selection.target,
      includeSourcePayload: selection.includeSourcePayload,
      includeAssets: selection.includeAssets,
      imageCodec: selection.imageCodec,
    },
    descriptors,
  );
}

export function exportTargetDescriptors(
  paperSize: PaperSize,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): readonly ExportTargetDescriptor[] {
  return descriptors.map((descriptor) => descriptor.card(paperSize));
}

export function exportTargetFullTitle(
  card: TargetCardId,
  scope: ImageScope,
  paperSize: PaperSize,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): string {
  const descriptor = findDescriptorByCard(descriptors, card) ?? descriptors[0];
  return descriptor ? descriptor.fullTitle(scope, paperSize) : '';
}

export function exportTargetDescription(
  target: ExportTarget,
  paperSize: PaperSize,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): string {
  const descriptor = findDescriptorByTarget(descriptors, target);
  return descriptor ? descriptor.description(target, paperSize) : '';
}

export function exportTargetProduct(
  target: ExportTarget,
  paperSize: PaperSize,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): string {
  const descriptor = findDescriptorByTarget(descriptors, target);
  return descriptor ? descriptor.product(target, paperSize) : '';
}

/**
 * **一组降级项的指纹** ⇒⇒ 预告的那一组与导出时那一组是不是同一组 ⇒⇒ 靠它判 ✓。
 * 同一组 ⇒⇒ 选格式时给的同意就还作数；不是同一组 ⇒⇒ 照旧当场问 ✓。
 */
export function docxIssueKey(issues: readonly OutputIssue[]): string {
  return issues
    .map((issue) =>
      [issue.nodeId, issue.adaptation, issue.message, issue.detail ?? ''].join('\u0000'),
    )
    .join('\u0001');
}

export function isDocxBlocked(issues: readonly OutputIssue[]): boolean {
  return issues.some((issue) => issue.adaptation === 'unsupported');
}

export function resolvePreconsentedDocxKey(
  params: {
    format: ExportFormat;
    allowSourceFallback: boolean;
    issues: readonly OutputIssue[];
  },
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): string | undefined {
  const descriptor = findDescriptorByFormat(descriptors, params.format);
  if (
    descriptor?.requiresIssueConsent &&
    params.allowSourceFallback &&
    params.issues.length > 0 &&
    !isDocxBlocked(params.issues)
  ) {
    return docxIssueKey(params.issues);
  }
  return undefined;
}

export function isPreconsentedDocxMatch(
  preconsentedKey: string | undefined,
  issues: readonly OutputIssue[],
): boolean {
  return preconsentedKey !== undefined && preconsentedKey === docxIssueKey(issues);
}

export function canSubmitExport(
  params: ExportSubmitGateContext,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): boolean {
  const blocked = isDocxBlocked(params.docxIssues);
  if (params.reviewing) {
    return !blocked && params.allowSourceFallback;
  }
  if (params.isExporting) return false;
  const descriptor = findDescriptorByFormat(descriptors, params.format);
  return descriptor?.canSubmit ? descriptor.canSubmit(params) : true;
}

/** 按对应格式插件的平台阻断钩子判定当前导出根能力是否允许执行（例如原生根无静默 PDF 时明说阻断、不回落 Web ✓）。 */
export function exportFormatBlockReason(
  format: ExportFormat,
  capability: ExportRootCapability,
  descriptors: readonly ExportPluginDescriptor[] = BUILT_IN_EXPORT_DESCRIPTORS,
): string | undefined {
  return findDescriptorByFormat(descriptors, format)?.blockReason?.(format, capability);
}

/** 选了原生根而平台不支持静默 PDF：明说阻断、不回落 Web（委托通用 `exportFormatBlockReason` ✓）。 */
export function nativePdfBlockReason(
  format: ExportFormat,
  capability: ExportRootCapability,
): string | undefined {
  return exportFormatBlockReason(format, capability);
}

/** 将 `ExportService.run` 的结果映射为统一的调用状态、通知动作与失败报告负载。 */
export function classifyExportOutcome(result: ExportResult): ExportOutcomeClassification {
  if (result.status === 'busy') {
    return {callStatus: 'error', action: {kind: 'none'}};
  }
  const issues = result.issues;
  if (result.status === 'failed') {
    return {
      callStatus: 'error',
      ...(issues ? {issues} : {}),
      action: {
        kind: 'failure',
        category: result.category ?? 'export-failed',
        message: result.message,
      },
    };
  }
  if (result.status === 'blocked') {
    return {
      callStatus: 'blocked',
      ...(issues ? {issues} : {}),
      action: {
        kind: 'failure',
        category: result.category ?? 'export-blocked',
        message: result.message,
        tone: 'warning',
      },
    };
  }
  if (result.status === 'cancelled') {
    return {
      callStatus: 'cancelled',
      ...(issues ? {issues} : {}),
      action: {kind: 'notice', message: result.message, tone: 'info'},
    };
  }
  return {
    callStatus: 'ok',
    ...(issues ? {issues} : {}),
    action: {
      kind: 'notice',
      message: result.message,
      tone: result.status === 'completed' ? 'success' : 'info',
    },
  };
}

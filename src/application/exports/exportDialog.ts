import {IMAGE_WHOLE_PAGE_LIMIT} from '@marklflow/engine';
import type {OutputIssue, PaperSize} from '@marklflow/engine/model';

import type {MessageCategory} from '../messageCategories';
import {
  resolveFormat,
  type ExportFormat,
  type ExportTarget,
  type ImageCodec,
  type ImageScope,
} from './exportFile';
import type {ExportResult} from './exportService';

/**
 * **导出对话框纯编排模型** ✓ ⇒⇒
 *
 * **实体**：选择态（目标 / 范围 / 编码 / 选项 ✓）⇒⇒ 目标目录与文案 ⇒⇒ DOCX 同意指纹 ⇒⇒ 导出结果归类 ✓ ⇒⇒
 * **不变量**：
 * - 导出图两目标并成一张卡（`'image'`），由 `imageScope` 决定 `image-whole` / `image-pages` ✓
 * - 整篇一张超限时（`pageCount > limit`），有效范围与目标落回 `pages` / `image-pages` ✓（`INV-IMG-2`）
 * - 导出图一份编码选择管两个范围 ✓（`INV-IMG-8`）
 * - 原生根无静默 PDF 时明说阻断、不回落 Web ✓
 * **边界**：纯模型，不引 React、不碰 DOM、不引平台实现 ✓。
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
    target: 'html',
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

export function targetCardForTarget(target: ExportTarget): TargetCardId {
  return target === 'image-whole' || target === 'image-pages' ? 'image' : target;
}

export function selectExportTargetCard(
  selection: ExportDialogSelection,
  card: TargetCardId,
  pageCount: number | undefined,
  limit: number = IMAGE_WHOLE_PAGE_LIMIT,
): ExportDialogSelection {
  const scope = effectiveImageScope(selection.imageScope, pageCount, limit);
  const nextTarget: ExportTarget =
    card === 'image' ? (scope === 'whole' ? 'image-whole' : 'image-pages') : card;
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

export function selectedExportFormat(selection: ExportDialogSelection): ExportFormat {
  return resolveFormat({
    target: selection.target,
    includeSourcePayload: selection.includeSourcePayload,
    includeAssets: selection.includeAssets,
    imageCodec: selection.imageCodec,
  });
}

export function exportTargetDescriptors(paperSize: PaperSize): readonly ExportTargetDescriptor[] {
  return [
    {id: 'html', short: 'HTML 网页', full: 'HTML 网页', badge: '推荐'},
    {id: 'pdf', short: 'PDF 文档', full: `PDF 文档（${paperSize}）`},
    {id: 'docx', short: 'Word 文档', full: 'Word 原生文档 (.docx)'},
    {id: 'markdown', short: 'Markdown 源', full: 'Markdown 源'},
    {id: 'image', short: '导出图', full: '导出图'},
  ];
}

export function exportTargetFullTitle(
  card: TargetCardId,
  scope: ImageScope,
  paperSize: PaperSize,
): string {
  if (card === 'image') {
    return scope === 'whole' ? '导出图（整篇一张）' : '导出图（每页一张）';
  }
  const descriptors = exportTargetDescriptors(paperSize);
  return descriptors.find((item) => item.id === card)?.full ?? descriptors[0]!.full;
}

export function exportTargetDescription(target: ExportTarget, paperSize: PaperSize): string {
  switch (target) {
    case 'html':
      return '独立自包含排版网页。带源载荷时可再编辑、可恢复原始 Markdown；不带则更轻便，适合公开发布。';
    case 'pdf':
      return `使用 ${paperSize} 排版，保留可选取、可检索的正文。文件名由系统保存窗口最终确定。`;
    case 'docx':
      return '生成真正 OpenXML 格式，原生标题、段落、列表与表格映射为原生对象；公式在结构可表达时输出为原生公式，Word/WPS 的显示效果需另行验证。';
    case 'markdown':
      return '导出源文。勾选后受支持的图片引用改为包内相对路径，并附资源清单；不勾选则只导出源文。';
    case 'image-whole':
      return '与打印同一份分页结果，逐页截取后合成一张。整篇限五页，超过请改用分页图。';
    case 'image-pages':
      return '与打印同一份分页结果，逐页截图后打包成 ZIP，内含 名称_页号.扩展名。';
  }
}

export function exportTargetProduct(target: ExportTarget, paperSize: PaperSize): string {
  switch (target) {
    case 'html':
      return '一个自包含的 .html 文件';
    case 'pdf':
      return `一个按 ${paperSize} 排版的 .pdf 文件，正文可选可检索`;
    case 'docx':
      return '一个真正的 OpenXML .docx 文件，标题、段落、列表与表格都是原生对象';
    case 'markdown':
      return '一个 .md 源文（勾选打包则是含资源清单的 .zip）';
    case 'image-whole':
      return '一张把整篇合成的图，格式由下面的选择定';
    case 'image-pages':
      return '一个 .zip 包，内含每页一张图，格式由下面的选择定';
  }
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

export function resolvePreconsentedDocxKey(params: {
  format: ExportFormat;
  allowSourceFallback: boolean;
  issues: readonly OutputIssue[];
}): string | undefined {
  if (
    params.format === 'docx' &&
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

export function canSubmitExport(params: {
  reviewing: boolean;
  isExporting: boolean;
  format: ExportFormat;
  docxIssues: readonly OutputIssue[];
  allowSourceFallback: boolean;
}): boolean {
  const blocked = isDocxBlocked(params.docxIssues);
  if (params.reviewing) {
    return !blocked && params.allowSourceFallback;
  }
  if (params.isExporting) return false;
  if (params.format === 'docx') {
    if (blocked) return false;
    if (params.docxIssues.length > 0 && !params.allowSourceFallback) return false;
  }
  return true;
}

/** 选了原生根而平台不支持静默 PDF：明说阻断、不回落 Web。 */
export function nativePdfBlockReason(
  format: ExportFormat,
  capability: ExportRootCapability,
): string | undefined {
  if (format === 'print-pdf' && capability.root === 'native' && !capability.nativePdfAvailable) {
    return capability.blockedReason ?? '此平台不支持静默 PDF 打印';
  }
  return undefined;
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

import {
  defaultExportSession,
  resolveExportSession,
  type ResolvedExportSession,
} from '@/src/platform/exportService';
import type {ResourceSet} from '@marklflow/engine';
import type {DocumentFontOverrides, OutputIssue} from '@marklflow/engine/model';
import type {ExportService} from '../../application/exports/exportService';
import {exportFile} from '../../application/exports/exportFile';
import {
  canSubmitExport,
  clampExportSelectionForPageCount,
  classifyExportOutcome,
  createInitialExportSelection,
  effectiveImageScope,
  exportFormatBlockReason,
  exportTargetDescription,
  exportTargetDescriptors,
  exportTargetFullTitle,
  exportTargetProduct,
  isDocxBlocked,
  isPreconsentedDocxMatch,
  isWholeImageTooLong,
  resolvePreconsentedDocxKey,
  selectExportTargetCard,
  selectedExportFormat,
  targetCardForTarget,
  wholeImageLimitNote,
  type ExportDialogSelection,
  type ExportPluginDescriptor,
} from '../../application/exports/exportDialog';
import {BUILT_IN_EXPORT_DESCRIPTORS} from '../../application/exports/plugins/descriptors';

import {documentTitle} from '@marklflow/engine/parse';
import {DocumentRecord} from '@marklflow/engine/model';

import {reportAsync, reportFailure} from '@/src/platform/failures';
import {openPageCall} from '@/src/platform/callSpan';
/**
 * MarkFlow (墨流) 导出控制中心
 * 依据设计方案第 8 章、§8F 与 4.5.4 节实现
 *
 * **模型：格式无关的导出对话框主壳** ✓ ⇒⇒
 * - 纯选择态、格式映射、目标文案、降级指纹与结果归类下沉至 `application/exports/exportDialog.ts` 与格式描述符 ✓
 * - 各格式族的图标、选项控件与兼容性审查面板经 `src/components/export/plugins/*` 扩展槽挂载 ✓
 * - 平台根解析与导出服务选择收口于 `platform/exportService.ts` ✓（UI 不直接依赖 web / tauri 具体导出服务 ✓）
 * - 本组件只承担对话框生命周期、通用控件渲染、焦点协调与用户确认交互，不认识任何具体格式名 ✓
 */

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {X, Download} from 'lucide-react';
import {Button} from '../controls/Button';
import {Input} from '../controls/Input';
import {DialogShell} from '../controls/Dialog';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '../controls/card';
import {ExportTargetStrip, type ExportTargetChoice} from './ExportTargetStrip';
import {
  BUILT_IN_EXPORT_UI_PLUGINS,
  findExportUiPlugin,
  resolveExportUiIcon,
  type ExportUiPlugin,
} from './plugins/builtInUiPlugins';

import {diagnostic, diagnosticTrace, resetDiagnosticTrace} from '@/src/platform/diagnostics';

export type {ExportFormat} from '../../application/exports/exportService';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: DocumentRecord;
  mathMode: 'mathml' | 'svg';
  /** **当前文档的会话资产集** ✓（M6c ✓）：预告用会话语义 ✓，接受操作由服务冻结 ✓（§2 ✓）。 */
  resources: ResourceSet;
  /** 应用级文档字体槽映射（同步至 HTML / PDF / DOCX 导出）。 */
  documentFonts?: DocumentFontOverrides | undefined;
  onNotice?: (notice: ExportNotice) => void;
  messageRegionId?: string;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
  /** 可选自定义格式描述符清单（默认使用内置五大格式族 ✓）。 */
  descriptors?: readonly ExportPluginDescriptor[];
  /** 可选自定义格式 UI 插件清单（默认使用内置五大格式 UI 插件 ✓）。 */
  uiPlugins?: readonly ExportUiPlugin[];
}

/** The outcome of one export, reported outside the dialog so a system window cannot hide it. */
export interface ExportNotice {
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  document: doc,
  mathMode,
  resources,
  documentFonts,
  onNotice,
  messageRegionId,
  returnFocusRef,
  descriptors = BUILT_IN_EXPORT_DESCRIPTORS,
  uiPlugins = BUILT_IN_EXPORT_UI_PLUGINS,
}) => {
  const closeRef = useRef(onClose);
  const reviewDismissed = useRef(false),
    openRef = useRef(isOpen),
    reviewResolver = useRef<((accepted: boolean) => void) | null>(null);
  openRef.current = isOpen;
  const [reviewing, setReviewing] = useState(false),
    [docxIssues, setDocxIssues] = useState<readonly OutputIssue[]>([]);
  const finishReview = (accepted: boolean) => {
    const resolve = reviewResolver.current;
    reviewResolver.current = null;
    setReviewing(false);
    // 确认的答复只有这一条路 ✓ ⇒⇒ 记在这里就够还原"谁答复了什么" ✓。
    if (resolve) diagnostic('export-dialog', 'review-answered', accepted ? 'accepted' : 'refused');
    resolve?.(accepted);
  };
  closeRef.current = () => {
    reviewDismissed.current = true;
    finishReview(false);
    onClose();
  };

  const [selection, setSelection] = useState<ExportDialogSelection>(() => {
    const initial = createInitialExportSelection();
    const firstTarget = descriptors[0]?.targets[0];
    return firstTarget ? {...initial, target: firstTarget} : initial;
  });
  const [pageCount, setPageCount] = useState<number | undefined>(undefined);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [fileName, setFileName] = useState<string>(
    () => documentTitle(doc.markdown, doc.meta.title) || 'MarkFlow-Document',
  );
  const [allowSourceFallback, setAllowSourceFallback] = useState(false);

  // 导出服务与根选择统一走 `platform/exportService` 入口 ✓。
  const [service, setService] = useState<ExportService>(() => defaultExportSession().service);
  const sessionPromise = useRef<Promise<ResolvedExportSession>>(
    Promise.resolve(defaultExportSession()),
  );

  const wholeTooLong = isWholeImageTooLong(pageCount);
  const wholeLimitNote = wholeImageLimitNote(pageCount);
  const card = targetCardForTarget(selection.target, descriptors);
  const scope = effectiveImageScope(selection.imageScope, pageCount);
  const selectedFormat = selectedExportFormat(selection, descriptors);
  const activeUiPlugin = findExportUiPlugin(card, uiPlugins);
  const OptionsPanel = activeUiPlugin?.OptionsPanel;
  const ReviewPanel = activeUiPlugin?.ReviewPanel;

  useEffect(() => {
    if (wholeTooLong && selection.imageScope === 'whole') {
      setSelection((prev) => clampExportSelectionForPageCount(prev, pageCount));
    }
  }, [wholeTooLong, selection.imageScope, pageCount]);

  const targetChoices = useMemo<readonly ExportTargetChoice[]>(
    () =>
      exportTargetDescriptors(doc.theme.paperSize, descriptors).map((descriptor) => ({
        ...descriptor,
        icon: resolveExportUiIcon(descriptor.id, uiPlugins),
      })),
    [doc.theme.paperSize, descriptors, uiPlugins],
  );
  const selectedFull = exportTargetFullTitle(card, scope, doc.theme.paperSize, descriptors);
  const description = exportTargetDescription(selection.target, doc.theme.paperSize, descriptors);
  const product = exportTargetProduct(selection.target, doc.theme.paperSize, descriptors);
  const docxBlocked = isDocxBlocked(docxIssues);

  useEffect(() => {
    let cancelled = false;
    sessionPromise.current = resolveExportSession();
    reportAsync(
      'export-failed',
      sessionPromise.current.then((resolved) => {
        if (cancelled) return;
        setService(resolved.service);
      }),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!service.busy) {
      setAllowSourceFallback(false);
      setDocxIssues([]);
    }
  }, [doc.id, doc.markdown, selectedFormat, service]);

  useEffect(() => {
    if (!isOpen || service.busy || !service.supportsPreflight?.(selectedFormat, 'issues')) return;
    let cancelled = false;
    service
      .preflight(selectedFormat, doc, {
        allowRemoteAssets: selection.allowRemoteAssets,
        resources,
        ...(documentFonts ? {fonts: documentFonts} : {}),
      })
      .then(({issues}) => {
        if (cancelled || !issues) return;
        diagnostic('export-dialog', 'docx-preview', issues.length);
        setDocxIssues(issues);
      })
      .catch(() => {
        /* 预告不出来 ⇒⇒ 不预告 ⇒⇒ 导出那一次会查并说明 ✓ */
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, doc, service, selectedFormat, selection.allowRemoteAssets, resources, documentFonts]);

  useEffect(() => {
    if (!isOpen || service.busy) return;
    let cancelled = false;
    setPageCount(undefined);
    service
      .countPages?.(doc, {
        mathMode,
        allowRemoteAssets: selection.allowRemoteAssets,
        resources,
        ...(documentFonts ? {fonts: documentFonts} : {}),
      })
      .then((count) => {
        if (!cancelled) setPageCount(count);
      })
      .catch(() => {
        /* 数不出来时不禁用 ⇒⇒ 导出层会拒并说明 ✓ */
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, doc, service, mathMode, selection.allowRemoteAssets, resources, documentFonts]);

  useEffect(() => {
    if (isOpen && !service.busy) {
      setFileName(documentTitle(doc.markdown, doc.meta.title) || 'MarkFlow-Document');
      setAllowSourceFallback(false);
      setSelection((prev) => ({...prev, allowRemoteAssets: false}));
      setDocxIssues([]);
    }
  }, [isOpen, doc.id, service]);

  useEffect(() => {
    if (!isOpen) {
      reviewDismissed.current = true;
      if (reviewResolver.current) {
        diagnostic('export-dialog', 'closed-with-review-pending');
        finishReview(false);
      }
    }
  }, [isOpen]);

  useEffect(() => {
    openRef.current = isOpen;
    return () => {
      openRef.current = false;
      reviewDismissed.current = true;
      if (reviewResolver.current) diagnostic('export-dialog', 'unmounted-with-review-pending');
      reviewResolver.current?.(false);
      reviewResolver.current = null;
    };
  }, []);

  useEffect(() => {
    const consentInputId = activeUiPlugin?.reviewConsentInputId;
    if (reviewing && consentInputId) window.document.getElementById(consentInputId)?.focus();
  }, [reviewing, activeUiPlugin]);

  if (!isOpen) return null;

  const handleExport = async () => {
    if (reviewing) {
      if (allowSourceFallback && !docxBlocked) finishReview(true);
      return;
    }
    const call = openPageCall('page_export', {exportFormat: selectedFormat});
    call.started();
    const preconsented = resolvePreconsentedDocxKey(
      {
        format: selectedFormat,
        allowSourceFallback,
        issues: docxIssues,
      },
      descriptors,
    );
    const resolved = await sessionPromise.current.catch((error) => {
      onNotice?.({message: '导出准备失败：无法确定导出方式', tone: 'error'});
      void reportFailure({
        category: 'export-failed',
        detail: String(error),
        cause: error,
        ...(call.callId === undefined ? {} : {callId: call.callId}),
      });
      call.finished('error');
      return undefined;
    });
    if (!resolved) return;
    const chosen = resolved.service;
    if (chosen.busy) {
      onNotice?.({message: '正在导出，请稍候', tone: 'info'});
      call.finished('blocked');
      return;
    }
    const blockedFormatReason = exportFormatBlockReason(
      selectedFormat,
      resolved.choice,
      descriptors,
    );
    if (blockedFormatReason) {
      onNotice?.({message: blockedFormatReason, tone: 'error'});
      call.finished('blocked');
      return;
    }
    reviewDismissed.current = false;
    setIsExporting(true);
    setDocxIssues([]);
    resetDiagnosticTrace();
    diagnostic('export-dialog', 'run-started', selectedFormat);
    try {
      const result = await chosen.run(
        {
          document: doc,
          format: selectedFormat,
          fileName,
          mathMode,
          allowRemoteAssets: selection.allowRemoteAssets,
          resources,
          ...(documentFonts ? {fonts: documentFonts} : {}),
        },
        {
          confirmDocx: (issues) => {
            if (!openRef.current || reviewDismissed.current) {
              diagnostic('export-dialog', 'review-skipped', issues.length);
              return Promise.resolve(false);
            }
            if (isPreconsentedDocxMatch(preconsented, issues)) {
              diagnostic('export-dialog', 'review-preconsented', issues.length);
              return Promise.resolve(true);
            }
            setDocxIssues(issues);
            setAllowSourceFallback(false);
            setReviewing(true);
            diagnostic('export-dialog', 'review-opened', issues.length);
            return new Promise<boolean>((resolve) => {
              reviewResolver.current = resolve;
            });
          },
        },
      );
      diagnostic(
        'export-dialog',
        'run-finished',
        result.status + '/' + (chosen.busy ? 'busy' : 'idle'),
      );
      const outcome = classifyExportOutcome(result);
      if (outcome.issues) setDocxIssues(outcome.issues);
      const trace = diagnosticTrace();
      if (outcome.action.kind === 'failure') {
        await reportFailure({
          category: outcome.action.category,
          message: outcome.action.message,
          detail: outcome.action.message + '\n' + trace,
          ...(outcome.action.tone ? {tone: outcome.action.tone} : {}),
          ...(call.callId === undefined ? {} : {callId: call.callId}),
        });
      } else if (outcome.action.kind === 'notice') {
        onNotice?.({
          message: outcome.action.message,
          tone: outcome.action.tone,
        });
      }
      call.finished(outcome.callStatus);
    } catch (err) {
      await reportFailure({
        category: 'export-failed',
        detail: String(err),
        cause: err,
        ...(call.callId === undefined ? {} : {callId: call.callId}),
      });
      call.finished('error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <DialogShell
      titleId="export-dialog-title"
      initialFocus="#export-file-name"
      onClose={() => closeRef.current()}
      coordinatedRegionId={messageRegionId}
      returnFocusRef={returnFocusRef}
      overlayId="export-overlay"
      className="w-full max-w-lg max-h-[90dvh] border-edge-strong/80 overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-edge bg-surface-subtle/40">
        <div className="flex items-center justify-end gap-2.5">
          <div className="p-1.5 rounded-lg bg-primary-bright/10 text-primary-ink border border-primary-bright/20">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <h2 id="export-dialog-title" className="text-base font-semibold text-ink">
              导出与发布文档
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              {isExporting && service.sourceLabel
                ? (reviewing ? '等待确认：' : '正在导出：') + service.sourceLabel
                : '基于冻结修订快照 (Rev ' + doc.revision + ')'}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => closeRef.current()}
          aria-label="关闭导出窗口"
        >
          <X className="w-5 h-5" />
        </Button>
      </div>

      {/* Content */}
      <div className="p-6 space-y-5 overflow-y-auto min-h-0">
        {/* File Name */}
        <div>
          <label
            htmlFor="export-file-name"
            className="block text-xs font-medium text-ink-secondary mb-1.5"
          >
            导出文件名称
          </label>
          <Input
            id="export-file-name"
            aria-describedby="export-suggested-name"
            disabled={isExporting}
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            placeholder="输入文件名..."
          />
          <p id="export-suggested-name" className="mt-1.5 text-xs text-ink-muted wrap-anywhere">
            建议文件名：{exportFile(fileName, selectedFormat).name}
          </p>
        </div>

        {/* 导出目标：**横着的一排** ✓ ⇒⇒ 一次只显示所选那一个的说明与选项 ✓ ⇒⇒ */}
        <div>
          <div className="mb-2 text-xs font-medium text-ink-secondary">选择导出目标格式</div>
          <ExportTargetStrip
            choices={targetChoices.map((choice) => ({
              ...choice,
              disabled: isExporting || choice.disabled === true,
            }))}
            value={card}
            onChange={(next) => {
              setSelection((prev) =>
                selectExportTargetCard(prev, next, pageCount, undefined, descriptors),
              );
            }}
          />
          <Card
            data-export-target-detail
            className="mt-3 min-h-[11.25rem] rounded-xl border border-edge border-t-[0.125rem] border-t-primary bg-surface-subtle/40 p-4 text-ink ring-0"
          >
            <CardHeader>
              <CardTitle className="text-[0.9375rem] font-semibold text-ink">
                {selectedFull}
              </CardTitle>
              <CardDescription className="text-[0.8125rem] leading-relaxed text-ink-muted">
                {description}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <p className="text-xs leading-relaxed text-ink-secondary">
                <span className="text-ink-subtle">产物：</span>
                {product}
              </p>
              {OptionsPanel ? (
                <OptionsPanel
                  selection={selection}
                  isExporting={isExporting}
                  scope={scope}
                  wholeTooLong={wholeTooLong}
                  wholeLimitNote={wholeLimitNote}
                  onUpdateSelection={setSelection}
                />
              ) : null}
              {ReviewPanel && docxIssues.length > 0 ? (
                <ReviewPanel
                  format={selectedFormat}
                  issues={docxIssues}
                  blocked={docxBlocked}
                  allowSourceFallback={allowSourceFallback}
                  isExporting={isExporting}
                  reviewing={reviewing}
                  onAllowSourceFallbackChange={setAllowSourceFallback}
                />
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Footer Actions —— 勾选框按习惯在下面 ✓ */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-6 py-4 border-t border-edge bg-surface-subtle/40">
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          <input
            type="checkbox"
            disabled={isExporting}
            checked={selection.allowRemoteAssets}
            onChange={(e) => {
              const allowRemoteAssets = e.target.checked;
              setSelection((prev) => ({...prev, allowRemoteAssets}));
            }}
          />
          允许联网收集文档外部图片（受 CORS 限制）
        </label>
        <div className="flex items-center justify-end gap-2.5">
          <Button
            variant="secondary"
            size="md"
            className="shrink-0"
            onClick={() => closeRef.current()}
          >
            关闭
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={handleExport}
            disabled={
              !canSubmitExport(
                {
                  reviewing,
                  isExporting,
                  format: selectedFormat,
                  docxIssues,
                  allowSourceFallback,
                },
                descriptors,
              )
            }
          >
            <Download className="w-4 h-4" />
            {reviewing ? '确认并导出' : isExporting ? '正在生成...' : '立即导出并保存'}
          </Button>
        </div>
      </div>
    </DialogShell>
  );
};

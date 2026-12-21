import {
  defaultExportSession,
  resolveExportSession,
  type ResolvedExportSession,
} from '@/src/platform/exportService';
import {groupDocxIssues, type OutputIssue, type ResourceSet} from '@marklflow/engine';
import type {ExportService} from '../../application/exports/exportService';
import {
  exportFile,
  type ExportTarget,
  type ImageCodec,
  type ImageScope,
} from '../../application/exports/exportFile';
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
  selectExportImageScope,
  selectExportTargetCard,
  selectedExportFormat,
  targetCardForTarget,
  wholeImageLimitNote,
  type ExportDialogSelection,
  type TargetCardId,
} from '../../application/exports/exportDialog';

import {documentTitle} from '@marklflow/engine/parse';
import {DocumentRecord} from '@marklflow/engine/model';

import {reportAsync, reportFailure} from '@/src/platform/failures';
import {openPageCall} from '@/src/platform/callSpan';
/**
 * MarkFlow (墨流) 导出控制中心
 * 依据设计方案第 8 章与 4.5.4 节实现
 *
 * **模型：导出对话框薄壳** ✓ ⇒⇒
 * - 纯选择态、格式映射、目标文案、DOCX 指纹与结果归类下沉至 `application/exports/exportDialog.ts` ✓
 * - 平台根解析与导出服务选择收口于 `platform/exportService.ts` ✓（UI 不直接依赖 web / tauri 具体导出服务 ✓）
 * - 本组件只承担对话框生命周期、控件渲染、焦点协调与用户确认交互 ✓
 */

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  X,
  Download,
  FileCode,
  FileText,
  FileType,
  Globe,
  Image,
  type LucideIcon,
} from 'lucide-react';
import {Button} from '../controls/Button';
import {Input} from '../controls/Input';
import {DialogShell} from '../controls/Dialog';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '../controls/card';
import {ExportTargetStrip, type ExportTargetChoice} from './ExportTargetStrip';

import {diagnostic, diagnosticTrace, resetDiagnosticTrace} from '@/src/platform/diagnostics';

export type {ExportFormat} from '../../application/exports/exportService';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: DocumentRecord;
  mathMode: 'mathml' | 'svg';
  /** **当前文档的会话资产集** ✓（M6c ✓）：预告用会话语义 ✓，接受操作由服务冻结 ✓（§2 ✓）。 */
  resources: ResourceSet;
  onNotice?: (notice: ExportNotice) => void;
  messageRegionId?: string;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

/** The outcome of one export, reported outside the dialog so a system window cannot hide it. */
export interface ExportNotice {
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

const TARGET_CARD_ICONS: Record<TargetCardId, LucideIcon> = {
  html: Globe,
  pdf: FileText,
  docx: FileType,
  markdown: FileCode,
  image: Image,
  'image-whole': Image,
  'image-pages': Image,
};

/**
 * **PNG / AVIF 二选一** ✓ ⇒⇒ **radio**（不是 checkbox ✓）⇒⇒ 二选一与"带不带"是
 * 两类控件 ✓ ⇒⇒ 各自只管自己那个目标 ✓ ⇒⇒
 *
 * **排成一行** ✓ ⇒⇒ **只有一行** ✓ ⇒⇒
 * ⇒⇒ 两种格式的取舍写在**上面的说明里** ✓ ⇒⇒ 不在这里占第二行 ✓ ⇒⇒
 */
function ImageCodecChoice(props: {
  codec: ImageCodec;
  name: string;
  /** **这个单选组属于哪个目标** ✓ ⇒⇒ 无障碍名要**带上它** ✓ ⇒⇒ */
  groupLabel: string;
  disabled?: boolean;
  onChange: (value: ImageCodec) => void;
}) {
  return (
    <div role="radiogroup" aria-label={props.groupLabel} className="flex items-center gap-3">
      <span className="text-[0.6875rem] text-neutral-500 shrink-0">图片格式</span>
      {(['png', 'avif'] as const).map((value) => (
        <label key={value} className="flex items-center gap-1.5 text-xs text-neutral-400">
          <input
            type="radio"
            name={props.name}
            value={value}
            checked={props.codec === value}
            disabled={props.disabled}
            onChange={() => props.onChange(value)}
          />
          <span>{value === 'png' ? 'PNG（无损）' : 'AVIF（更小、更慢）'}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * **导出图的范围** ✓（2026-12-17 合并 ✓）：整篇一张 / 每页一张是**同一产物族的变体** ⇒⇒
 * 与图片格式（PNG / AVIF ✓）同级的**第二级选项** ⇒⇒ 不再是轨上两张卡 ✓。
 */
function ImageScopeChoice(props: {
  scope: ImageScope;
  wholeDisabled: boolean;
  /** **整篇一张选不了的理由** ✓ ⇒⇒ 上层算好的那一句（含本文页数 ✓）。 */
  wholeReason?: string | undefined;
  disabled?: boolean;
  onChange: (value: ImageScope) => void;
}) {
  const options: readonly {value: ImageScope; label: string}[] = [
    {value: 'whole', label: '整篇一张'},
    {value: 'pages', label: '每页一张（ZIP）'},
  ];
  return (
    <div className="space-y-1">
      <div role="radiogroup" aria-label="导出图 的范围" className="flex items-center gap-3">
        <span className="text-[0.6875rem] text-neutral-500 shrink-0">范围</span>
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-1.5 text-xs text-neutral-400">
            <input
              type="radio"
              name="export-image-scope"
              value={option.value}
              checked={props.scope === option.value}
              disabled={props.disabled || (option.value === 'whole' && props.wholeDisabled)}
              onChange={() => props.onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {props.wholeDisabled && props.wholeReason ? (
        <p className="text-[0.625rem] text-amber-300/90">{props.wholeReason}</p>
      ) : null}
    </div>
  );
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  document: doc,
  mathMode,
  resources,
  onNotice,
  messageRegionId,
  returnFocusRef,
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

  const [selection, setSelection] = useState<ExportDialogSelection>(createInitialExportSelection);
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
  const card = targetCardForTarget(selection.target);
  const scope = effectiveImageScope(selection.imageScope, pageCount);
  const selectedFormat = selectedExportFormat(selection);

  useEffect(() => {
    if (wholeTooLong && selection.imageScope === 'whole') {
      setSelection((prev) => clampExportSelectionForPageCount(prev, pageCount));
    }
  }, [wholeTooLong, selection.imageScope, pageCount]);

  const targetChoices = useMemo<readonly ExportTargetChoice[]>(
    () =>
      exportTargetDescriptors(doc.theme.paperSize).map((descriptor) => ({
        ...descriptor,
        icon: TARGET_CARD_ICONS[descriptor.id],
      })),
    [doc.theme.paperSize],
  );
  const selectedFull = exportTargetFullTitle(card, scope, doc.theme.paperSize);
  const description = exportTargetDescription(selection.target, doc.theme.paperSize);
  const product = exportTargetProduct(selection.target, doc.theme.paperSize);

  const imageOptions = (
    <div className="space-y-2">
      <ImageScopeChoice
        scope={scope}
        wholeDisabled={wholeTooLong}
        wholeReason={wholeLimitNote}
        disabled={isExporting}
        onChange={(value) => {
          setSelection((prev) => selectExportImageScope(prev, value));
        }}
      />
      <ImageCodecChoice
        codec={selection.imageCodec}
        name="export-image-codec"
        groupLabel="导出图 的图片格式"
        disabled={isExporting}
        onChange={(imageCodec) => {
          setSelection((prev) => ({...prev, imageCodec}));
        }}
      />
    </div>
  );
  const targetOptions: Record<ExportTarget, React.ReactNode> = {
    html: (
      <label className="flex items-center gap-2 text-xs text-neutral-400">
        <input
          type="checkbox"
          disabled={isExporting}
          checked={selection.includeSourcePayload}
          onChange={(event) => {
            const includeSourcePayload = event.target.checked;
            setSelection((prev) => ({...prev, includeSourcePayload}));
          }}
        />
        <span>带源载荷（可再编辑、可恢复 Markdown）</span>
      </label>
    ),
    pdf: null,
    docx: null,
    markdown: (
      <label className="flex items-center gap-2 text-xs text-neutral-400">
        <input
          type="checkbox"
          disabled={isExporting}
          checked={selection.includeAssets}
          onChange={(event) => {
            const includeAssets = event.target.checked;
            setSelection((prev) => ({...prev, includeAssets}));
          }}
        />
        <span>连图片与资源一起打包（.zip）</span>
      </label>
    ),
    'image-whole': imageOptions,
    'image-pages': imageOptions,
  };

  const docxGroups = useMemo(() => groupDocxIssues(docxIssues), [docxIssues]);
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
      .preflight(selectedFormat, doc, {allowRemoteAssets: selection.allowRemoteAssets, resources})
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
  }, [isOpen, doc, service, selectedFormat, selection.allowRemoteAssets]);

  useEffect(() => {
    if (!isOpen || service.busy) return;
    let cancelled = false;
    setPageCount(undefined);
    service
      .countPages?.(doc, {mathMode, allowRemoteAssets: selection.allowRemoteAssets, resources})
      .then((count) => {
        if (!cancelled) setPageCount(count);
      })
      .catch(() => {
        /* 数不出来时不禁用 ⇒⇒ 导出层会拒并说明 ✓ */
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, doc, service, mathMode, selection.allowRemoteAssets]);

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
    if (reviewing) window.document.getElementById('export-docx-consent')?.focus();
  }, [reviewing]);

  if (!isOpen) return null;

  const handleExport = async () => {
    if (reviewing) {
      if (allowSourceFallback && !docxBlocked) finishReview(true);
      return;
    }
    const call = openPageCall('page_export', {exportFormat: selectedFormat});
    call.started();
    const preconsented = resolvePreconsentedDocxKey({
      format: selectedFormat,
      allowSourceFallback,
      issues: docxIssues,
    });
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
    const blockedFormatReason = exportFormatBlockReason(selectedFormat, resolved.choice);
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
      className="w-full max-w-lg max-h-[90dvh] border-neutral-700/80 overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/40">
        <div className="flex items-center justify-end gap-2.5">
          <div className="p-1.5 rounded-lg bg-primary-bright/10 text-primary-ink border border-primary-bright/20">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <h2 id="export-dialog-title" className="text-base font-semibold text-neutral-100">
              导出与发布文档
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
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
            className="block text-xs font-medium text-neutral-300 mb-1.5"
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
          <p id="export-suggested-name" className="mt-1.5 text-xs text-neutral-400 wrap-anywhere">
            建议文件名：{exportFile(fileName, selectedFormat).name}
          </p>
        </div>

        {/* 导出目标：**横着的一排** ✓ ⇒⇒ 一次只显示所选那一个的说明与选项 ✓ ⇒⇒ */}
        <div>
          <div className="mb-2 text-xs font-medium text-neutral-300">选择导出目标格式</div>
          <ExportTargetStrip
            choices={targetChoices.map((choice) => ({
              ...choice,
              disabled: isExporting || choice.disabled === true,
            }))}
            value={card}
            onChange={(next) => {
              setSelection((prev) => selectExportTargetCard(prev, next, pageCount));
            }}
          />
          <Card
            data-export-target-detail
            className="mt-3 min-h-[11.25rem] rounded-xl border border-neutral-800 border-t-[0.125rem] border-t-primary bg-neutral-950/40 p-4 text-neutral-100 ring-0"
          >
            <CardHeader>
              <CardTitle className="text-[0.9375rem] font-semibold text-neutral-100">
                {selectedFull}
              </CardTitle>
              <CardDescription className="text-[0.8125rem] leading-relaxed text-neutral-400">
                {description}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <p className="text-xs leading-relaxed text-neutral-300">
                <span className="text-neutral-500">产物：</span>
                {product}
              </p>
              {targetOptions[selection.target] ? targetOptions[selection.target] : null}
              {selectedFormat === 'docx' && docxIssues.length > 0 && (
                <section
                  className="text-xs text-amber-200 space-y-3"
                  aria-label="DOCX 兼容性提示"
                  aria-live="polite"
                >
                  <ul className="space-y-1">
                    {docxGroups.map((group, index) => (
                      <li key={index}>
                        {group.adaptation === 'unsupported' ? '不支持：' : ''}
                        {group.summary}
                      </li>
                    ))}
                  </ul>
                  {docxBlocked && (
                    <p role="alert">
                      存在不支持的内容，请修改后再导出；勾选降级确认不会绕过此限制。
                    </p>
                  )}
                  <details>
                    <summary className="cursor-pointer underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary-ink">
                      查看兼容性详情（{docxIssues.length}项）
                    </summary>
                    <ul className="mt-3 space-y-1 wrap-anywhere">
                      {docxIssues.map((issue, index) => (
                        <li key={index}>
                          {issue.nodeId}：{issue.message}
                          {issue.detail && (
                            <span className="ml-1 opacity-70">（{issue.detail}）</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                  {!docxBlocked && (
                    <label className="flex items-start gap-2">
                      <input
                        id="export-docx-consent"
                        type="checkbox"
                        className="mt-0.5 shrink-0"
                        checked={allowSourceFallback}
                        disabled={isExporting && !reviewing}
                        onChange={(event) => setAllowSourceFallback(event.target.checked)}
                      />
                      接受图片静态化及语义重排
                    </label>
                  )}
                </section>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Footer Actions —— 勾选框按习惯在下面 ✓ */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-6 py-4 border-t border-neutral-800 bg-neutral-950/40">
        <label className="flex items-center gap-2 text-xs text-neutral-400">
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
              !canSubmitExport({
                reviewing,
                isExporting,
                format: selectedFormat,
                docxIssues,
                allowSourceFallback,
              })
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

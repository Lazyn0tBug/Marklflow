import {createPortal} from 'react-dom';
import {webExportService} from '../../core/platform/web/exportService';
import {nativeExportService} from '../../core/platform/tauri/exportService';
import {resolveExportRoot, type ExportRootChoice} from '../../core/platform/exportRoot';
import {IMAGE_WHOLE_PAGE_LIMIT} from '../../core/export/imageCapture';
import type {ExportFormat, ExportService} from '../../application/exports/exportService';
import {exportFile} from '../../application/exports/exportFile';
import {groupDocxIssues, type OutputIssue} from '../../core/export/outputCapabilities';
import {reportAsync, reportFailure} from '../../core/platform/failures';
import {openPageCall} from '../../core/platform/callSpan';
/**
 * MarkFlow (墨流) 导出控制中心
 * 依据设计方案第 8 章与 4.5.4 节实现
 *
 * **模型：导出对话框** ✓ ⇒⇒
 *
 * **实体**：目标（那一组单选 ✓）⇒ ⇒ 说明（选中那个的 ✓）⇒ ⇒ 选项（选中那个自己的 ✓）⇒ ⇒ 产物 ✓ ⇒⇒
 * **关系**：目标 + 选项 ⇒ ⇒ **一处**映射出产物 ✓ ⇒ ⇒ 六个目标 ⇒ ⇒ 十支产物 ✓ ⇒⇒
 * **不变量**：**一次只显示一套说明与选项** ✓；**每个目标各记各的**选项状态 ✓；两个图片目标**各记各的**格式 ✓（`INV-IMG-8` ✓）⇒⇒
 * **边界**：不生成字节 ✓ ⇒ ⇒ 不保存 ✓ ⇒ ⇒ ⇒⇒
 * **出处**：设计 §4.5.4 ✓ ⇒ ⇒ ⇒⇒
 */

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {X, Download, FileCode, FileText, FileType, Globe, Image, Images} from 'lucide-react';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '../controls/card';
import {ExportTargetStrip, type ExportTargetChoice} from './ExportTargetStrip';
import {DocumentRecord} from '../../core/model/document';
import {
  diagnostic,
  diagnosticTrace,
  resetDiagnosticTrace,
} from '../../core/platform/web/diagnostics';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: DocumentRecord;
  mathMode: 'mathml' | 'svg';
  onNotice?: (notice: ExportNotice) => void;
  messageRegionId?: string;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

/** The outcome of one export, reported outside the dialog so a system window cannot hide it. */
export interface ExportNotice {
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

/**
 * **PNG / AVIF 二选一** ✓ ⇒⇒ **radio**（不是 checkbox ✓）⇒⇒ 二选一与"带不带"是
 * 两类控件 ✓ ⇒⇒ 各自只管自己那个目标 ✓ ⇒⇒ ⇒⇒
 *
 * **排成一行** ✓ ⇒⇒ **只有一行** ✓ ⇒⇒ ⇒⇒
 * ⇒⇒ 两种格式的取舍写在**上面的说明里** ✓ ⇒⇒ 不在这里占第二行 ✓ ⇒⇒ ⇒⇒
 */
function ImageCodecChoice(props: {
  codec: ImageCodec;
  name: string;
  /** **这个单选组属于哪个目标** ✓ ⇒⇒ 无障碍名要**带上它** ✓ ⇒⇒ ⇒⇒ */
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

export type {ExportFormat} from '../../application/exports/exportService';
import {
  resolveFormat,
  type ExportTarget,
  type ImageCodec,
} from '../../application/exports/exportFile';

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  document: doc,
  mathMode,
  onNotice,
  messageRegionId,
  returnFocusRef,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null),
    closeRef = useRef(onClose);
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
    // 确认的答复只有这一条路 ✓ ⇒ ⇒ 记在这里就够还原"谁答复了什么" ✓。
    if (resolve) diagnostic('export-dialog', 'review-answered', accepted ? 'accepted' : 'refused');
    resolve?.(accepted);
  };
  closeRef.current = () => {
    reviewDismissed.current = true;
    finishReview(false);
    onClose();
  };
  // **目标是一组** ✓ ⇒ ⇒ 组内的差别由**该组自己的开关**决定 ✓ ⇒ ⇒
  // 六个目标收成**一组单选** ✓ ⇒ ⇒ 导出页不会随新产物一路变长 ✓ ⇒⇒
  const [target, setTarget] = useState<ExportTarget>('html');
  // **HTML 组的开关** ✓：带源载荷 ⇒ ⇒ 可再编辑、可恢复原始 Markdown ✓ ⇒⇒
  // 默认**带上** ✓ ⇒ ⇒ 与合并前的默认（可编辑 HTML ✓）一致 ✓ ⇒ ⇒ 行为不变 ✓ ⇒⇒
  const [includeSourcePayload, setIncludeSourcePayload] = useState(true);
  // **Markdown 组的开关** ✓：连资源一起打包 ⇒ ⇒ .zip ✓ ⇒⇒
  const [includeAssets, setIncludeAssets] = useState(false);
  // **图片的编码格式** ✓ ⇒⇒ 二选一 ⇒⇒ PNG / AVIF ✓ ⇒⇒
  // **两个目标各记各的** ⇒⇒ 互不影响 ⇒⇒ 默认都是 PNG ⇒⇒（`INV-IMG-8` ✓）⇒⇒
  const [imageCodecWhole, setImageCodecWhole] = useState<ImageCodec>('png');
  const [imageCodecPages, setImageCodecPages] = useState<ImageCodec>('png');
  // **这份文档有几页** ✓ ⇒⇒ 超五页时**提前禁用**那个目标 ✓ ⇒⇒ ⇒⇒
  const [pageCount, setPageCount] = useState<number | undefined>(undefined);
  const wholeTooLong = pageCount !== undefined && pageCount > IMAGE_WHOLE_PAGE_LIMIT;
  // **具体产物由目标与开关推出** ✓ ⇒⇒ 映射只有一处 ✓（exportFile.resolveFormat ✓）⇒⇒
  // **格式取当前那个目标的** ⇒⇒ 各目标各的 ⇒⇒ ⇒⇒
  const selectedFormat = resolveFormat({
    target,
    includeSourcePayload,
    includeAssets,
    imageCodec: target === 'image-pages' ? imageCodecPages : imageCodecWhole,
  });
  const [allowRemoteAssets, setAllowRemoteAssets] = useState(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  /**
   * **六个导出目标** ✓ ⇒ ⇒ 加一个目标 ⇒ ⇒ 下面这三处各加一条 ✓ ⇒ ⇒ 不用改排布 ✓ ⇒ ⇒ ⇒⇒
   * **卡上只有短名** ✓ ⇒ ⇒ 全名在下面那张详情卡里 ✓ ⇒ ⇒ ⇒⇒
   */
  const targetChoices = useMemo<readonly ExportTargetChoice[]>(
    () => [
      {id: 'html', short: 'HTML 网页', full: 'HTML 网页', icon: Globe, badge: '推荐'},
      {
        id: 'pdf',
        short: 'PDF 文档',
        full: `PDF 文档（${doc.theme.paperSize}）`,
        icon: FileText,
      },
      {id: 'docx', short: 'Word 文档', full: 'Word 原生文档 (.docx)', icon: FileType},
      {id: 'markdown', short: 'Markdown 源', full: 'Markdown 源', icon: FileCode},
      {
        id: 'image-whole',
        short: '导出图',
        full: '导出图（整篇一张）',
        icon: Image,
        disabled: wholeTooLong,
      },
      {
        id: 'image-pages',
        short: '导出分页图',
        full: '导出分页图（每页一张）',
        icon: Images,
      },
    ],
    [doc.theme.paperSize, wholeTooLong],
  );
  /** **眼下选中的那个** ✓ ⇒ ⇒ 下面那张详情卡讲的是它 ✓ ⇒ ⇒ ⇒⇒ */
  const selectedChoice = useMemo(
    () => targetChoices.find((choice) => choice.id === target) ?? targetChoices[0]!,
    [targetChoices, target],
  );
  /**
   * **每个目标的说明** ✓ ⇒ ⇒ **按目标查** ⇒ ⇒ 不是一条链子 ✓ ⇒⇒ ⇒⇒
   * ⇒⇒ 加一个目标 ⇒⇒ 这里加一条 ✓ ⇒⇒ ⇒⇒
   */
  const targetDescription: Record<ExportTarget, string> = {
    html: '独立自包含排版网页。带源载荷时可再编辑、可恢复原始 Markdown；不带则更轻便，适合公开发布。',
    pdf: `使用 ${doc.theme.paperSize} 排版，保留可选取、可检索的正文。文件名由系统保存窗口最终确定。`,
    docx: '生成真正 OpenXML 格式，原生标题、段落、列表与表格映射为原生对象；公式在结构可表达时输出为原生公式，Word/WPS 的显示效果需另行验证。',
    markdown:
      '导出源文。勾选后受支持的图片引用改为包内相对路径，并附资源清单；不勾选则只导出源文。',
    'image-whole': '与打印同一份分页结果，逐页截取后合成一张。整篇限五页，超过请改用分页图。',
    'image-pages': '与打印同一份分页结果，逐页截图后打包成 ZIP，内含 名称_页号.扩展名。',
  };
  /**
   * **每个目标产出的东西** ✓ ⇒ ⇒ **按目标查** ✓ ⇒ ⇒ 一句话说清**落盘的是什么** ✓ ⇒⇒ ⇒⇒
   * ⇒⇒ 加一个目标 ⇒⇒ 这里加一条 ✓ ⇒⇒ ⇒⇒
   */
  const targetProduct: Record<ExportTarget, string> = {
    html: '一个自包含的 .html 文件',
    pdf: `一个按 ${doc.theme.paperSize} 排版的 .pdf 文件，正文可选可检索`,
    docx: '一个真正的 OpenXML .docx 文件，标题、段落、列表与表格都是原生对象',
    markdown: '一个 .md 源文（勾选打包则是含资源清单的 .zip）',
    'image-whole': '一张把整篇合成的图，格式由下面的选择定',
    'image-pages': '一个 .zip 包，内含每页一张图，格式由下面的选择定',
  };
  /**
   * **每个目标自己的选项** ✓ ⇒ ⇒ **按目标查** ✓ ⇒ ⇒ 没有选项的目标**没有这一项** ✓ ⇒⇒ ⇒⇒
   */
  const targetOptions: Record<ExportTarget, React.ReactNode> = {
    html: (
      <label className="flex items-center gap-2 text-xs text-neutral-400">
        <input
          type="checkbox"
          disabled={isExporting}
          checked={includeSourcePayload}
          onChange={(event) => setIncludeSourcePayload(event.target.checked)}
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
          checked={includeAssets}
          onChange={(event) => setIncludeAssets(event.target.checked)}
        />
        <span>连图片与资源一起打包（.zip）</span>
      </label>
    ),
    'image-whole': (
      <ImageCodecChoice
        codec={imageCodecWhole}
        name="export-image-codec-whole"
        groupLabel="导出图 的图片格式"
        disabled={isExporting || wholeTooLong}
        onChange={setImageCodecWhole}
      />
    ),
    'image-pages': (
      <ImageCodecChoice
        codec={imageCodecPages}
        name="export-image-codec-pages"
        groupLabel="导出分页图 的图片格式"
        disabled={isExporting}
        onChange={setImageCodecPages}
      />
    ),
  };
  const [fileName, setFileName] = useState<string>(doc.meta.title || 'MarkFlow-Document');
  const [allowSourceFallback, setAllowSourceFallback] = useState(false);
  // 导出服务：**启动时定下走哪个根** ✓（配置说了算 ✓）。
  const [service, setService] = useState<ExportService>(webExportService);
  const [root, setRoot] = useState<ExportRootChoice>({root: 'web', nativePdfAvailable: false});
  // 根的解析结果也留一份**可等**的 ✓：导出时必须用**解析出来的那一个** ✓ ——
  // 否则解析还没回来就点导出的话 ✓，会悄悄走 Web 根 ✓（那正是"不许回落"要防的 ✓）。
  const rootPromise = useRef<Promise<{choice: ExportRootChoice; service: ExportService}>>(
    Promise.resolve({choice: {root: 'web', nativePdfAvailable: false}, service: webExportService}),
  );

  const docxGroups = useMemo(() => groupDocxIssues(docxIssues), [docxIssues]);
  const docxBlocked = docxIssues.some((issue) => issue.adaptation === 'unsupported');
  useEffect(() => {
    let cancelled = false;
    rootPromise.current = resolveExportRoot().then((choice) => ({
      choice,
      service: choice.root === 'native' ? nativeExportService : webExportService,
    }));
    reportAsync(
      'export-failed',
      rootPromise.current.then((resolved) => {
        if (cancelled) return;
        setRoot(resolved.choice);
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
    if (!isOpen || service.busy) return;
    // **数页数** ✓ ⇒⇒ 超五页时**提前禁用**整篇那张图卡 ✓ ⇒⇒ ⇒⇒
    // 数页要先把文档冻结并分页 ⇒⇒ 是异步的 ⇒⇒ 因此先按"未知"处理 ⇒⇒
    // ⇒⇒ 未知期间那张卡**不禁用** ⇒⇒ 导出层仍会拒（不静默截断 ✓）⇒⇒ ⇒⇒
    let cancelled = false;
    setPageCount(undefined);
    service
      // **冻结条件与导出那一次一样** ✓ ⇒⇒ 页数才是同一个页数 ✓ ⇒⇒ ⇒⇒
      .countPages?.(doc, {mathMode, allowRemoteAssets})
      .then((count) => {
        if (!cancelled) setPageCount(count);
      })
      .catch(() => {
        /* 数不出来时不禁用 ⇒⇒ 导出层会拒并说明 ✓ */
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, doc, service, mathMode, allowRemoteAssets]);
  useEffect(() => {
    if (isOpen && !service.busy) {
      setFileName(doc.meta.title || 'MarkFlow-Document');
      setAllowSourceFallback(false);
      setAllowRemoteAssets(false);
      setDocxIssues([]);
    }
  }, [isOpen, doc.id, service]);
  useEffect(() => {
    if (!isOpen) {
      reviewDismissed.current = true;
      // 关掉时确认正等着答复 ⇒ ⇒ 记一笔 ✓（偶发的那条竞态就靠它还原 ✓）。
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
      // 卸载时确认正等着答复 ⇒ ⇒ 记一笔 ✓：它与"关闭"是**两条不同的路径** ✓，
      // 偶发的那条竞态正出在这两者之间 ✓。
      if (reviewResolver.current) diagnostic('export-dialog', 'unmounted-with-review-pending');
      reviewResolver.current?.(false);
      reviewResolver.current = null;
    };
  }, []);
  useEffect(() => {
    if (reviewing)
      dialogRef.current?.querySelector<HTMLInputElement>('#export-docx-consent')?.focus();
  }, [reviewing]);
  useEffect(() => {
    if (!isOpen) return;
    const panel = dialogRef.current;
    const previous = window.document.activeElement;
    if (!panel) return;
    const region = messageRegionId ? window.document.getElementById(messageRegionId) : null;
    const selector = 'button:not(:disabled),input:not(:disabled),a[href],summary,[tabindex="0"]';
    const controls = (root: Element) =>
      Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
        (item) =>
          item.tabIndex >= 0 && item.getClientRects().length > 0 && !item.closest('[inert]'),
      );
    let lastPanelFocus = panel.querySelector<HTMLElement>('#export-file-name');
    const returnToPanel = () => {
      const target =
        lastPanelFocus?.isConnected && !lastPanelFocus.matches(':disabled')
          ? lastPanelFocus
          : controls(panel)[0];
      target?.focus();
    };
    returnToPanel();
    const focusin = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (panel.contains(target)) lastPanelFocus = target;
      else if (!region?.contains(target) || (target === region && controls(region).length === 0))
        returnToPanel();
    };
    const keydown = (event: KeyboardEvent) => {
      const active = window.document.activeElement;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        // Leaving the message island must not cancel the export dialog or acknowledge an error.
        if (region?.contains(active)) returnToPanel();
        else closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...controls(panel), ...(region ? controls(region) : [])];
      if (!items.length) return;
      event.preventDefault();
      const index = items.findIndex((item) => item === active);
      const next =
        index < 0
          ? event.shiftKey
            ? items.length - 1
            : 0
          : (index + (event.shiftKey ? -1 : 1) + items.length) % items.length;
      items[next]?.focus();
    };
    window.document.addEventListener('keydown', keydown, true);
    window.document.addEventListener('focusin', focusin, true);
    return () => {
      window.document.removeEventListener('keydown', keydown, true);
      window.document.removeEventListener('focusin', focusin, true);
      const target = returnFocusRef?.current ?? previous;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    };
  }, [isOpen, messageRegionId, returnFocusRef]);
  if (!isOpen) return null;

  const handleExport = async () => {
    if (reviewing) {
      if (allowSourceFallback && !docxBlocked) finishReview(true);
      return;
    }
    // **这次导出在日志里是一个调用** ✓ ⇒⇒ 开一个 span ✓ ⇒⇒
    // ⇒⇒ 失败带上同一个关联 id ⇒⇒ **落在同一个 span 里** ✓ ⇒⇒
    // ⇒⇒ 日志于是能看出"这次导出里出的事" ✓ ⇒⇒（基座 §5.2 ✓）⇒⇒ ⇒⇒
    // ⇒⇒ **早退也要有这次调用** ✓ ⇒⇒ 否则那几条最该被看见的失败会挂在 run 根上 ✓ ⇒⇒ ⇒⇒
    // **这次调用的行为事实** ✓ ⇒⇒ 产物名 ✓ ⇒⇒ 进日志 ✓ ⇒⇒
    // ⇒⇒ 日志于是能答出"这次导出做了什么" ✓ ⇒⇒ 不只是"哪次调用" ✓ ⇒⇒ ⇒⇒
    // ⇒⇒ **产物就是这一列真正落盘的那一件** ✓ ⇒⇒ 目标与编码都已含在里面 ✓ ⇒⇒ ⇒⇒
    const call = openPageCall('page_export', {exportFormat: selectedFormat});
    call.started();
    // **先等根解析完** ✓：用解析出来的那一个 ✓ —— 不拿"还没定"的那份去导出 ✓ ✓。
    // **解析失败 ⇒ ⇒ 这一步自己兜住** ✓ ⇒ ⇒ 不会变成一次未处理的拒绝 ✓ ⇒ ⇒
    // 日志里因此有类别与定位 ✓ ⇒ ⇒ 不会只剩一句"出了个拒绝" ✓。
    const resolved = await rootPromise.current.catch((error) => {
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
      // **忙不是用户取消** ✓ ⇒ ⇒ 是被挡住（稍后能再试 ✓）⇒ ⇒ ⇒⇒
      call.finished('blocked');
      return;
    }
    // 选了原生而平台没有静默 PDF：**明说不做** ✓（不回落 ✓ —— 回落就是降级 ✓）。
    if (
      selectedFormat === 'print-pdf' &&
      resolved.choice.root === 'native' &&
      !resolved.choice.nativePdfAvailable
    ) {
      onNotice?.({
        message: resolved.choice.blockedReason ?? '此平台不支持静默 PDF 打印',
        tone: 'error',
      });
      call.finished('blocked');
      return;
    }
    reviewDismissed.current = false;
    setIsExporting(true);
    setDocxIssues([]);
    // 每次尝试从空轨迹开始 ✓ ⇒ ⇒ 失败时看到的是**这一次的**时间线 ✓。
    resetDiagnosticTrace();
    diagnostic('export-dialog', 'run-started', selectedFormat);
    try {
      const result = await chosen.run(
        {document: doc, format: selectedFormat, fileName, mathMode, allowRemoteAssets},
        {
          confirmDocx: (issues) => {
            if (!openRef.current || reviewDismissed.current) {
              // 弹窗已经不在（或这次确认已被驳回）⇒ ⇒ 直接答复否 ✓
              // ⇒ ⇒ 这一支**不问用户** ✓ ⇒ ⇒ 但记一笔 ✓：竞态就出在这里 ✓。
              diagnostic('export-dialog', 'review-skipped', issues.length);
              return Promise.resolve(false);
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
      // 这次运行的结果 ✓ ⇒ ⇒ 与上面的顺序一起，就是那条竞态的完整时间线 ✓。
      // 结束时**服务是否还忙** ✓ ⇒ ⇒ 那条偶发红断言的就是它 ✓ ⇒ ⇒ 一起记下来 ✓。
      diagnostic(
        'export-dialog',
        'run-finished',
        result.status + '/' + (chosen.busy ? 'busy' : 'idle'),
      );
      if (result.status !== 'busy' && result.issues) setDocxIssues(result.issues);
      // The print dialog and the save picker are system windows: the outcome is reported outside this dialog.
      // 失败 ⇒ **带机器码走那个出口** ✓ ⇒ ⇒ 通知、日志、控制台一次到位 ✓ ⇒ ⇒ 原文不进用户面 ✓。
      // 诊断轨迹附在报告的 detail 里 ✓ ⇒ ⇒ 出问题时日志里就有那段时间线 ✓
      // ⇒ ⇒ 不必再复现一遍 ✓（这条竞态偶发才难复现 ✓）。
      const trace = diagnosticTrace();
      if (result.status === 'failed')
        await reportFailure({
          category: 'export-failed',
          message: result.message,
          detail: result.message + '\n' + trace,
          ...(call.callId === undefined ? {} : {callId: call.callId}),
        });
      else if (result.status === 'blocked')
        await reportFailure({
          // **更细的那个码** ✓ ⇒⇒ 两种"被挡住"在日志里分得开 ✓ ⇒⇒ ⇒⇒
          category: result.category ?? 'export-blocked',
          message: result.message,
          detail: result.message + '\n' + trace,
          tone: 'warning',
          ...(call.callId === undefined ? {} : {callId: call.callId}),
        });
      else if (result.status !== 'busy')
        onNotice?.({
          message: result.message,
          tone: result.status === 'completed' ? 'success' : 'info',
        });
      // **这次调用结束了** ✓ ⇒⇒ 日志里于是有了"开始/结果"这一对 ✓ ⇒⇒ ⇒⇒
      // **被挡住不是出错** ✓ ⇒⇒ 用户改条件就能再试 ✓ ⇒⇒ ⇒⇒
      call.finished(
        result.status === 'completed'
          ? 'ok'
          : result.status === 'cancelled'
            ? 'cancelled'
            : result.status === 'blocked'
              ? 'blocked'
              : 'error',
      );
    } catch (err) {
      // **不再弹窗，也不再把原文给用户** ✓ ⇒ ⇒ 原文只进控制台 ✓ ⇒ ⇒ 用户看一句可行动的话 ✓。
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

  return createPortal(
    <div
      data-export-overlay
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 no-print animate-in fade-in duration-200"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-owns={messageRegionId}
        aria-labelledby="export-dialog-title"
        className="w-full max-w-lg max-h-[90dvh] rounded-xl bg-neutral-900 border border-neutral-700/80 shadow-2xl text-neutral-100 overflow-hidden flex flex-col"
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
          <button
            onClick={() => closeRef.current()}
            aria-label="关闭导出窗口"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 overflow-y-auto min-h-0">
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
                <p role="alert">存在不支持的内容，请修改后再导出；勾选降级确认不会绕过此限制。</p>
              )}
              <details>
                <summary className="cursor-pointer underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary-ink">
                  查看兼容性详情（{docxIssues.length}项）
                </summary>
                <ul className="mt-3 space-y-1 wrap-anywhere">
                  {docxIssues.map((issue, index) => (
                    <li key={index}>
                      {issue.nodeId}：{issue.message}
                      {issue.detail && <span className="ml-1 opacity-70">（{issue.detail}）</span>}
                    </li>
                  ))}
                </ul>
              </details>
              {reviewing && !docxBlocked && (
                <label className="flex items-start gap-2">
                  <input
                    id="export-docx-consent"
                    type="checkbox"
                    className="mt-0.5 shrink-0"
                    checked={allowSourceFallback}
                    onChange={(event) => setAllowSourceFallback(event.target.checked)}
                  />
                  接受图片静态化及语义重排
                </label>
              )}
            </section>
          )}
          {/* File Name */}
          <div>
            <label
              htmlFor="export-file-name"
              className="block text-xs font-medium text-neutral-300 mb-1.5"
            >
              导出文件名称
            </label>
            <input
              id="export-file-name"
              aria-describedby="export-suggested-name"
              disabled={isExporting}
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-700/80 text-sm text-neutral-100 focus:outline-none focus:border-primary-bright transition-colors"
              placeholder="输入文件名..."
            />
            <p id="export-suggested-name" className="mt-1.5 text-xs text-neutral-400 wrap-anywhere">
              建议文件名：{exportFile(fileName, selectedFormat).name}
            </p>
          </div>

          {/* 导出目标：**横着的一排** ✓ ⇒ ⇒ 一次只显示所选那一个的说明与选项 ✓ ⇒ ⇒ ⇒⇒ */}
          <div>
            <div className="mb-2 text-xs font-medium text-neutral-300">选择导出目标格式</div>
            <ExportTargetStrip
              choices={targetChoices.map((choice) => ({
                ...choice,
                disabled: isExporting || choice.disabled === true,
              }))}
              value={target}
              onChange={setTarget}
            />
            {/* **禁用的理由** ✓ ⇒⇒ 那个目标**选不中** ⇒⇒ 它的详情区**看不到** ⇒⇒ ⇒⇒
                ⇒⇒ 理由写在**看得见的地方** ⇒⇒ 才是理由 ✓ ⇒⇒ ⇒⇒ */}
            {wholeTooLong ? (
              <p className="mt-2 text-[0.625rem] text-amber-300/90">
                导出图（整篇一张）用不了：整篇一张限 {IMAGE_WHOLE_PAGE_LIMIT} 页（本文 {pageCount}{' '}
                页），请改用导出分页图。
              </p>
            ) : null}
            {/* **说明与选项** ✓ ⇒ ⇒ 那是**刚选中的那一个的展开** ✓ ⇒ ⇒ ⇒⇒
                ⇒⇒ **全名、说明、选项都在这张卡里** ✓ ⇒⇒ 轨上只有短名 ✓ ⇒⇒ ⇒⇒
                ⇒⇒ 卡是**定高**的 ⇒⇒ 换目标时下面的东西不跳 ✓ ⇒⇒ ⇒⇒ */}
            <Card
              data-export-target-detail
              className="mt-3 min-h-[11.25rem] rounded-xl border border-neutral-800 border-t-[0.125rem] border-t-primary bg-neutral-950/40 p-4 text-neutral-100 ring-0"
            >
              <CardHeader>
                <CardTitle className="text-[0.9375rem] font-semibold text-neutral-100">
                  {selectedChoice.full}
                </CardTitle>
                <CardDescription className="text-[0.8125rem] leading-relaxed text-neutral-400">
                  {targetDescription[target]}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {/* **产物是什么** ✓ ⇒ ⇒ 一句话说清**落盘的是什么** ✓ ⇒ ⇒ ⇒⇒ */}
                <p className="text-xs leading-relaxed text-neutral-300">
                  <span className="text-neutral-500">产物：</span>
                  {targetProduct[target]}
                </p>
                {/* **没有选项的目标** ⇒⇒ 不留空位 ✓ ⇒⇒ ⇒⇒ */}
                {targetOptions[target] ? targetOptions[target] : null}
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
              checked={allowRemoteAssets}
              onChange={(e) => setAllowRemoteAssets(e.target.checked)}
            />
            允许联网收集文档外部图片（受 CORS 限制）
          </label>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => closeRef.current()}
              className="shrink-0 whitespace-nowrap px-4 py-2 rounded-lg text-xs font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors"
            >
              关闭
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={
                reviewing
                  ? docxBlocked || !allowSourceFallback
                  : isExporting || (selectedFormat === 'docx' && docxBlocked)
              }
              className="flex items-center whitespace-nowrap gap-1.5 px-5 py-2 rounded-lg text-xs font-medium bg-primary hover:bg-primary-bright text-white transition-colors disabled:opacity-50 shadow-md shadow-primary-surface-deep/30"
            >
              <Download className="w-4 h-4" />
              {reviewing ? '确认并导出' : isExporting ? '正在生成...' : '立即导出并保存'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    window.document.body,
  );
};

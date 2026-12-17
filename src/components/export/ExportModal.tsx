import {webExportService} from '@/src/platform/web/exportService';
import {nativeExportService} from '@/src/platform/tauri/exportService';
import {resolveExportRoot, type ExportRootChoice} from '@/src/platform/exportRoot';
import {
  IMAGE_WHOLE_PAGE_LIMIT,
  groupDocxIssues,
  type OutputIssue,
  type ResourceSet,
} from '@marklflow/engine';
import type {ExportService} from '../../application/exports/exportService';
import {exportFile} from '../../application/exports/exportFile';

import {documentTitle} from '@marklflow/engine/parse';
import {DocumentRecord} from '@marklflow/engine/model';

import {reportAsync, reportFailure} from '@/src/platform/failures';
import {openPageCall} from '@/src/platform/callSpan';
/**
 * MarkFlow (墨流) 导出控制中心
 * 依据设计方案第 8 章与 4.5.4 节实现
 *
 * **模型：导出对话框** ✓ ⇒⇒
 *
 * **实体**：目标（那一组单选 ✓）⇒⇒ 说明（选中那个的 ✓）⇒⇒ 选项（选中那个自己的 ✓）⇒⇒ 产物 ✓ ⇒⇒
 * **关系**：目标 + 选项 ⇒⇒ **一处**映射出产物 ✓ ⇒⇒ 五张卡 ⇒⇒ 十支产物 ✓（导出图一张卡两个范围 ✓，2026-12-17 合并 ✓）⇒⇒
 * **不变量**：**一次只显示一套说明与选项** ✓；**每个目标各记各的**选项状态 ✓；导出图**一份格式选择管两个范围** ✓（`INV-IMG-8` 2026-12-17 修订 ✓）⇒⇒
 * **边界**：不生成字节 ✓ ⇒⇒ 不保存 ✓ ⇒⇒
 * **出处**：设计 §4.5.4 ✓ ⇒⇒
 */

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {X, Download, FileCode, FileText, FileType, Globe, Image} from 'lucide-react';
import {Button} from '../controls/Button';
import {Input} from '../controls/Input';
import {DialogShell} from '../controls/Dialog';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '../controls/card';
import {ExportTargetStrip, type ExportTargetChoice} from './ExportTargetStrip';

import {diagnostic, diagnosticTrace, resetDiagnosticTrace} from '@/src/platform/web/diagnostics';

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
 *
 * **超限灰的是选项、不是整张卡** ✓：整篇一张限 5 页（`INV-IMG-2` ✓）⇒⇒ 理由写在选项旁 ⇒⇒
 * 可用的替代（每页一张 ✓）就在隔壁一眼可见 ⇒⇒ 不再有"整卡变灰像坏了"的读法（2026-12-17 实单 ✓）。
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

/**
 * **一组降级项的指纹** ⇒⇒ 预告的那一组与导出时那一组是不是同一组 ⇒⇒ 靠它判 ⇒⇒⇒④
 * ⇒⇒ 同一组 ⇒⇒ 选格式时给的同意就还作数 ⇒⇒ 不再问第二次 ⇒⇒⇒④
 * ⇒⇒ 不是同一组（文档在这之间变了）⇒⇒ 照旧问 ⇒⇒ 同意不跨到另一组上 ⇒⇒⇒④
 */
function docxIssueKey(issues: readonly OutputIssue[]): string {
  return issues
    .map((issue) =>
      [issue.nodeId, issue.adaptation, issue.message, issue.detail ?? ''].join('\u0000'),
    )
    .join('\u0001');
}

export type {ExportFormat} from '../../application/exports/exportService';
import {
  resolveFormat,
  type ExportTarget,
  type ImageCodec,
  type ImageScope,
} from '../../application/exports/exportFile';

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
  // **目标是一组** ✓ ⇒⇒ 组内的差别由**该组自己的开关**决定 ✓ ⇒⇒
  // 五张卡收成**一组单选** ✓ ⇒⇒ 导出页不会随新产物一路变长 ✓ ⇒⇒
  const [target, setTarget] = useState<ExportTarget>('html');
  // **HTML 组的开关** ✓：带源载荷 ⇒⇒ 可再编辑、可恢复原始 Markdown ✓ ⇒⇒
  // 默认**带上** ✓ ⇒⇒ 与合并前的默认（可编辑 HTML ✓）一致 ✓ ⇒⇒ 行为不变 ✓ ⇒⇒
  const [includeSourcePayload, setIncludeSourcePayload] = useState(true);
  // **Markdown 组的开关** ✓：连资源一起打包 ⇒⇒ .zip ✓ ⇒⇒
  const [includeAssets, setIncludeAssets] = useState(false);
  // **图片的编码格式** ✓ ⇒⇒ 二选一 ⇒⇒ PNG / AVIF ✓ ⇒⇒
  // **一份选择管整个图目标** ✓（2026-12-17 合并修订 `INV-IMG-8` ✓）：整篇一张与每页一张
  // 并成一张卡后，格式不再各记各的 ⇒⇒ 选了 PNG 就两种范围都是 PNG ✓（符合直觉 ✓）。
  const [imageCodec, setImageCodec] = useState<ImageCodec>('png');
  // **导出图的范围** ✓（2026-12-17 合并 ✓）：整篇一张 / 每页一张 ⇒⇒ 目标下的第二级选项 ✓。
  // 默认**每页一张** ⇒⇒ 恒可用（整篇一张限 5 页 ✓）⇒⇒ 不做"页数变了自动切"的动态戏法 ✓。
  const [imageScope, setImageScope] = useState<ImageScope>('pages');
  // **这份文档有几页** ✓ ⇒⇒ 超五页时**提前禁用**“整篇一张”那个范围选项 ✓（2026-12-17 合并后 ⇒⇒ 不再禁整卡 ✓）⇒⇒
  const [pageCount, setPageCount] = useState<number | undefined>(undefined);
  const wholeTooLong = pageCount !== undefined && pageCount > IMAGE_WHOLE_PAGE_LIMIT;
  /**
   * **整篇一张为什么用不了** ⇒⇒ 一句话 ⇒⇒ 用在范围选项旁（2026-12-17 合并后唯一一处 ✓）⇒⇒⇒④
   * ⇒⇒ **不再挂在轨外面** ⇒⇒ 那里与选中的是哪个目标无关 ⇒⇒ 选 PDF/Word 时也挂着 ⇒⇒⇒④
   * ⇒⇒ 设计 §4.5.4「一次只显示所选那一个的说明与选项」⇒⇒⇒④
   * ⇒⇒ 出处：`docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` §3 ⇒⇒⇒④
   */
  const wholeLimitNote = wholeTooLong
    ? `导出图（整篇一张）用不了：整篇一张限 ${IMAGE_WHOLE_PAGE_LIMIT} 页（本文 ${pageCount} 页），请改用导出分页图。`
    : undefined;
  // **具体产物由目标与开关推出** ✓ ⇒⇒ 映射只有一处 ✓（exportFile.resolveFormat ✓）⇒⇒
  // **格式取当前那个目标的** ⇒⇒ 各目标各的 ⇒⇒
  /**
   * **轨上的卡键与图范围** ✓（2026-12-17 合并 ✓）：图两目标并成一张卡 ⇒⇒ `target` 仍是真正的
   * 目标（`image-whole` / `image-pages` ✓，格式链不动 ✓）⇒⇒ 卡键由它派生、范围由选项状态派生 ⇒⇒
   * **整篇一张超限时**：灰的是选项（理由在旁 ✓）⇒⇒ 生效范围落到每页一张 ⇒⇒ 选中目标跟着落 ✓。
   */
  const card = target === 'image-whole' || target === 'image-pages' ? 'image' : target;
  const scope: ImageScope = imageScope === 'whole' && wholeTooLong ? 'pages' : imageScope;
  // **文档长过了限、而整篇一张还选着** ⇒⇒ 落到每页一张：选项已灰 ⇒⇒ 选中项不能停在灰的上面 ✓。
  useEffect(() => {
    if (wholeTooLong && imageScope === 'whole') {
      setImageScope('pages');
      setTarget('image-pages');
    }
  }, [wholeTooLong, imageScope]);
  const selectedFormat = resolveFormat({
    target,
    includeSourcePayload,
    includeAssets,
    imageCodec,
  });
  const [allowRemoteAssets, setAllowRemoteAssets] = useState(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  /**
   * **六个导出目标** ✓ ⇒⇒ 加一个目标 ⇒⇒ 下面这三处各加一条 ✓ ⇒⇒ 不用改排布 ✓ ⇒⇒
   * **卡上只有短名** ✓ ⇒⇒ 全名在下面那张详情卡里 ✓ ⇒⇒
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
      // **导出图一张卡** ✓（2026-12-17 合并 ✓）：整篇一张 / 每页一张是它的两个范围选项 ✓；
      // 超限时灰的是"整篇一张"那个选项（理由在选项旁 ✓），不再是整张卡 ⇒⇒ 卡恒可选 ✓。
      {id: 'image', short: '导出图', full: '导出图', icon: Image},
    ],
    [doc.theme.paperSize],
  );
  /** **眼下选中的那张卡** ✓ ⇒⇒ 下面那张详情卡讲的是它 ✓ ⇒⇒（图目标按卡键找 ✓）。 */
  const selectedChoice = useMemo(
    () => targetChoices.find((choice) => choice.id === card) ?? targetChoices[0]!,
    [targetChoices, card],
  );
  /** **详情卡的全名** ✓ ⇒⇒ 图目标的全名带上范围（那张卡自己的展开说的是眼下选的范围 ✓）。 */
  const selectedFull =
    card === 'image'
      ? scope === 'whole'
        ? '导出图（整篇一张）'
        : '导出图（每页一张）'
      : selectedChoice.full;
  /**
   * **每个目标的说明** ✓ ⇒⇒ **按目标查** ⇒⇒ 不是一条链子 ✓ ⇒⇒
   * ⇒⇒ 加一个目标 ⇒⇒ 这里加一条 ✓ ⇒⇒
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
   * **每个目标产出的东西** ✓ ⇒⇒ **按目标查** ✓ ⇒⇒ 一句话说清**落盘的是什么** ✓ ⇒⇒
   * ⇒⇒ 加一个目标 ⇒⇒ 这里加一条 ✓ ⇒⇒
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
   * **每个目标自己的选项** ✓ ⇒⇒ **按目标查** ✓ ⇒⇒ 没有选项的目标**没有这一项** ✓ ⇒⇒
   */
  /**
   * **导出图的选项** ✓（2026-12-17 合并 ✓）：范围（整篇一张 / 每页一张 ✓）与图片格式
   * (PNG / AVIF ✓）两个二级选项 ⇒⇒ 两个图目标共用这一块（详情卡按目标索引到同一份 ✓）。
   */
  const imageOptions = (
    <div className="space-y-2">
      <ImageScopeChoice
        scope={scope}
        wholeDisabled={wholeTooLong}
        wholeReason={wholeLimitNote}
        disabled={isExporting}
        onChange={(value) => {
          setImageScope(value);
          setTarget(value === 'whole' ? 'image-whole' : 'image-pages');
        }}
      />
      <ImageCodecChoice
        codec={imageCodec}
        name="export-image-codec"
        groupLabel="导出图 的图片格式"
        disabled={isExporting}
        onChange={setImageCodec}
      />
    </div>
  );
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
    'image-whole': imageOptions,
    'image-pages': imageOptions,
  };
  const [fileName, setFileName] = useState<string>(
    () => documentTitle(doc.markdown, doc.meta.title) || 'MarkFlow-Document',
  );
  const [allowSourceFallback, setAllowSourceFallback] = useState(false);
  // 导出服务：**启动时定下走哪个根** ✓（配置说了算 ✓）。
  const [service, setService] = useState<ExportService>(webExportService);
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
    /**
     * **选中 Word 那一刻就把降级项摆出来** ⇒⇒ 提示与同意都在**选格式时**出现 ⇒⇒⇒④
     * ⇒⇒ 用户勾上同意 ⇒⇒ 第一次点导出就是最后一次 ⇒⇒⇒④
     * ⇒⇒ 出处：设计 §4.5.4；`docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` §2 路线 A ⇒⇒⇒④
     *
     * **算不出来不挡路** ⇒⇒ 导出那一次会自己查、自己报 ⇒⇒ 与数页数同一个做法 ⇒⇒⇒④
     * **预告回来之前就点了** ⇒⇒ 不挡 ⇒⇒ 落回"导出时才问"那条路 ⇒⇒ 与改之前一样 ⇒⇒ 不会更差 ⇒⇒⇒④
     */
    if (!isOpen || service.busy || selectedFormat !== 'docx') return;
    let cancelled = false;
    service
      .previewDocxIssues(doc, {allowRemoteAssets, resources})
      .then((issues) => {
        if (cancelled) return;
        diagnostic('export-dialog', 'docx-preview', issues.length);
        setDocxIssues(issues);
      })
      .catch(() => {
        /* 预告不出来 ⇒⇒ 不预告 ⇒⇒ 导出那一次会查并说明 ✓ */
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, doc, service, selectedFormat, allowRemoteAssets]);
  useEffect(() => {
    if (!isOpen || service.busy) return;
    // **数页数** ✓ ⇒⇒ 超五页时**提前禁用**整篇那张图卡 ✓ ⇒⇒
    // 数页要先把文档冻结并分页 ⇒⇒ 是异步的 ⇒⇒ 因此先按"未知"处理 ⇒⇒
    // ⇒⇒ 未知期间那张卡**不禁用** ⇒⇒ 导出层仍会拒（不静默截断 ✓）⇒⇒
    let cancelled = false;
    setPageCount(undefined);
    service
      // **冻结条件与导出那一次一样** ✓ ⇒⇒ 页数才是同一个页数 ✓ ⇒⇒
      .countPages?.(doc, {mathMode, allowRemoteAssets, resources})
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
      // **预设名** ⇒⇒ YAML 头的 title ＞ 文档容器的标题 ＞ 第一个一级标题 ⇒⇒ 这次打开里手改过的名字照用输入框里的 ⇒④
      setFileName(documentTitle(doc.markdown, doc.meta.title) || 'MarkFlow-Document');
      setAllowSourceFallback(false);
      setAllowRemoteAssets(false);
      setDocxIssues([]);
    }
  }, [isOpen, doc.id, service]);
  useEffect(() => {
    if (!isOpen) {
      reviewDismissed.current = true;
      // 关掉时确认正等着答复 ⇒⇒ 记一笔 ✓（偶发的那条竞态就靠它还原 ✓）。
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
      // 卸载时确认正等着答复 ⇒⇒ 记一笔 ✓：它与"关闭"是**两条不同的路径** ✓，
      // 偶发的那条竞态正出在这两者之间 ✓。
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
    // **这次导出在日志里是一个调用** ✓ ⇒⇒ 开一个 span ✓ ⇒⇒
    // ⇒⇒ 失败带上同一个关联 id ⇒⇒ **落在同一个 span 里** ✓ ⇒⇒
    // ⇒⇒ 日志于是能看出"这次导出里出的事" ✓ ⇒⇒（基座 §5.2 ✓）⇒⇒
    // ⇒⇒ **早退也要有这次调用** ✓ ⇒⇒ 否则那几条最该被看见的失败会挂在 run 根上 ✓ ⇒⇒
    // **这次调用的行为事实** ✓ ⇒⇒ 产物名 ✓ ⇒⇒ 进日志 ✓ ⇒⇒
    // ⇒⇒ 日志于是能答出"这次导出做了什么" ✓ ⇒⇒ 不只是"哪次调用" ✓ ⇒⇒
    // ⇒⇒ **产物就是这一列真正落盘的那一件** ✓ ⇒⇒ 目标与编码都已含在里面 ✓ ⇒⇒
    const call = openPageCall('page_export', {exportFormat: selectedFormat});
    call.started();
    // **选格式时已经同意过的那一组** ⇒⇒ 点击这一刻的快照 ⇒⇒ 导出时查到的若是同一组 ⇒⇒ 不再问 ⇒⇒⇒④
    const preconsented =
      selectedFormat === 'docx' && allowSourceFallback && docxIssues.length > 0 && !docxBlocked
        ? docxIssueKey(docxIssues)
        : undefined;
    // **先等根解析完** ✓：用解析出来的那一个 ✓ —— 不拿"还没定"的那份去导出 ✓ ✓。
    // **解析失败 ⇒⇒ 这一步自己兜住** ✓ ⇒⇒ 不会变成一次未处理的拒绝 ✓ ⇒⇒
    // 日志里因此有类别与定位 ✓ ⇒⇒ 不会只剩一句"出了个拒绝" ✓。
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
      // **忙不是用户取消** ✓ ⇒⇒ 是被挡住（稍后能再试 ✓）⇒⇒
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
    // 每次尝试从空轨迹开始 ✓ ⇒⇒ 失败时看到的是**这一次的**时间线 ✓。
    resetDiagnosticTrace();
    diagnostic('export-dialog', 'run-started', selectedFormat);
    try {
      const result = await chosen.run(
        {document: doc, format: selectedFormat, fileName, mathMode, allowRemoteAssets, resources},
        {
          confirmDocx: (issues) => {
            if (!openRef.current || reviewDismissed.current) {
              // 弹窗已经不在（或这次确认已被驳回）⇒⇒ 直接答复否 ✓
              // ⇒⇒ 这一支**不问用户** ✓ ⇒⇒ 但记一笔 ✓：竞态就出在这里 ✓。
              diagnostic('export-dialog', 'review-skipped', issues.length);
              return Promise.resolve(false);
            }
            if (preconsented !== undefined && preconsented === docxIssueKey(issues)) {
              // **选格式时就同意了这一组** ⇒⇒ 不再问第二次 ⇒⇒ 记一笔 ⇒⇒ 日志分得出"预先同意"与"当场同意" ⇒⇒⇒④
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
      // 这次运行的结果 ✓ ⇒⇒ 与上面的顺序一起，就是那条竞态的完整时间线 ✓。
      // 结束时**服务是否还忙** ✓ ⇒⇒ 那条偶发红断言的就是它 ✓ ⇒⇒ 一起记下来 ✓。
      diagnostic(
        'export-dialog',
        'run-finished',
        result.status + '/' + (chosen.busy ? 'busy' : 'idle'),
      );
      if (result.status !== 'busy' && result.issues) setDocxIssues(result.issues);
      // The print dialog and the save picker are system windows: the outcome is reported outside this dialog.
      // 失败 ⇒ **带机器码走那个出口** ✓ ⇒⇒ 通知、日志、控制台一次到位 ✓ ⇒⇒ 原文不进用户面 ✓。
      // 诊断轨迹附在报告的 detail 里 ✓ ⇒⇒ 出问题时日志里就有那段时间线 ✓
      // ⇒⇒ 不必再复现一遍 ✓（这条竞态偶发才难复现 ✓）。
      const trace = diagnosticTrace();
      if (result.status === 'failed')
        await reportFailure({
          // **更细的那个码** ✓ ⇒⇒ "没成"也有几种 ⇒⇒ 日志里分得开 ✓ ⇒⇒⇒④
          category: result.category ?? 'export-failed',
          message: result.message,
          detail: result.message + '\n' + trace,
          ...(call.callId === undefined ? {} : {callId: call.callId}),
        });
      else if (result.status === 'blocked')
        await reportFailure({
          // **更细的那个码** ✓ ⇒⇒ 两种"被挡住"在日志里分得开 ✓ ⇒⇒
          category: result.category ?? 'export-blocked',
          message: result.message,
          detail: result.message + '\n' + trace,
          tone: 'warning',
          ...(call.callId === undefined ? {} : {callId: call.callId}),
        });
      else if (result.status !== 'busy')
        onNotice?.({
          message: result.message,
          // **交出去了不是成功** ⇒⇒ 浏览器判不出打印还是取消 ⇒⇒⇒④
          // ⇒⇒⇒④ ⇒⇒ 只有"真的写成了"才给成功语气 ✓ ⇒⇒⇒④
          tone: result.status === 'completed' ? 'success' : 'info',
        });
      // **这次调用结束了** ✓ ⇒⇒ 日志里于是有了"开始/结果"这一对 ✓ ⇒⇒
      // **被挡住不是出错** ✓ ⇒⇒ 用户改条件就能再试 ✓ ⇒⇒
      call.finished(
        result.status === 'completed' || result.status === 'handed-off'
          ? 'ok'
          : result.status === 'cancelled'
            ? 'cancelled'
            : result.status === 'blocked'
              ? 'blocked'
              : 'error',
      );
    } catch (err) {
      // **不再弹窗，也不再把原文给用户** ✓ ⇒⇒ 原文只进控制台 ✓ ⇒⇒ 用户看一句可行动的话 ✓。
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
              // **图卡键翻成真正的目标** ✓：范围照当前选项（默认每页一张 ✓）⇒⇒ 其余卡键即目标 ✓。
              setTarget(
                next === 'image' ? (scope === 'whole' ? 'image-whole' : 'image-pages') : next,
              );
            }}
          />
          {/* **说明与选项** ✓ ⇒⇒ 那是**刚选中的那一个的展开** ✓ ⇒⇒
                ⇒⇒ **全名、说明、选项都在这张卡里** ✓ ⇒⇒ 轨上只有短名 ✓ ⇒⇒
                ⇒⇒ 卡是**定高**的 ⇒⇒ 换目标时下面的东西不跳 ✓ ⇒⇒ */}
          <Card
            data-export-target-detail
            className="mt-3 min-h-[11.25rem] rounded-xl border border-neutral-800 border-t-[0.125rem] border-t-primary bg-neutral-950/40 p-4 text-neutral-100 ring-0"
          >
            <CardHeader>
              <CardTitle className="text-[0.9375rem] font-semibold text-neutral-100">
                {selectedFull}
              </CardTitle>
              <CardDescription className="text-[0.8125rem] leading-relaxed text-neutral-400">
                {targetDescription[target]}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {/* **产物是什么** ✓ ⇒⇒ 一句话说清**落盘的是什么** ✓ ⇒⇒ */}
              <p className="text-xs leading-relaxed text-neutral-300">
                <span className="text-neutral-500">产物：</span>
                {targetProduct[target]}
              </p>
              {/* **没有选项的目标** ⇒⇒ 不留空位 ✓ ⇒⇒ */}
              {targetOptions[target] ? targetOptions[target] : null}
              {/* **Word 的兼容性提示与同意就在 Word 这张卡里** ⇒⇒ 不另起一块摆到对话框顶上 ⇒⇒ 一处说完 ⇒④ */}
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
                  {/* **同意在选格式时就摆出来** ⇒⇒ 不等第一次点击 ⇒⇒（§4.5.4）⇒⇒⇒④ */}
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
              {/* **整篇一张用不了的理由** ⇒⇒ 只在分页图这里说 ⇒⇒ 那是它让人改用的目标 ⇒⇒⇒④
                    ⇒⇒ 被禁用的那张卡自己也带着这句（无障碍描述）⇒⇒⇒④ */}
              {/* **整篇一张用不了的理由** ✓（2026-12-17 合并后 ⇒⇒）：由范围选项自带
                    （`ImageScopeChoice` 里那行 ✓）⇒⇒ 不再单摆一块 ⇒⇒ 理由跟着选项走 ✓。 */}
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
              reviewing
                ? docxBlocked || !allowSourceFallback
                : isExporting ||
                  (selectedFormat === 'docx' &&
                    (docxBlocked ||
                      // **有降级项就先要同意** ⇒⇒ 同意在选格式时已经摆出来了 ⇒⇒ 勾上才放行 ⇒⇒⇒④
                      (docxIssues.length > 0 && !allowSourceFallback)))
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

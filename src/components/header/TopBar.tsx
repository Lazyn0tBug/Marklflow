/**
 * MarkFlow (墨流) 顶栏组件
 * 对应设计方案：
 * 1. 侧边栏（文档与大纲）通过侧边点击/按钮控制显隐
 * 2. 编辑器与 HTML 渲染视窗通过标准开关独立控制
 * 3. 视窗最大宽度（默认 1024px）支持灵活配置
 */

import React, {useState, useRef, useEffect} from 'react';
import {
  FileDown,
  BookOpen,
  Edit3,
  Moon,
  Sun,
  ShieldCheck,
  SlidersHorizontal,
  ChevronDown,
  Check,
  MessageSquare,
  ListTree,
} from 'lucide-react';
import {SYNC_STATUS_TEXTS} from '../../application/messages';
import type {SyncStatus} from '../../application/workspace/documentFileContext';
import type {SaveControlView} from '../../application/workspace/saveControl';
import {Button} from '../controls/Button';
import {SaveSplitButton} from './SaveSplitButton';
import {PAPER_SIZE_NAMES, PAPER_SIZES, type PaperSize} from '../../core/model/paperSizes';

export type ViewMode = 'split' | 'edit' | 'reading' | 'a4';

export interface TopBarProps {
  // 侧边栏/大纲独立控制
  sidebarOpen: boolean;
  onToggleSidebar: () => void;

  // 编辑器与 HTML 视窗开关控制
  showEditor: boolean;
  showPreview: boolean;
  onToggleEditor: () => void;
  onTogglePreview: () => void;
  /**
   * **窄屏** ✓ ⇒ ⇒ 两个视图开关在窄屏下是**切换**而不是叠加 ✓（设计 §6 ✓）。
   */
  narrow?: boolean;
  /** 窄屏下当前显示的是哪一个 ✓ ⇒ ⇒ 选中态跟着显示走 ✓。 */
  displayedView?: 'editor' | 'preview';

  // 最大宽度配置 (默认 1024)
  softWrap: boolean;
  onSoftWrapChange: (enabled: boolean) => void;
  maxWidth: number | 'full';
  onMaxWidthChange: (width: number | 'full') => void;
  /** 纸张尺寸 ✓：**当前文档的** ✓ ⇒ ⇒ 与预览、导出用同一张纸 ✓（设计 §7 ✓）。 */
  paperSize: PaperSize;
  onPaperSizeChange: (size: PaperSize) => void;
  /** 图片导出质量 ✓ ⇒⇒ **当前文档的** ✓ ⇒⇒ 与导出的编码用同一份 ✓。 */
  imageQuality: number;
  onImageQualityChange: (quality: number) => void;

  isDark: boolean;
  onThemeToggle: () => void;
  isDirty: boolean;
  /**
   * **那个分裂按钮的形状** ✓ ⇒ ⇒ **界面不自己判** ✓（§8.6 ✓）。
   */
  saveView: SaveControlView;
  /** 主区：写回文件 ✓（§6.4 ✓）。 */
  onWriteBack: () => void;
  /** 菜单里另存为 ✓（§6.2 ✓）。 */
  onSaveAs: () => void;
  onOpenExport: () => void;
  exportButtonRef?: React.RefObject<HTMLButtonElement | null>;
  onOpenRoadmap: () => void;
  /**
   * 打开消息视觉页 ✓（核对消息的样子用 ✓）。
   *
   * **只在开发构建里给** ✓ ⇒ ⇒ 生产构建没有那个入口 ✓ ⇒ ⇒ 它不是产品功能 ✓。
   */
  onOpenMessages: (() => void) | undefined;
  documentTitle: string;
  /**
   * 已关联的文件名 ✓（设计 §8.3 ✓）⇒ ⇒ **没有就显示文档标题** ✓ ⇒ ⇒ 不显示路径占位 ✓。
   */
  fileName?: string | undefined;
  /** 人类可读的定位串 ✓：**可选** ✓ ⇒ ⇒ 次要样式 ✓。 */
  filePath?: string | undefined;
  /** 同步维度 ✓：标题旁的未同步标记 ✓（设计 §8.3 ✓）。 */
  syncStatus: SyncStatus;
}

const WIDTH_OPTIONS: {label: string; value: number | 'full'; desc: string}[] = [
  {label: '800px', value: 800, desc: '紧凑聚焦排版'},
  {label: '1024px', value: 1024, desc: '标准默认 (黄金阅读宽度)'},
  {label: '1280px', value: 1280, desc: '宽屏排版'},
  {label: '1440px', value: 1440, desc: '超宽大屏'},
  {label: '100% 铺满', value: 'full', desc: '自适应全屏铺满'},
];

export const TopBar: React.FC<TopBarProps> = ({
  sidebarOpen,
  onToggleSidebar,
  showEditor,
  showPreview,
  onToggleEditor,
  onTogglePreview,
  narrow = false,
  displayedView,
  softWrap,
  onSoftWrapChange,
  maxWidth,
  onMaxWidthChange,
  paperSize,
  onPaperSizeChange,
  imageQuality,
  onImageQualityChange,
  isDark,
  onThemeToggle,
  isDirty,
  saveView,
  onWriteBack,
  onSaveAs,
  onOpenExport,
  exportButtonRef,
  onOpenRoadmap,
  onOpenMessages,
  documentTitle,
  fileName,
  filePath,
  syncStatus,
}) => {
  const [widthMenuOpen, setWidthMenuOpen] = useState(false);
  const settingsRef = useRef<HTMLDialogElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  /**
   * **滑杆拖动中的那份值** ✓ ⇒⇒ 只在**松手**时写进文档 ✓ ⇒⇒ ⇒⇒
   *
   * **为什么不在每一格都写** ✓ ⇒⇒ 每写一次就是一个**撤销点** ✓ ⇒⇒
   * ⇒⇒ 拖一次留一串撤销点 ⇒⇒ 用户要按几十次撤销才回得去 ⇒⇒ ⇒⇒
   */
  const [qualityDraft, setQualityDraft] = useState(imageQuality);
  const commitQuality = () => {
    if (qualityDraft !== imageQuality) onImageQualityChange(qualityDraft);
  };
  // **文档里那份变了（别处改的 ✓、撤销回来的 ✓）** ⇒ ⇒ 跟着它 ✓ ⇒ ⇒ ⇒⇒
  useEffect(() => setQualityDraft(imageQuality), [imageQuality]);
  const visibleCount = Number(sidebarOpen) + Number(showEditor) + Number(showPreview);
  /**
   * 选中态 ✓：宽屏是“开没开” ✓，窄屏是“显示的是不是它” ✓（设计 §6 ✓）。
   */
  const editorOn = narrow ? displayedView === 'editor' : showEditor;
  const previewOn = narrow ? displayedView === 'preview' : showPreview;
  useEffect(() => {
    const dialog = settingsRef.current;
    if (widthMenuOpen && !dialog?.open) dialog?.showModal();
    else if (!widthMenuOpen && dialog?.open) dialog.close();
  }, [widthMenuOpen]);

  return (
    <header className="min-h-13 h-auto bg-neutral-900 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 md:px-4 text-neutral-100 select-none shrink-0 no-print z-40">
      {/* 左：侧栏侧边触发 + 品牌 & 当前文档 ✓ ⇒ ⇒ 按钮右置时这里放得下文档名 ✓。 */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <a href="/" className="flex items-center gap-2 group">
          <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center text-white font-bold text-sm shadow-md shadow-primary-surface/40">
            墨
          </div>
          <span className="text-sm font-bold tracking-tight text-neutral-100 whitespace-nowrap hidden sm:inline">
            MarkFlow <span className="text-primary-ink font-normal">墨流</span>
          </span>
        </a>

        <div className="hidden md:flex items-center gap-1.5 pl-3 border-l border-neutral-800 text-xs text-neutral-400 min-w-0 truncate">
          {fileName ? (
            <span className="truncate" title={filePath ? `${fileName} · ${filePath}` : fileName}>
              {fileName}
            </span>
          ) : (
            <span className="truncate">{documentTitle || '未命名技术文档'}</span>
          )}
          {syncStatus === 'unsynced' && (
            <span
              className="shrink-0 rounded border border-amber-500/60 px-1 py-px text-[0.625rem] text-amber-300"
              title="本地文件有未同步的修改（Ctrl/Cmd+S）"
            >
              {SYNC_STATUS_TEXTS.unsynced}
            </span>
          )}
          {isDirty && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
              title="有未写入草稿修改"
            />
          )}
        </div>
      </div>

      {/* 右：内容视图开关、宽度配置与审查看板 ✓ ⇒ ⇒ 按钮右置 ✓。 */}
      {/* 中段：**必要时换行** ✓ ⇒ ⇒ 窄窗时主操作另起一行，中段不被挤成几十像素 ✓（设计 §6 ✓）。 */}
      <div className="flex items-center gap-2 overflow-x-auto py-1 shrink-0 max-w-full">
        {/* 内容视图开关组：**不缩断** ✓ ⇒ ⇒ 窄窗时整组横向滚动，不压掉名字 ✓（设计 §6 ✓）。 */}
        <div className="flex items-center shrink-0 p-0.5 rounded-lg bg-neutral-950 border border-neutral-800 text-xs font-medium">
          {/* 大纲开关 ✓：与编辑器、预览**同为独立开关** ✓ ⇒ ⇒ 同一组、同一形状 ✓。 */}
          <button
            disabled={sidebarOpen && visibleCount === 1}
            aria-pressed={sidebarOpen}
            onClick={onToggleSidebar}
            className={`mf-button flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all whitespace-nowrap ${
              sidebarOpen
                ? 'bg-neutral-800 text-primary-ink-highlight shadow-xs'
                : 'text-neutral-500 hover:text-neutral-300 hover:bg-neutral-900/50'
            }`}
            title={sidebarOpen ? '点击隐藏大纲' : '点击开启大纲'}
          >
            <ListTree className="w-3.5 h-3.5" />
            <span>大纲</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                sidebarOpen ? 'bg-primary-ink shadow-xs shadow-primary-ink/50' : 'bg-neutral-700'
              }`}
            />
          </button>

          {/* 编辑器开关 */}
          <button
            disabled={showEditor && visibleCount === 1}
            aria-pressed={editorOn}
            onClick={onToggleEditor}
            className={`mf-button flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all whitespace-nowrap ${
              showEditor
                ? 'bg-neutral-800 text-primary-ink-highlight shadow-xs'
                : 'text-neutral-500 hover:text-neutral-300 hover:bg-neutral-900/50'
            }`}
            title={showEditor ? '点击隐藏编辑器' : '点击开启编辑器'}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>编辑器</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                showEditor ? 'bg-primary-ink shadow-xs shadow-primary-ink/50' : 'bg-neutral-700'
              }`}
            />
          </button>

          {/* HTML 预览开关 */}
          <button
            disabled={showPreview && visibleCount === 1}
            aria-pressed={previewOn}
            onClick={onTogglePreview}
            className={`mf-button flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all whitespace-nowrap ${
              showPreview
                ? 'bg-neutral-800 text-primary-ink-highlight shadow-xs'
                : 'text-neutral-500 hover:text-neutral-300 hover:bg-neutral-900/50'
            }`}
            title={showPreview ? '点击隐藏 HTML 预览' : '点击开启 HTML 预览'}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>预览</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                showPreview ? 'bg-primary-ink shadow-xs shadow-primary-ink/50' : 'bg-neutral-700'
              }`}
            />
          </button>
        </div>

        <button
          ref={settingsButtonRef}
          type="button"
          onClick={() => setWidthMenuOpen(true)}
          className="mf-button flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-lg border border-neutral-800 bg-neutral-950 text-xs text-neutral-300 whitespace-nowrap"
          aria-haspopup="dialog"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          设置
        </button>
        <dialog
          ref={settingsRef}
          aria-labelledby="settings-title"
          onClose={() => {
            setWidthMenuOpen(false);
            settingsButtonRef.current?.focus();
          }}
          className="m-auto w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-neutral-700 bg-neutral-900 p-5 text-neutral-100 backdrop:bg-black/60"
        >
          <h2 id="settings-title" className="text-base font-semibold mb-4">
            工作台设置
          </h2>
          <label htmlFor="content-width" className="block text-sm mb-2">
            编辑器与 HTML 内容最大宽度
          </label>
          <select
            id="content-width"
            value={maxWidth}
            onChange={(e) =>
              onMaxWidthChange(e.target.value === 'full' ? 'full' : Number(e.target.value))
            }
            className="w-full rounded border border-neutral-600 bg-neutral-950 p-2 text-sm"
          >
            {WIDTH_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-neutral-400 mt-2">
            默认 1024px。仅影响工作台，不改变导出纸张。
          </p>
          <h3 className="mt-6 text-sm font-medium text-neutral-300">当前文档</h3>
          <label htmlFor="paper-size" className="block text-sm mt-2">
            纸张大小
          </label>
          <select
            id="paper-size"
            value={paperSize}
            onChange={(event) => onPaperSizeChange(event.target.value as PaperSize)}
            className="w-full rounded border border-neutral-600 bg-neutral-950 p-2 text-sm"
          >
            {PAPER_SIZE_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}（{PAPER_SIZES[name].widthMm}×{PAPER_SIZES[name].heightMm} mm）
              </option>
            ))}
          </select>
          <label htmlFor="image-quality" className="block text-sm mt-4">
            图片导出质量
          </label>
          <input
            id="image-quality"
            type="range"
            min={0}
            max={100}
            step={1}
            value={qualityDraft}
            // **拖动中只改本地那份** ✓ ⇒⇒ 松手才写进文档 ✓ ⇒⇒ ⇒⇒
            // ⇒⇒ 每写一次就是一个撤销点 ⇒⇒ 拖一次留一串撤销点 ⇒⇒ 那是坑 ✓ ⇒⇒ ⇒⇒
            onChange={(event) => setQualityDraft(Number(event.target.value))}
            onPointerUp={commitQuality}
            onKeyUp={commitQuality}
            onBlur={commitQuality}
            className="w-full"
            aria-valuetext={String(qualityDraft)}
          />
          <p className="text-xs text-neutral-400 mt-1">
            默认 80。越大越清晰、文件越大；AVIF 的编码时间也随之上来。
          </p>
          <p className="text-xs text-neutral-400 mt-2">
            这份文档的纸张尺寸：分页预览、HTML 导出、打印 PDF 与 DOCX 用同一张纸。
          </p>

          <label className="mt-4 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={softWrap}
              onChange={(e) => onSoftWrapChange(e.target.checked)}
              aria-describedby="soft-wrap-description"
              className="accent-primary-bright"
            />
            自动换行
          </label>
          <p id="soft-wrap-description" className="mt-2 text-xs text-neutral-400">
            仅调整编辑器显示，不改变正文换行。关闭后可水平滚动。
          </p>
          <Button
            variant="secondary"
            size="md"
            className="mt-5"
            onClick={() => setWidthMenuOpen(false)}
          >
            完成
          </Button>
        </dialog>

        {/* 消息视觉页：把三种形状与四种语气都点出来 ✓（只在开发构建里 ✓）。 */}
        {onOpenMessages ? (
          <button
            onClick={onOpenMessages}
            className="mf-button flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-lg border border-neutral-800 bg-neutral-950/70 hover:bg-neutral-800 text-neutral-300 hover:text-neutral-100 transition-colors whitespace-nowrap"
            title="打开消息视觉页：点一个按钮，右下角就会出现那条消息"
          >
            <MessageSquare className="w-3.5 h-3.5 text-primary-ink" />
            <span className="hidden sm:inline">消息</span>
          </button>
        ) : null}

        {/* 1.0 准入审查看板 */}
        <button
          onClick={onOpenRoadmap}
          className="mf-button flex items-center gap-1 px-2.5 py-1 rounded-lg border border-primary-surface-edge/60 bg-primary-surface-deep/30 hover:bg-primary-surface/50 text-primary-ink-highlight text-xs font-medium transition-colors whitespace-nowrap"
          title="查看 0.1 至 0.9 版本实施记录与 1.0 准入审查看板"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-primary-ink" />
          <span className="hidden sm:inline">1.0 看板</span>
        </button>
      </div>

      {/* 主操作动作 (主题、保存、导出) —— **不缩断** ✓ ⇒ ⇒ 换行后仍右对齐 ✓（设计 §6 ✓）。 */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onThemeToggle}
          className="mf-button p-1.5 rounded-lg border border-neutral-800 bg-neutral-950/70 hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 transition-colors"
          title={isDark ? '切换浅色模式' : '切换深色模式'}
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* **分裂按钮** ✓ ⇒ ⇒ 主区 = 写回文件 ✓ ⇒ ⇒ 箭头 = 菜单 ✓（§8.2 ✓）。 */}
        <SaveSplitButton view={saveView} onWriteBack={onWriteBack} onSaveAs={onSaveAs} />

        <button
          onClick={onOpenExport}
          ref={exportButtonRef}
          className="mf-button flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-bright text-white text-xs font-medium shadow-md shadow-primary-surface-deep/40 transition-colors whitespace-nowrap cursor-pointer"
          title="导出单文件 HTML、DOCX 或打印 PDF"
        >
          <FileDown className="w-4 h-4" />
          <span>导出</span>
        </button>
      </div>
    </header>
  );
};

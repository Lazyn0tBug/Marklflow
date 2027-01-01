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
  FilePen,
  BookOpen,
  Edit3,
  Expand,
  Info,
  Shrink,
  SlidersHorizontal,
  MessageSquare,
  ListTree,
} from 'lucide-react';
import {SYNC_STATUS_TEXTS} from '../../application/messages';
import type {SyncStatus} from '../../application/workspace/documentFileContext';
import type {SaveControlView} from '../../application/workspace/saveControl';
import type {LayoutView} from '../../application/workbench/layout';
import type {
  EditorThemeDefinition,
  EditorThemePreference,
  ResolvedEditorTheme,
} from '@/src/application/theme/editorTypes';
import type {
  ResolvedColorScheme,
  ThemePreference,
  UiThemeDefinition,
} from '@/src/application/theme/types';
import type {TypographyPreferences} from '@/src/application/theme/typography';
import type {
  CodeThemeId,
  DiagramThemeId,
  FormulaThemeId,
  PaperSize,
  PaperThemeId,
  StoredPaperThemeId,
} from '@marklflow/engine/model';

import {SaveSplitButton} from './SaveSplitButton';
import {ThemeMenuButton} from './ThemeMenuButton';
import {FrameBar, FrameBrand} from './FrameBar';
import {SettingsDialog, type SettingsSection} from '../settings/SettingsDialog';
import type {ChromeLayout} from '../../application/workbench/windowChrome';
import type {FullscreenChrome} from '../../application/workbench/preferencesPort';

export type ViewMode = 'split' | 'edit' | 'reading' | 'a4';

export interface TopBarProps {
  /**
   * **屏幕上的布局** ✓ ⇒⇒ 派生好的那一份 ⇒⇒⇒④（工作台模型 §10.3 ✓）
   *
   * **为什么不再各自算** ⇒⇒ 顶栏与 App 各算一遍就会有两份规则 ⇒⇒⇒④
   */
  layout: LayoutView;
  // 侧边栏/大纲独立控制
  onToggleSidebar: () => void;

  // 编辑器与 HTML 视窗开关控制
  onToggleEditor: () => void;
  onTogglePreview: () => void;

  /**
   * **全屏** ✓：与坞坐位、快捷键**同一扇门** ✓（`toggleFullscreen` ✓）⇒⇒
   * 顶栏是同一份事实的第三个门 ✓（账本多订阅者本就支持 ✓ 2027-01-01 ✓）。
   */
  fullscreen: boolean;
  onToggleFullscreen: () => void;

  // 最大宽度配置 (默认 1024)
  softWrap: boolean;
  onSoftWrapChange: (enabled: boolean) => void;
  maxWidth: number | 'full';
  onMaxWidthChange: (width: number | 'full') => void;
  /** 纸张尺寸 ✓：**当前文档的** ✓ ⇒⇒ 与预览、导出用同一张纸 ✓（设计 §7 ✓）。 */
  paperSize: PaperSize;
  onPaperSizeChange: (size: PaperSize) => void;
  /** 图片导出质量 ✓ ⇒⇒ **当前文档的** ✓ ⇒⇒ 与导出的编码用同一份 ✓。 */
  imageQuality: number;
  onImageQualityChange: (quality: number) => void;
  /** 当前文档呈现（纸面 + 代码块 / 公式 / 图形），统一收口于设置弹窗。 */
  paperTheme?: StoredPaperThemeId;
  codeTheme?: CodeThemeId;
  formulaTheme?: FormulaThemeId;
  diagramTheme?: DiagramThemeId;
  onPaperThemeChange?: (theme: PaperThemeId) => void;
  onCodeThemeChange?: (theme: CodeThemeId) => void;
  onFormulaThemeChange?: (theme: FormulaThemeId) => void;
  onDiagramThemeChange?: (theme: DiagramThemeId) => void;
  /** 外部快捷打开设置并定位至指定分类（如预览工具栏「样式」按钮）。 */
  settingsRequest?: {section: SettingsSection; seq: number};

  themePreference: ThemePreference;
  resolvedColorScheme: ResolvedColorScheme;
  availableThemes: readonly UiThemeDefinition[];
  onThemeChange: (next: ThemePreference) => void;
  /** **全屏界面保留度** ✓：容器声明的那一份 ✓ 设置里改它 ✓（默认 = 只留盘 ✓）。 */
  fullscreenChrome: FullscreenChrome;
  onFullscreenChromeChange: (next: FullscreenChrome) => void;
  editorThemePreference?: EditorThemePreference;
  availableEditorThemes?: readonly EditorThemeDefinition[];
  resolvedEditorTheme?: ResolvedEditorTheme;
  onEditorThemeChange?: (next: EditorThemePreference) => void;
  typography?: TypographyPreferences;
  onTypographyChange?: (next: TypographyPreferences) => void;
  loadSystemFonts?: () => Promise<readonly string[]>;
  isDirty: boolean;
  /**
   * **那个分裂按钮的形状** ✓ ⇒⇒ **界面不自己判** ✓（§8.6 ✓）。
   */
  saveView: SaveControlView;
  /** 主区：写回文件 ✓（§6.4 ✓）。 */
  onWriteBack: () => void;
  /** 菜单里另存为 ✓（§6.2 ✓）。 */
  onSaveAs: () => void;
  /**
   * **草稿模式** ✓（`runtime-and-ui.md` §6.3 ✓）：**有绑定才有得关** ✓ ⇒⇒
   * 无绑定的文档不给这个入口 ✓（与写回按钮灰掉的规则同一条 ✓）。
   */
  draftModeAvailable: boolean;
  draftModeActive: boolean;
  onToggleDraftMode: () => void;
  onOpenExport: () => void;
  exportButtonRef?: React.RefObject<HTMLButtonElement | null>;
  /** 打开「关于」：版本、构建与许可 ⇒⇒ 报问题时复制版本信息 ⇒⇒⇒④ */
  onOpenAbout: () => void;
  /**
   * 打开消息视觉页 ✓（核对消息的样子用 ✓）。
   *
   * **只在开发构建里给** ✓ ⇒⇒ 生产构建没有那个入口 ✓ ⇒⇒ 它不是产品功能 ✓。
   */
  onOpenMessages: (() => void) | undefined;
  documentTitle: string;
  /**
   * 已关联的文件名 ✓（设计 §8.3 ✓）⇒⇒ **没有就显示文档标题** ✓ ⇒⇒ 不显示路径占位 ✓。
   */
  fileName?: string | undefined;
  /** 人类可读的定位串 ✓：**可选** ✓ ⇒⇒ 次要样式 ✓。 */
  filePath?: string | undefined;
  /** 同步维度 ✓：标题旁的未同步标记 ✓（设计 §8.3 ✓）。 */
  syncStatus: SyncStatus;
  /**
   * **窗口外框的形状** ✓ ⇒⇒ 顶栏据此答三件事 ✓：是不是拖拽区 ✓、画不画窗口按钮 ✓、
   * 左侧给不给系统红绿灯留位 ✓ ⇒⇒ 那三个答案是平台层算好的纯值 ✓ ⇒⇒
   * ⇒⇒ 这里不自己探测平台 ✓ ⇒⇒（`chromeLayout` ✓ ⇒⇒ 《自绘窗口外框》§4 ✓）
   */
  chrome: ChromeLayout;
}

const NOOP = () => {};

export const TopBar: React.FC<TopBarProps> = ({
  layout,
  onToggleSidebar,
  onToggleEditor,
  onTogglePreview,
  fullscreen,
  onToggleFullscreen,
  softWrap,
  onSoftWrapChange,
  maxWidth,
  onMaxWidthChange,
  paperSize,
  onPaperSizeChange,
  imageQuality,
  onImageQualityChange,
  paperTheme = 'clean-white',
  codeTheme = 'light-clean',
  formulaTheme = 'document-ink',
  diagramTheme = 'default',
  onPaperThemeChange = NOOP,
  onCodeThemeChange = NOOP,
  onFormulaThemeChange = NOOP,
  onDiagramThemeChange = NOOP,
  settingsRequest,
  themePreference,
  resolvedColorScheme,
  fullscreenChrome,
  onFullscreenChromeChange,
  availableThemes,
  onThemeChange,
  editorThemePreference,
  availableEditorThemes,
  resolvedEditorTheme,
  onEditorThemeChange,
  typography,
  onTypographyChange,
  loadSystemFonts,
  isDirty,
  saveView,
  onWriteBack,
  onSaveAs,
  draftModeAvailable,
  draftModeActive,
  onToggleDraftMode,
  onOpenExport,
  exportButtonRef,
  onOpenAbout,
  onOpenMessages,
  documentTitle,
  fileName,
  filePath,
  syncStatus,
  chrome,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('workbench');
  const settingsButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!settingsRequest || settingsRequest.seq === 0) return;
    setSettingsSection(settingsRequest.section);
    setSettingsOpen(true);
  }, [settingsRequest?.seq, settingsRequest?.section]);

  /**
   * **布局的派生值已经在上层算好了** ✓ ⇒⇒ 这里只读 ⇒⇒⇒④（工作台模型 §10.3 ✓）
   *
   * **"被选中"与"在屏幕上"是两回事** ✓ ⇒⇒ 宽屏两者一样、窄屏不一样 ⇒⇒⇒④
   */
  const {sidebarVisible, editorChosen, previewChosen, editorOn, previewOn, visibleCount} = layout;

  return (
    // **外框条** ✓ ⇒⇒ 拖动、双击、三个窗口按钮在它那儿 ⇒⇒ 顶栏只放自己的内容（《启动与加载》§5 ✓）。
    <FrameBar chrome={chrome}>
      {/* 左：侧栏侧边触发 + 品牌 & 当前文档 ✓ ⇒⇒ 按钮右置时这里放得下文档名 ✓。 */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <FrameBrand />

        <div className="hidden md:flex items-center gap-1.5 pl-3 border-l border-edge text-xs text-ink-muted min-w-0 truncate">
          {fileName ? (
            <span className="truncate" title={filePath ? `${fileName} · ${filePath}` : fileName}>
              {fileName}
            </span>
          ) : (
            <span className="truncate">{documentTitle || '未命名技术文档'}</span>
          )}
          {syncStatus === 'unsynced' && (
            <span
              className="shrink-0 rounded border border-warning-edge bg-warning-surface/60 px-1 py-px text-[0.625rem] text-warning-ink"
              title="本地文件有未同步的修改（Ctrl/Cmd+S）"
            >
              {SYNC_STATUS_TEXTS.unsynced}
            </span>
          )}
          {isDirty && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-warning-ink shrink-0"
              title="有未写入草稿修改"
            />
          )}
        </div>
      </div>

      {/* 右：内容视图开关、宽度配置与审查看板 ✓ ⇒⇒ 按钮右置 ✓。 */}
      {/* 中段：**必要时换行** ✓ ⇒⇒ 窄窗时主操作另起一行，中段不被挤成几十像素 ✓（设计 §6 ✓）。 */}
      <div className="flex items-center gap-2 overflow-x-auto py-1 shrink-0 max-w-full">
        {/* 内容视图开关组：**不缩断** ✓ ⇒⇒ 窄窗时整组横向滚动，不压掉名字 ✓（设计 §6 ✓）。 */}
        <div className="flex items-center shrink-0 p-0.5 rounded-lg bg-surface-subtle border border-edge text-xs font-medium">
          {/* 大纲开关 ✓：与编辑器、预览**同为独立开关** ✓ ⇒⇒ 同一组、同一形状 ✓。 */}
          <button
            disabled={sidebarVisible && visibleCount === 1}
            aria-pressed={sidebarVisible}
            onClick={onToggleSidebar}
            className={`mf-button flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all whitespace-nowrap ${
              sidebarVisible
                ? 'bg-surface-elevated text-primary-ink-highlight shadow-xs'
                : 'text-ink-subtle hover:text-ink-secondary hover:bg-surface-hover/50'
            }`}
            title={sidebarVisible ? '点击隐藏大纲' : '点击开启大纲'}
          >
            <ListTree className="w-3.5 h-3.5" />
            <span>大纲</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                sidebarVisible ? 'bg-primary-ink shadow-xs shadow-primary-ink/50' : 'bg-edge-strong'
              }`}
            />
          </button>

          {/* 编辑器开关 */}
          <button
            disabled={editorChosen && visibleCount === 1}
            aria-pressed={editorOn}
            onClick={onToggleEditor}
            className={`mf-button flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all whitespace-nowrap ${
              editorChosen
                ? 'bg-surface-elevated text-primary-ink-highlight shadow-xs'
                : 'text-ink-subtle hover:text-ink-secondary hover:bg-surface-hover/50'
            }`}
            title={editorChosen ? '点击隐藏编辑器' : '点击开启编辑器'}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>编辑器</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                editorChosen ? 'bg-primary-ink shadow-xs shadow-primary-ink/50' : 'bg-edge-strong'
              }`}
            />
          </button>

          {/* HTML 预览开关 */}
          <button
            disabled={previewChosen && visibleCount === 1}
            aria-pressed={previewOn}
            onClick={onTogglePreview}
            className={`mf-button flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all whitespace-nowrap ${
              previewChosen
                ? 'bg-surface-elevated text-primary-ink-highlight shadow-xs'
                : 'text-ink-subtle hover:text-ink-secondary hover:bg-surface-hover/50'
            }`}
            title={previewChosen ? '点击隐藏 HTML 预览' : '点击开启 HTML 预览'}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>预览</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                previewChosen ? 'bg-primary-ink shadow-xs shadow-primary-ink/50' : 'bg-edge-strong'
              }`}
            />
          </button>
        </div>

        {/* 全屏 ✓：图标随态换（四箭头外扩 ⇄ 内收 ✓）✓ 与坞坐位、快捷键同一扇门 ✓。 */}
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-pressed={fullscreen}
          className="mf-button flex items-center justify-center shrink-0 px-2.5 py-1 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-hover text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
          title={fullscreen ? '退出全屏' : '进入全屏'}
          aria-label={fullscreen ? '退出全屏' : '进入全屏'}
        >
          {fullscreen ? <Shrink className="w-3.5 h-3.5" /> : <Expand className="w-3.5 h-3.5" />}
        </button>

        <button
          ref={settingsButtonRef}
          type="button"
          onClick={() => {
            setSettingsSection('workbench');
            setSettingsOpen(true);
          }}
          className="mf-button flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-hover text-xs text-ink-secondary hover:text-ink whitespace-nowrap"
          aria-haspopup="dialog"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          设置
        </button>
        <SettingsDialog
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          initialSection={settingsSection}
          returnFocusRef={settingsButtonRef}
          softWrap={softWrap}
          onSoftWrapChange={onSoftWrapChange}
          maxWidth={maxWidth}
          onMaxWidthChange={onMaxWidthChange}
          themePreference={themePreference}
          availableThemes={availableThemes}
          onThemeChange={onThemeChange}
          resolvedColorScheme={resolvedColorScheme}
          fullscreenChrome={fullscreenChrome}
          onFullscreenChromeChange={onFullscreenChromeChange}
          {...(editorThemePreference ? {editorThemePreference} : {})}
          {...(availableEditorThemes ? {availableEditorThemes} : {})}
          {...(resolvedEditorTheme ? {resolvedEditorTheme} : {})}
          {...(onEditorThemeChange ? {onEditorThemeChange} : {})}
          {...(typography ? {typography} : {})}
          {...(onTypographyChange ? {onTypographyChange} : {})}
          {...(loadSystemFonts ? {loadSystemFonts} : {})}
          paperTheme={paperTheme}
          codeTheme={codeTheme}
          formulaTheme={formulaTheme}
          diagramTheme={diagramTheme}
          onPaperThemeChange={onPaperThemeChange}
          onCodeThemeChange={onCodeThemeChange}
          onFormulaThemeChange={onFormulaThemeChange}
          onDiagramThemeChange={onDiagramThemeChange}
          paperSize={paperSize}
          onPaperSizeChange={onPaperSizeChange}
          imageQuality={imageQuality}
          onImageQualityChange={onImageQualityChange}
        />

        {/* 消息视觉页：把三种形状与四种语气都点出来 ✓（只在开发构建里 ✓）。 */}
        {onOpenMessages ? (
          <button
            onClick={onOpenMessages}
            className="mf-button flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-hover text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
            title="打开消息视觉页：点一个按钮，右下角就会出现那条消息"
          >
            <MessageSquare className="w-3.5 h-3.5 text-primary-ink" />
            <span className="hidden sm:inline">消息</span>
          </button>
        ) : null}

        {/* 关于 ⇒⇒ 低频入口 ✓ 但与设置同族同形 ✓（带字加底 ✓ 2027-01-01 ✓）。 */}
        <button
          onClick={onOpenAbout}
          className="mf-button flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-hover text-xs text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
          title="关于 MarkFlow：版本、构建与许可"
          aria-label="关于 MarkFlow"
        >
          <Info className="w-3.5 h-3.5" />
          <span>关于</span>
        </button>
      </div>

      {/* 主操作动作 (主题、保存、导出) —— **不缩断** ✓ ⇒⇒ 换行后仍右对齐 ✓（设计 §6 ✓）。 */}
      <div className="flex items-center gap-2 shrink-0">
        <ThemeMenuButton
          preference={themePreference}
          resolvedColorScheme={resolvedColorScheme}
          themes={availableThemes}
          onChange={onThemeChange}
        />

        {/* **分裂按钮** ✓ ⇒⇒ 主区 = 写回文件 ✓ ⇒⇒ 箭头 = 菜单 ✓（§8.2 ✓）。 */}
        <SaveSplitButton view={saveView} onWriteBack={onWriteBack} onSaveAs={onSaveAs} />

        {/* **草稿模式的 toggle** ✓（`runtime-and-ui.md` §6.3 ✓）：次级样式 ✓、无快捷键 ✓——
         * 入口"不困难，但也不便利" ✓；破坏只发生在恢复那一刻 ✓，由确认兜住 ✓。
         */}
        {draftModeAvailable ? (
          <button
            type="button"
            onClick={onToggleDraftMode}
            aria-pressed={draftModeActive}
            className={`mf-button flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              draftModeActive
                ? 'border-primary-ink bg-primary-surface text-primary-ink'
                : 'border-edge bg-surface text-ink-muted hover:bg-surface-hover hover:text-ink'
            }`}
            title={
              draftModeActive
                ? '草稿模式：改动不写入文件。点击恢复同步（将放弃草稿，载入磁盘最新内容）'
                : '进入草稿模式：可以编辑，但改动不写入文件'
            }
          >
            <FilePen className="w-4 h-4" />
            <span>{draftModeActive ? '草稿中' : '草稿'}</span>
          </button>
        ) : null}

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
    </FrameBar>
  );
};

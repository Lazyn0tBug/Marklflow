import React, {useEffect, useRef, useState} from 'react';
import {Check, FileText, Monitor, Palette, SlidersHorizontal, X} from 'lucide-react';
import {CODE_PALETTE_LIST, DOCUMENT_PAPER_LIST, FORMULA_PALETTE_LIST} from '@marklflow/engine';
import {
  DIAGRAM_THEME_OPTIONS,
  DIAGRAM_THEME_PALETTES,
  PAPER_SIZE_NAMES,
  PAPER_SIZES,
  normalizeCodeTheme,
  normalizeDiagramTheme,
  normalizeFormulaTheme,
  normalizePaperTheme,
  qualityChanged,
  type CodeThemeId,
  type DiagramThemeId,
  type FormulaThemeId,
  type PaperSize,
  type PaperThemeId,
  type StoredPaperThemeId,
} from '@marklflow/engine/model';
import {
  DEFAULT_EDITOR_THEME_PREFERENCE,
  FOLLOW_WORKBENCH_EDITOR_THEME_ID,
  WCAG_AA_CONTRAST_MIN,
  evaluateEditorContrast,
  isValidEditorHexColor,
  type EditorThemeDefinition,
  type EditorThemePreference,
  type EditorThemeTokenKey,
  type ResolvedEditorTheme,
} from '@/src/application/theme/editorTypes';
import {
  DEFAULT_DARK_EDITOR_THEME,
  DEFAULT_LIGHT_EDITOR_THEME,
  defaultEditorThemeRegistry,
  resolveEditorTheme,
} from '@/src/application/theme/editorPalettes/builtInEditorThemes';
import type {
  ResolvedColorScheme,
  ThemeMode,
  ThemePreference,
  UiThemeDefinition,
} from '@/src/application/theme/types';
import {
  CUSTOM_FONT_PRESET_ID,
  DEFAULT_TYPOGRAPHY_PREFERENCES,
  DOCUMENT_FONT_SIZE_MAX,
  DOCUMENT_FONT_SIZE_MIN,
  DOCUMENT_LINE_HEIGHT_MAX,
  DOCUMENT_LINE_HEIGHT_MIN,
  DOCUMENT_MONO_PRESETS,
  DOCUMENT_SANS_PRESETS,
  DOCUMENT_SERIF_PRESETS,
  EDITOR_FONT_PRESETS,
  EDITOR_FONT_SIZE_MAX,
  EDITOR_FONT_SIZE_MIN,
  EDITOR_LINE_HEIGHT_MAX,
  EDITOR_LINE_HEIGHT_MIN,
  UI_FONT_PRESETS,
  isSafeCustomFontFamily,
  resolveFontStack,
  type DocumentFontSlot,
  type FontPreset,
  type FontSelection,
  type TypographyPreferences,
  type UiFontScale,
} from '@/src/application/theme/typography';
import {Button} from '../controls/Button';
import type {FullscreenChrome} from '@/src/application/workbench/preferencesPort';

/**
 * MarkFlow (墨流) 统一设置对话框
 *
 * 将工作台外观/编辑区主题/全应用三域字体、当前文档呈现（纸面 / 代码块 / 图形 / 公式）与纸张导出参数
 * 收口至单一两栏设置面板：
 * - 左侧分区导航支持快速定位至「工作台」「文档呈现」「纸张与导出」；
 * - 右侧滚动区同时保持全部控件在原生 `<dialog>` 内可见可操作，不破坏既有快捷键、
 *   表单标签与撤销栈契约。
 */

export type SettingsSection = 'workbench' | 'presentation' | 'export';

export interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  initialSection?: SettingsSection;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;

  // 工作台与编辑器偏好
  softWrap: boolean;
  onSoftWrapChange: (enabled: boolean) => void;
  maxWidth: number | 'full';
  onMaxWidthChange: (width: number | 'full') => void;
  themePreference: ThemePreference;
  availableThemes: readonly UiThemeDefinition[];
  onThemeChange: (next: ThemePreference) => void;
  /** **全屏界面保留度** ✓：容器声明的那一份 ✓（默认 = 只留盘 ✓）。 */
  fullscreenChrome: FullscreenChrome;
  onFullscreenChromeChange: (next: FullscreenChrome) => void;
  /**
   * **应用的明暗事实** ✓：App 从平台主题门面（`platform/theme.ts` 唯一出处 ✓）订阅的那一份 ✓
   * ⇒⇒ 编辑器主题预览的兜底用它 ✓ 不再直读 `matchMedia` ✓
   * ——同一事实两条读取路径是折扣不是冗余 ✗（2027-01-02 收拢 ✓）。
   */
  resolvedColorScheme: ResolvedColorScheme;
  editorThemePreference?: EditorThemePreference;
  availableEditorThemes?: readonly EditorThemeDefinition[];
  resolvedEditorTheme?: ResolvedEditorTheme;
  onEditorThemeChange?: (next: EditorThemePreference) => void;
  typography?: TypographyPreferences;
  onTypographyChange?: (next: TypographyPreferences) => void;
  /** 可选的桌面端系统已安装字体枚举入口（仅返回净化后的字体家族名列表）。 */
  loadSystemFonts?: () => Promise<readonly string[]>;

  // 当前文档呈现（纸面 + 三角色：代码块 / 公式 / 图形）
  paperTheme: StoredPaperThemeId;
  codeTheme: CodeThemeId;
  formulaTheme?: FormulaThemeId;
  diagramTheme: DiagramThemeId;
  onPaperThemeChange: (theme: PaperThemeId) => void;
  onCodeThemeChange: (theme: CodeThemeId) => void;
  onFormulaThemeChange?: (theme: FormulaThemeId) => void;
  onDiagramThemeChange: (theme: DiagramThemeId) => void;

  // 当前文档纸张与导出参数
  paperSize: PaperSize;
  onPaperSizeChange: (size: PaperSize) => void;
  imageQuality: number;
  onImageQualityChange: (quality: number) => void;
}

const WIDTH_OPTIONS: readonly {label: string; value: number | 'full'}[] = [
  {label: '800px', value: 800},
  {label: '1024px', value: 1024},
  {label: '1280px', value: 1280},
  {label: '1440px', value: 1440},
  {label: '100% 铺满', value: 'full'},
];

const UI_SCALE_OPTIONS: readonly {value: UiFontScale; label: string}[] = [
  {value: 'compact', label: '紧凑 (94%)'},
  {value: 'default', label: '标准 (100%)'},
  {value: 'comfortable', label: '宽松 (106%)'},
];

const DOC_FAMILY_OPTIONS: readonly {value: DocumentFontSlot; label: string}[] = [
  {value: 'sans', label: '无衬线 (sans)'},
  {value: 'serif', label: '衬线 (serif)'},
  {value: 'mono', label: '等宽 (mono)'},
];

const NAV_ITEMS: readonly {
  id: SettingsSection;
  label: string;
  Icon: React.ComponentType<{className?: string}>;
}[] = [
  {id: 'workbench', label: '工作台', Icon: Monitor},
  {id: 'presentation', label: '文档呈现', Icon: Palette},
  {id: 'export', label: '纸张与导出', Icon: FileText},
];

const EDITOR_OVERRIDE_FIELDS: readonly {
  key: EditorThemeTokenKey;
  label: string;
}[] = [
  {key: 'bg', label: '画布底色'},
  {key: 'ink', label: '正文墨色'},
  {key: 'heading', label: '标题色'},
  {key: 'codeBg', label: '代码底色'},
  {key: 'codeInk', label: '代码文字'},
  {key: 'keyword', label: '关键词'},
  {key: 'string', label: '字符串'},
  {key: 'math', label: '数学公式'},
];

const NOOP = () => {};

interface FontPickerRowProps {
  id: string;
  label: string;
  selection: FontSelection;
  presets: readonly FontPreset[];
  placeholder: string;
  systemFonts?: readonly string[];
  onChange: (next: FontSelection) => void;
}

const FontPickerRow: React.FC<FontPickerRowProps> = ({
  id,
  label,
  selection,
  presets,
  placeholder,
  systemFonts = [],
  onChange,
}) => {
  const [customOpen, setCustomOpen] = useState(selection.presetId === CUSTOM_FONT_PRESET_ID);
  const [draftCustom, setDraftCustom] = useState(selection.customFamily ?? '');

  useEffect(() => {
    setCustomOpen(selection.presetId === CUSTOM_FONT_PRESET_ID);
    if (selection.customFamily !== undefined) {
      setDraftCustom(selection.customFamily);
    }
  }, [selection.presetId, selection.customFamily]);

  const trimmedDraft = draftCustom.trim();
  const customInvalid = trimmedDraft.length > 0 && !isSafeCustomFontFamily(trimmedDraft);
  const selectValue = customOpen ? CUSTOM_FONT_PRESET_ID : selection.presetId;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-ink-secondary">
        {label}
      </label>
      <select
        id={id}
        value={selectValue}
        onChange={(event) => {
          const nextPreset = event.target.value;
          if (nextPreset === CUSTOM_FONT_PRESET_ID) {
            setCustomOpen(true);
            if (isSafeCustomFontFamily(trimmedDraft)) {
              onChange({presetId: CUSTOM_FONT_PRESET_ID, customFamily: trimmedDraft});
            }
            return;
          }
          setCustomOpen(false);
          onChange({presetId: nextPreset});
        }}
        className="w-full rounded-lg border border-edge-strong bg-canvas px-2.5 py-2 text-xs text-ink"
      >
        {presets.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.label}
          </option>
        ))}
        <option value={CUSTOM_FONT_PRESET_ID}>自定义本机字体…</option>
      </select>
      {customOpen ? (
        <div className="space-y-1">
          <input
            id={`${id}-custom`}
            type="text"
            list={systemFonts.length > 0 ? `${id}-system-fonts` : undefined}
            value={draftCustom}
            placeholder={placeholder}
            aria-label={`${label}自定义名称`}
            aria-invalid={customInvalid || undefined}
            onChange={(event) => {
              const raw = event.target.value;
              setDraftCustom(raw);
              const trimmed = raw.trim();
              if (isSafeCustomFontFamily(trimmed)) {
                onChange({presetId: CUSTOM_FONT_PRESET_ID, customFamily: trimmed});
              }
            }}
            className="w-full rounded-lg border border-edge-strong bg-canvas px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-subtle"
          />
          {systemFonts.length > 0 ? (
            <datalist id={`${id}-system-fonts`}>
              {systemFonts.map((family) => (
                <option key={family} value={family} />
              ))}
            </datalist>
          ) : null}
          {customInvalid ? (
            <p className="text-[0.6875rem] text-warning-ink">
              仅支持中英文、数字、空格与 . _ -，不支持引号或分号等特殊符号。
            </p>
          ) : (
            <p className="text-[0.6875rem] text-ink-subtle">
              {systemFonts.length > 0
                ? `已检测 ${systemFonts.length} 个本机字体，可直接输入或从下拉候选选择。`
                : '输入本机已安装的单个字体家族名，将自动包裹安全引号并附加中文与通用回退栈。'}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
};

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  open,
  onClose,
  initialSection = 'workbench',
  returnFocusRef,
  softWrap,
  onSoftWrapChange,
  maxWidth,
  onMaxWidthChange,
  themePreference,
  resolvedColorScheme,
  fullscreenChrome,
  onFullscreenChromeChange,
  availableThemes,
  onThemeChange,
  editorThemePreference = DEFAULT_EDITOR_THEME_PREFERENCE,
  availableEditorThemes = defaultEditorThemeRegistry.list(),
  resolvedEditorTheme,
  onEditorThemeChange = NOOP,
  typography = DEFAULT_TYPOGRAPHY_PREFERENCES,
  onTypographyChange = NOOP,
  loadSystemFonts,
  paperTheme,
  codeTheme,
  formulaTheme = 'document-ink',
  diagramTheme,
  onPaperThemeChange,
  onCodeThemeChange,
  onFormulaThemeChange,
  onDiagramThemeChange,
  paperSize,
  onPaperSizeChange,
  imageQuality,
  onImageQualityChange,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // **按下是否落在壳上** ✓：配对"按下+抬起都在遮罩"的那一记 ✓（误关守卫 ✓ 2027-01-02 ✓）。
  const shellMouseDownRef = useRef(false);
  const scrollPaneRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection);
  const [overridePanelOpen, setOverridePanelOpen] = useState(() =>
    Boolean(editorThemePreference.customOverrides),
  );
  const [systemFonts, setSystemFonts] = useState<readonly string[]>([]);
  const systemFontsLoadedRef = useRef(false);

  /**
   * 滑杆拖动中的本地草稿值：仅在松手/按键松开/失焦时写回文档，
   * 避免单次拖动产生一串撤销点。
   */
  const [qualityDraft, setQualityDraft] = useState(imageQuality);
  const commitQuality = () => {
    if (qualityChanged(qualityDraft, imageQuality)) onImageQualityChange(qualityDraft);
  };
  useEffect(() => setQualityDraft(imageQuality), [imageQuality]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog?.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setActiveSection(initialSection);
    if (initialSection === 'workbench') {
      scrollPaneRef.current?.scrollTo?.({top: 0});
      return;
    }
    const target = dialogRef.current?.querySelector<HTMLElement>(
      `#settings-section-${initialSection}`,
    );
    target?.scrollIntoView?.({block: 'start'});
  }, [open, initialSection]);

  useEffect(() => {
    if (!open || !loadSystemFonts || systemFontsLoadedRef.current) return;
    let cancelled = false;
    loadSystemFonts()
      .then((fonts) => {
        if (cancelled) return;
        systemFontsLoadedRef.current = true;
        setSystemFonts(fonts);
      })
      .catch(() => {
        /* 枚举失败时保持静默，用户仍可手输字体家族名 */
      });
    return () => {
      cancelled = true;
    };
  }, [open, loadSystemFonts]);

  const jumpToSection = (section: SettingsSection) => {
    setActiveSection(section);
    const target = dialogRef.current?.querySelector<HTMLElement>(`#settings-section-${section}`);
    target?.scrollIntoView?.({behavior: 'smooth', block: 'start'});
  };

  const activePaper = normalizePaperTheme(paperTheme);
  const activeCode = normalizeCodeTheme(codeTheme);
  const activeFormula = normalizeFormulaTheme(formulaTheme);
  const activeDiagram = normalizeDiagramTheme(diagramTheme);
  const activePaperPalette =
    DOCUMENT_PAPER_LIST.find((item) => item.id === activePaper) ?? DOCUMENT_PAPER_LIST[0]!;

  // **明暗兜底走应用事实** ✓：'system' 那一支用 App 订阅好的解析结果 ✓（不再直读 matchMedia ✓）。
  const fallbackScheme =
    themePreference.mode === 'light'
      ? 'light'
      : themePreference.mode === 'dark'
        ? 'dark'
        : resolvedColorScheme;
  const previewEditorTheme =
    resolvedEditorTheme ?? resolveEditorTheme(editorThemePreference, fallbackScheme);
  const editorContrastReport = evaluateEditorContrast(previewEditorTheme.tokens);
  const editorPreviewFontStack = resolveFontStack(
    typography.editor.font,
    EDITOR_FONT_PRESETS,
    'monospace',
  );

  const updateEditorColorOverride = (key: EditorThemeTokenKey, hex: string) => {
    const normalized = hex.trim().toLowerCase();
    if (!isValidEditorHexColor(normalized)) return;
    onEditorThemeChange({
      themeId: editorThemePreference.themeId,
      customOverrides: {
        ...editorThemePreference.customOverrides,
        [key]: normalized,
      },
    });
  };

  const resetEditorColorOverrides = () => {
    onEditorThemeChange({themeId: editorThemePreference.themeId});
  };

  const updateUiTypography = (patch: Partial<TypographyPreferences['ui']>) => {
    onTypographyChange({
      ...typography,
      ui: {...typography.ui, ...patch},
    });
  };

  const updateEditorTypography = (patch: Partial<TypographyPreferences['editor']>) => {
    onTypographyChange({
      ...typography,
      editor: {...typography.editor, ...patch},
    });
  };

  const updateDocumentTypography = (patch: Partial<TypographyPreferences['document']>) => {
    onTypographyChange({
      ...typography,
      document: {...typography.document, ...patch},
    });
  };

  const followActive = editorThemePreference.themeId === FOLLOW_WORKBENCH_EDITOR_THEME_ID;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-title"
      // **点遮罩才关，且要按下与抬起都在** ✓（2027-01-02 ✓）：
      // 面板里按下的文字因抖动/拖选在别处抬起时，click 落到按下/抬起的公共祖先
      // = 对话框本体 ⇒⇒ 旧守卫把它当"点了遮罩"误关 ✗（这就是"点文字会关窗"的根因）。
      onMouseDown={(event) => {
        shellMouseDownRef.current = event.target === dialogRef.current;
      }}
      onClick={(event) => {
        const onShell = event.target === dialogRef.current && shellMouseDownRef.current;
        shellMouseDownRef.current = false;
        if (onShell) onClose();
      }}
      onClose={() => {
        onClose();
        returnFocusRef?.current?.focus();
      }}
      className="mf-native-dialog m-auto w-[44rem] max-w-[calc(100vw-2rem)] max-h-[min(86dvh,48rem)] rounded-xl border border-edge-strong bg-surface p-0 text-ink overflow-hidden"
    >
      <div className="flex flex-col max-h-[min(86dvh,48rem)]">
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-edge bg-surface-subtle/50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-primary-surface-deep/70 text-primary-ink border border-primary-deep/40 shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="settings-title" className="text-sm font-semibold text-ink leading-tight">
                工作台设置
              </h2>
              <p className="text-xs text-ink-muted truncate mt-0.5">
                工作界面、编辑区主题与字体管理，以及当前文档的呈现与导出配置
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="关闭设置">
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* 主体：左栏分区导航 + 右侧统一滚动内容 */}
        <div className="flex flex-col sm:flex-row flex-1 min-h-0 overflow-hidden">
          <nav
            aria-label="设置分类"
            className="flex sm:flex-col gap-1 px-3 py-2.5 sm:py-4 sm:w-40 shrink-0 border-b sm:border-b-0 sm:border-r border-edge bg-surface-subtle/30 overflow-x-auto scrollbar-none"
          >
            {NAV_ITEMS.map(({id, label, Icon}) => {
              const selected = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => jumpToSection(id)}
                  aria-current={selected ? 'true' : undefined}
                  className={`mf-button flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-surface-elevated text-primary-ink-highlight border border-edge-strong/60'
                      : 'text-ink-muted border border-transparent hover:text-ink hover:bg-surface-hover/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div ref={scrollPaneRef} className="flex-1 min-w-0 overflow-y-auto px-5 py-5 space-y-6">
            {/* 分区 1：工作台与编辑器 */}
            <section id="settings-section-workbench" className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-ink">工作台与编辑器</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  仅影响工作界面与源码编辑区，不改变文档预览纸面与导出样式。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="workbench-theme-mode"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    工作界面外观
                  </label>
                  <select
                    id="workbench-theme-mode"
                    value={themePreference.mode}
                    onChange={(event) =>
                      onThemeChange({
                        mode: event.target.value as ThemeMode,
                        themeId: themePreference.themeId,
                      })
                    }
                    className="w-full rounded-lg border border-edge-strong bg-canvas px-2.5 py-2 text-xs text-ink"
                  >
                    <option value="dark">深色（默认）</option>
                    <option value="light">浅色</option>
                    <option value="system">跟随系统</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="content-width"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    编辑器与 HTML 内容最大宽度
                  </label>
                  <select
                    id="content-width"
                    value={maxWidth}
                    onChange={(event) =>
                      onMaxWidthChange(
                        event.target.value === 'full' ? 'full' : Number(event.target.value),
                      )
                    }
                    className="w-full rounded-lg border border-edge-strong bg-canvas px-2.5 py-2 text-xs text-ink"
                  >
                    {WIDTH_OPTIONS.map((opt) => (
                      <option key={opt.label} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {availableThemes.length > 1 ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="workbench-theme-palette"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    工作界面色系
                  </label>
                  <select
                    id="workbench-theme-palette"
                    value={themePreference.themeId}
                    onChange={(event) =>
                      onThemeChange({
                        mode: themePreference.mode,
                        themeId: event.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-edge-strong bg-canvas px-2.5 py-2 text-xs text-ink"
                  >
                    {availableThemes.map((theme) => (
                      <option key={theme.id} value={theme.id}>
                        {theme.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <p className="text-xs text-ink-subtle">默认 1024px。仅影响工作台，不改变导出纸张。</p>

              <div className="pt-1 space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={softWrap}
                    onChange={(event) => onSoftWrapChange(event.target.checked)}
                    aria-describedby="soft-wrap-description"
                    className="accent-primary-bright"
                  />
                  自动换行
                </label>
                <p id="soft-wrap-description" className="text-xs text-ink-muted">
                  仅调整编辑器显示，不改变正文换行。关闭后可水平滚动。
                </p>
              </div>

              {/* **全屏显示** ✓（2027-01-02 ✓）：默认两块都不保留 = 只留盘 ✓ 坞是退出门 ✓。
               * 分区节奏与「编辑区主题」同款（border-t 分隔 ✓ 区标题次级 ✓ 行主色 ✓）。 */}
              <div className="pt-3 border-t border-edge/70 space-y-2.5">
                <span className="block text-xs font-medium text-ink-secondary">全屏显示</span>
                <div className="space-y-1" role="group" aria-label="全屏显示的界面保留">
                  <label className="flex select-none items-center gap-2.5 -mx-2 px-2 py-1.5 rounded-lg text-xs text-ink hover:bg-surface-hover/60 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={fullscreenChrome.topBar}
                      onChange={(event) =>
                        onFullscreenChromeChange({
                          ...fullscreenChrome,
                          topBar: event.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-primary-bright shrink-0"
                    />
                    显示主工具栏
                  </label>
                  <label className="flex select-none items-center gap-2.5 -mx-2 px-2 py-1.5 rounded-lg text-xs text-ink hover:bg-surface-hover/60 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={fullscreenChrome.statusBar}
                      onChange={(event) =>
                        onFullscreenChromeChange({
                          ...fullscreenChrome,
                          statusBar: event.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-primary-bright shrink-0"
                    />
                    显示状态栏
                  </label>
                </div>
                <p className="text-xs text-ink-muted">
                  进入全屏时保留勾选的界面；默认只留常驻工具盘（它是退出口）。
                </p>
              </div>

              {/* 编辑区独立主题与双层语法令牌预览 */}
              <div className="pt-3 border-t border-edge/70 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-ink-secondary">编辑区主题</span>
                  <span className="text-[0.6875rem] text-ink-subtle">
                    独立于工作台明暗，当前：{previewEditorTheme.label}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2" role="group" aria-label="编辑区主题选择">
                  <button
                    type="button"
                    aria-pressed={followActive}
                    onClick={() => onEditorThemeChange({themeId: FOLLOW_WORKBENCH_EDITOR_THEME_ID})}
                    className={`mf-button flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      followActive
                        ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                        : 'bg-surface-subtle/60 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-5 h-4 rounded border overflow-hidden flex shrink-0"
                        style={{borderColor: DEFAULT_DARK_EDITOR_THEME.tokens.border}}
                      >
                        <span
                          className="w-1/2 h-full block"
                          style={{backgroundColor: DEFAULT_DARK_EDITOR_THEME.tokens.bg}}
                        />
                        <span
                          className="w-1/2 h-full block"
                          style={{backgroundColor: DEFAULT_LIGHT_EDITOR_THEME.tokens.bg}}
                        />
                      </span>
                      <span className="truncate">跟随工作台</span>
                    </span>
                    {followActive ? (
                      <Check className="w-3.5 h-3.5 text-primary-ink shrink-0" />
                    ) : null}
                  </button>

                  {availableEditorThemes.map((palette) => {
                    const active = editorThemePreference.themeId === palette.id;
                    return (
                      <button
                        key={palette.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onEditorThemeChange({themeId: palette.id})}
                        title={palette.description}
                        className={`mf-button flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                            : 'bg-surface-subtle/60 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-4 rounded border flex items-center justify-center gap-0.5 px-0.5 shrink-0"
                            style={{
                              backgroundColor: palette.tokens.bg,
                              borderColor: palette.tokens.border,
                            }}
                          >
                            <span
                              className="block w-1 h-1 rounded-full"
                              style={{backgroundColor: palette.tokens.heading}}
                            />
                            <span
                              className="block w-1 h-1 rounded-full"
                              style={{backgroundColor: palette.tokens.keyword}}
                            />
                            <span
                              className="block w-1 h-1 rounded-full"
                              style={{backgroundColor: palette.tokens.string}}
                            />
                          </span>
                          <span className="truncate">{palette.label}</span>
                        </span>
                        {active ? (
                          <Check className="w-3.5 h-3.5 text-primary-ink shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {/* 4 行实时语法高亮与编辑区排版预览条 */}
                <div
                  data-editor-theme-preview={previewEditorTheme.themeId}
                  className="rounded-lg border overflow-hidden"
                  style={{
                    backgroundColor: previewEditorTheme.tokens.bg,
                    borderColor: previewEditorTheme.tokens.border,
                    color: previewEditorTheme.tokens.ink,
                    fontFamily: editorPreviewFontStack,
                    fontSize: `${typography.editor.fontSize}px`,
                    lineHeight: typography.editor.lineHeight,
                  }}
                >
                  <div className="flex">
                    <div
                      aria-hidden="true"
                      className="select-none px-2 py-2 text-right border-r shrink-0 text-[0.75em]"
                      style={{
                        backgroundColor: previewEditorTheme.tokens.gutter,
                        borderColor: previewEditorTheme.tokens.border,
                        color: previewEditorTheme.tokens.muted,
                      }}
                    >
                      <div style={{color: previewEditorTheme.tokens.gutterActive}}>1</div>
                      <div>2</div>
                      <div>3</div>
                      <div>4</div>
                    </div>
                    <div className="flex-1 min-w-0 py-2 overflow-x-auto whitespace-nowrap">
                      <div
                        className="px-2.5"
                        style={{backgroundColor: previewEditorTheme.tokens.activeLine}}
                      >
                        <span
                          className="font-semibold"
                          style={{color: previewEditorTheme.tokens.heading}}
                        >
                          # MarkFlow 语法与排版预览
                        </span>
                      </div>
                      <div className="px-2.5">
                        <span
                          className="font-semibold"
                          style={{color: previewEditorTheme.tokens.strong}}
                        >
                          **重点**
                        </span>{' '}
                        与{' '}
                        <span
                          className="rounded px-1"
                          style={{
                            backgroundColor: previewEditorTheme.tokens.codeBg,
                            color: previewEditorTheme.tokens.codeInk,
                          }}
                        >
                          `code`
                        </span>{' '}
                        及 <span style={{color: previewEditorTheme.tokens.math}}>$E=mc^2$</span>
                      </div>
                      <div className="px-2.5">
                        <span style={{color: previewEditorTheme.tokens.quote}}>&gt; 引用与 </span>
                        <span style={{color: previewEditorTheme.tokens.link}}>[文档规范]</span>
                        <span style={{color: previewEditorTheme.tokens.url}}>
                          (https://markflow.dev)
                        </span>
                      </div>
                      <div className="px-2.5">
                        <span style={{color: previewEditorTheme.tokens.keyword}}>const</span>{' '}
                        <span style={{color: previewEditorTheme.tokens.function}}>size</span>{' '}
                        <span style={{color: previewEditorTheme.tokens.operator}}>=</span>{' '}
                        <span style={{color: previewEditorTheme.tokens.number}}>
                          {typography.editor.fontSize}
                        </span>
                        <span style={{color: previewEditorTheme.tokens.punctuation}}>;</span>{' '}
                        <span style={{color: previewEditorTheme.tokens.comment}}>
                          {'// 实时预览'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* WCAG AA 对比度状态 + 自定义配色微调面板 */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[0.6875rem] text-ink-muted">
                      {editorContrastReport.inkRatio !== null
                        ? `正文对比度 ${editorContrastReport.inkRatio.toFixed(1)}:1 · ${
                            editorContrastReport.passesAa
                              ? '满足 WCAG AA'
                              : `低于 WCAG AA (${WCAG_AA_CONTRAST_MIN}:1)`
                          }`
                        : '编辑区自定义配色'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {previewEditorTheme.hasCustomOverrides ? (
                        <button
                          type="button"
                          onClick={resetEditorColorOverrides}
                          className="mf-button px-2 py-1 rounded-md border border-edge bg-surface-subtle hover:bg-surface-hover text-[0.6875rem] text-ink-secondary hover:text-ink transition-colors cursor-pointer"
                        >
                          恢复预设默认
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-expanded={overridePanelOpen}
                        onClick={() => setOverridePanelOpen((prev) => !prev)}
                        className="mf-button px-2 py-1 rounded-md border border-edge bg-surface-subtle hover:bg-surface-hover text-[0.6875rem] text-ink-secondary hover:text-ink transition-colors cursor-pointer"
                      >
                        {overridePanelOpen ? '收起配色微调' : '自定义配色微调'}
                      </button>
                    </div>
                  </div>

                  {editorContrastReport.warnings.length > 0 ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-warning-edge bg-warning-surface/60 px-3 py-2 text-[0.6875rem] text-warning-ink space-y-0.5"
                    >
                      <div className="font-medium">
                        对比度提醒（建议不低于 {WCAG_AA_CONTRAST_MIN}:1）
                      </div>
                      {editorContrastReport.warnings.map((warning) => (
                        <div key={warning.pair}>
                          {warning.label}：当前 {warning.ratio.toFixed(1)}:1
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {overridePanelOpen ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border border-edge bg-surface-subtle/40 p-2.5">
                      {EDITOR_OVERRIDE_FIELDS.map(({key, label}) => {
                        const rawValue = previewEditorTheme.tokens[key];
                        const colorValue = isValidEditorHexColor(rawValue) ? rawValue : '#000000';
                        const inputId = `editor-color-override-${key}`;
                        return (
                          <label
                            key={key}
                            htmlFor={inputId}
                            className="flex items-center gap-2 rounded-md border border-edge bg-canvas px-2 py-1.5 text-[0.6875rem] text-ink-secondary cursor-pointer"
                          >
                            <input
                              id={inputId}
                              type="color"
                              value={colorValue}
                              aria-label={`编辑区${label}`}
                              onChange={(event) =>
                                updateEditorColorOverride(key, event.target.value)
                              }
                              className="h-4 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                            />
                            <span className="min-w-0 truncate">
                              <span className="block truncate text-ink">{label}</span>
                              <span className="block font-mono text-[0.625rem] text-ink-subtle uppercase">
                                {colorValue}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* 全应用界面字体 + 编辑区字体与排版 */}
              <div className="pt-3 border-t border-edge/70 space-y-4">
                <div>
                  <h4 className="text-xs font-semibold text-ink">字体管理（工作台与编辑区）</h4>
                  <p className="text-[0.6875rem] text-ink-muted mt-0.5">
                    界面字体、编辑区字体与文档字体三域隔离，可分别配置。
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FontPickerRow
                    id="ui-font-preset"
                    label="工作台界面字体"
                    selection={typography.ui.font}
                    presets={UI_FONT_PRESETS}
                    placeholder="如 PingFang SC、Microsoft YaHei"
                    systemFonts={systemFonts}
                    onChange={(font) => updateUiTypography({font})}
                  />

                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-ink-secondary">
                      工作台界面缩放
                    </span>
                    <div
                      className="grid grid-cols-3 gap-1.5"
                      role="group"
                      aria-label="工作台界面缩放"
                    >
                      {UI_SCALE_OPTIONS.map((option) => {
                        const active = typography.ui.scale === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => updateUiTypography({scale: option.value})}
                            className={`mf-button px-2 py-2 rounded-lg border text-[0.6875rem] transition-colors cursor-pointer ${
                              active
                                ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                                : 'bg-surface-subtle/60 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <FontPickerRow
                  id="editor-font-preset"
                  label="编辑区字体"
                  selection={typography.editor.font}
                  presets={EDITOR_FONT_PRESETS}
                  placeholder="如 Fira Code、Maple Mono、LXGW WenKai Mono"
                  systemFonts={systemFonts}
                  onChange={(font) => updateEditorTypography({font})}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="editor-font-size"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        编辑区字号
                      </label>
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {typography.editor.fontSize}px
                      </span>
                    </div>
                    <input
                      id="editor-font-size"
                      type="range"
                      min={EDITOR_FONT_SIZE_MIN}
                      max={EDITOR_FONT_SIZE_MAX}
                      step={1}
                      value={typography.editor.fontSize}
                      onChange={(event) =>
                        updateEditorTypography({fontSize: Number(event.target.value)})
                      }
                      className="w-full accent-primary-bright"
                      aria-valuetext={`${typography.editor.fontSize}px`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="editor-line-height"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        编辑区行高
                      </label>
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {typography.editor.lineHeight.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id="editor-line-height"
                      type="range"
                      min={EDITOR_LINE_HEIGHT_MIN}
                      max={EDITOR_LINE_HEIGHT_MAX}
                      step={0.05}
                      value={typography.editor.lineHeight}
                      onChange={(event) =>
                        updateEditorTypography({
                          lineHeight: Math.round(Number(event.target.value) * 100) / 100,
                        })
                      }
                      className="w-full accent-primary-bright"
                      aria-valuetext={typography.editor.lineHeight.toFixed(2)}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 分区 2：当前文档呈现（纸面 / 代码块 / 图形 / 公式）与文档字体映射 */}
            <section
              id="settings-section-presentation"
              className="pt-5 border-t border-edge space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-ink">文档呈现</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  纸面与组件配色仅作用于当前文档并随文档保存，不污染文字撤销栈。
                </p>
              </div>

              {/* 纸面 */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-ink-secondary">纸面</div>
                <div className="grid grid-cols-2 gap-2">
                  {DOCUMENT_PAPER_LIST.map((palette) => {
                    const active = activePaper === palette.id;
                    return (
                      <button
                        key={palette.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onPaperThemeChange(palette.id)}
                        className={`mf-button flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                            : 'bg-surface-subtle/60 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-4 rounded border flex flex-col justify-center gap-0.5 px-1 shrink-0"
                            style={{
                              backgroundColor: palette.tokens.paper,
                              borderColor: palette.tokens.border,
                            }}
                          >
                            <span
                              className="block h-[2px] w-full rounded-full"
                              style={{backgroundColor: palette.tokens.ink}}
                            />
                            <span
                              className="block h-[2px] w-2/3 rounded-full"
                              style={{backgroundColor: palette.tokens.muted}}
                            />
                          </span>
                          <span className="truncate">{palette.label}</span>
                        </span>
                        {active ? (
                          <Check className="w-3.5 h-3.5 text-primary-ink shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 代码块 */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-ink-secondary">代码块</div>
                <div className="grid grid-cols-2 gap-2">
                  {CODE_PALETTE_LIST.map((palette) => {
                    const active = activeCode === palette.id;
                    return (
                      <button
                        key={palette.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onCodeThemeChange(palette.id)}
                        className={`mf-button flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                            : 'bg-surface-subtle/60 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-4 rounded border flex items-center justify-center gap-0.5 px-0.5 shrink-0"
                            style={{
                              backgroundColor: palette.tokens.bg,
                              borderColor: palette.tokens.border,
                            }}
                          >
                            <span
                              className="block w-1.5 h-1.5 rounded-full"
                              style={{backgroundColor: palette.tokens.keyword}}
                            />
                            <span
                              className="block w-1.5 h-1.5 rounded-full"
                              style={{backgroundColor: palette.tokens.string}}
                            />
                          </span>
                          <span className="truncate">{palette.label}</span>
                        </span>
                        {active ? (
                          <Check className="w-3.5 h-3.5 text-primary-ink shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 公式 */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-ink-secondary">公式</span>
                  <span className="text-[0.6875rem] text-ink-subtle">
                    MathML · SVG 独立呈现与块级底板
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {FORMULA_PALETTE_LIST.map((palette) => {
                    const active = activeFormula === palette.id;
                    const swatchBg = palette.followPaperInk
                      ? activePaperPalette.tokens.paper
                      : palette.tokens.blockBg;
                    const swatchBorder = palette.followPaperInk
                      ? activePaperPalette.tokens.border
                      : palette.tokens.blockBorder;
                    const swatchInk = palette.followPaperInk
                      ? activePaperPalette.tokens.ink
                      : palette.tokens.ink;
                    return (
                      <button
                        key={palette.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onFormulaThemeChange?.(palette.id)}
                        className={`mf-button flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                            : 'bg-surface-subtle/60 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-4 rounded border flex items-center justify-center shrink-0 text-[0.625rem] font-serif italic leading-none"
                            style={{
                              backgroundColor: swatchBg,
                              borderColor: swatchBorder,
                              color: swatchInk,
                            }}
                          >
                            fx
                          </span>
                          <span className="truncate">{palette.label}</span>
                        </span>
                        {active ? (
                          <Check className="w-3.5 h-3.5 text-primary-ink shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 图形 */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-ink-secondary">图形</span>
                  <span className="text-[0.6875rem] text-ink-subtle">
                    Mermaid · Graphviz · PlantUML 等图形引擎
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {DIAGRAM_THEME_OPTIONS.map((option) => {
                    const active = activeDiagram === option.id;
                    const swatch = DIAGRAM_THEME_PALETTES[option.id];
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onDiagramThemeChange(option.id)}
                        className={`mf-button flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                            : 'bg-surface-subtle/60 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-4 rounded border flex items-center justify-center px-1 shrink-0"
                            style={{
                              backgroundColor: swatch.nodeFill,
                              borderColor: swatch.nodeEdge,
                            }}
                          >
                            <span
                              className="block h-[2px] w-full rounded-full"
                              style={{backgroundColor: swatch.nodeInk}}
                            />
                          </span>
                          <span className="truncate">{option.label}</span>
                        </span>
                        {active ? (
                          <Check className="w-3.5 h-3.5 text-primary-ink shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 文档字体槽映射与新建文档默认 */}
              <div className="pt-3 border-t border-edge/70 space-y-4">
                <div>
                  <h4 className="text-xs font-semibold text-ink">文档字体映射与新建默认</h4>
                  <p className="text-[0.6875rem] text-ink-muted mt-0.5">
                    逻辑字体槽（sans / serif /
                    mono）实时作用于文档预览；默认字体族、字号与行高仅用于新建文档。
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-ink-secondary">
                    新建文档默认字体族
                  </span>
                  <div
                    className="grid grid-cols-3 gap-1.5"
                    role="group"
                    aria-label="新建文档默认字体族"
                  >
                    {DOC_FAMILY_OPTIONS.map((option) => {
                      const active = typography.document.defaultFamily === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateDocumentTypography({defaultFamily: option.value})}
                          className={`mf-button px-2 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                              : 'bg-surface-subtle/60 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FontPickerRow
                    id="doc-sans-font-preset"
                    label="无衬线字体槽"
                    selection={typography.document.sans}
                    presets={DOCUMENT_SANS_PRESETS}
                    placeholder="如 Noto Sans CJK SC"
                    systemFonts={systemFonts}
                    onChange={(sans) => updateDocumentTypography({sans})}
                  />
                  <FontPickerRow
                    id="doc-serif-font-preset"
                    label="衬线字体槽"
                    selection={typography.document.serif}
                    presets={DOCUMENT_SERIF_PRESETS}
                    placeholder="如 Source Han Serif SC"
                    systemFonts={systemFonts}
                    onChange={(serif) => updateDocumentTypography({serif})}
                  />
                  <FontPickerRow
                    id="doc-mono-font-preset"
                    label="等宽字体槽"
                    selection={typography.document.mono}
                    presets={DOCUMENT_MONO_PRESETS}
                    placeholder="如 JetBrains Mono"
                    systemFonts={systemFonts}
                    onChange={(mono) => updateDocumentTypography({mono})}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="doc-default-font-size"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        新建文档默认字号
                      </label>
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {typography.document.defaultFontSize}px
                      </span>
                    </div>
                    <input
                      id="doc-default-font-size"
                      type="range"
                      min={DOCUMENT_FONT_SIZE_MIN}
                      max={DOCUMENT_FONT_SIZE_MAX}
                      step={1}
                      value={typography.document.defaultFontSize}
                      onChange={(event) =>
                        updateDocumentTypography({defaultFontSize: Number(event.target.value)})
                      }
                      className="w-full accent-primary-bright"
                      aria-valuetext={`${typography.document.defaultFontSize}px`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="doc-default-line-height"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        新建文档默认行高
                      </label>
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {typography.document.defaultLineHeight.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id="doc-default-line-height"
                      type="range"
                      min={DOCUMENT_LINE_HEIGHT_MIN}
                      max={DOCUMENT_LINE_HEIGHT_MAX}
                      step={0.05}
                      value={typography.document.defaultLineHeight}
                      onChange={(event) =>
                        updateDocumentTypography({
                          defaultLineHeight: Math.round(Number(event.target.value) * 100) / 100,
                        })
                      }
                      className="w-full accent-primary-bright"
                      aria-valuetext={typography.document.defaultLineHeight.toFixed(2)}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 分区 3：当前文档纸张与导出 */}
            <section id="settings-section-export" className="pt-5 border-t border-edge space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-ink">纸张与导出</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  这份文档的纸张尺寸：分页预览、HTML 导出、打印 PDF 与 DOCX 用同一张纸。
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="paper-size"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  纸张大小
                </label>
                <select
                  id="paper-size"
                  value={paperSize}
                  onChange={(event) => onPaperSizeChange(event.target.value as PaperSize)}
                  className="w-full rounded-lg border border-edge-strong bg-canvas px-2.5 py-2 text-xs text-ink"
                >
                  {PAPER_SIZE_NAMES.map((name) => (
                    <option key={name} value={name}>
                      {name}（{PAPER_SIZES[name].widthMm}×{PAPER_SIZES[name].heightMm} mm）
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="image-quality"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    图片导出质量
                  </label>
                  <span className="text-xs font-mono tabular-nums text-ink-muted">
                    {qualityDraft}
                  </span>
                </div>
                <input
                  id="image-quality"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={qualityDraft}
                  onChange={(event) => setQualityDraft(Number(event.target.value))}
                  onPointerUp={commitQuality}
                  onKeyUp={commitQuality}
                  onBlur={commitQuality}
                  className="w-full accent-primary-bright"
                  aria-valuetext={String(qualityDraft)}
                />
                <p className="text-xs text-ink-muted">
                  默认 80。越大越清晰、文件越大；AVIF 的编码时间也随之上来。
                </p>
              </div>
            </section>
          </div>
        </div>

        {/* 底栏 */}
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-edge bg-surface-subtle/50 shrink-0">
          <span className="text-xs text-ink-subtle">设置更改实时生效</span>
          <Button variant="secondary" size="md" onClick={onClose}>
            完成
          </Button>
        </div>
      </div>
    </dialog>
  );
};

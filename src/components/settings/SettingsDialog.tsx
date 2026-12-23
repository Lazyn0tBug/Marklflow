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
import type {ThemeMode, ThemePreference, UiThemeDefinition} from '@/src/application/theme/types';
import {Button} from '../controls/Button';

/**
 * MarkFlow (墨流) 统一设置对话框
 *
 * 将工作台外观/排版偏好、当前文档呈现（纸面 / 代码块 / 图形 / 公式）与纸张导出参数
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

const NAV_ITEMS: readonly {
  id: SettingsSection;
  label: string;
  Icon: React.ComponentType<{className?: string}>;
}[] = [
  {id: 'workbench', label: '工作台', Icon: Monitor},
  {id: 'presentation', label: '文档呈现', Icon: Palette},
  {id: 'export', label: '纸张与导出', Icon: FileText},
];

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
  availableThemes,
  onThemeChange,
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
  const scrollPaneRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection);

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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-title"
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      onClose={() => {
        onClose();
        returnFocusRef?.current?.focus();
      }}
      className="mf-native-dialog m-auto w-[42rem] max-w-[calc(100vw-2rem)] max-h-[min(86dvh,46rem)] rounded-xl border border-edge-strong bg-surface p-0 text-ink overflow-hidden"
    >
      <div className="flex flex-col max-h-[min(86dvh,46rem)]">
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
                工作界面偏好与当前文档的纸面、代码块、图形及导出配置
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
                  仅影响工作界面，不改变文档预览纸面与导出样式。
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
            </section>

            {/* 分区 2：当前文档呈现（纸面 / 代码块 / 图形 / 公式） */}
            <section
              id="settings-section-presentation"
              className="pt-5 border-t border-edge space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-ink">文档呈现</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  仅作用于当前文档，随文档保存并同步至导出，不污染文字撤销栈。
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

import React, {useEffect, useRef, useState} from 'react';
import {Check, Palette} from 'lucide-react';
import {CODE_PALETTE_LIST, DOCUMENT_PAPER_LIST} from '@marklflow/engine';
import {
  DIAGRAM_THEME_OPTIONS,
  normalizeCodeTheme,
  normalizeDiagramTheme,
  normalizePaperTheme,
  type CodeThemeId,
  type DiagramThemeId,
  type PaperThemeId,
  type StoredPaperThemeId,
} from '@marklflow/engine/model';

/**
 * 预览工具栏「纸面与内容样式」紧凑弹层（§8H P5）。
 *
 * - 与顶栏工作界面主题弹层严格分离：本弹层仅控制当前文档的浅色纸面、代码块色系与图示主题（Mermaid / Graphviz），
 *   实时作用于流式/分页预览并随文档持久化及导出，不污染文字撤销栈，不改动工作界面外观。
 */

export interface PreviewStylePopoverProps {
  paperTheme: StoredPaperThemeId;
  codeTheme: CodeThemeId;
  diagramTheme: DiagramThemeId;
  onPaperThemeChange: (theme: PaperThemeId) => void;
  onCodeThemeChange: (theme: CodeThemeId) => void;
  onDiagramThemeChange: (theme: DiagramThemeId) => void;
}

export const PreviewStylePopover: React.FC<PreviewStylePopoverProps> = ({
  paperTheme,
  codeTheme,
  diagramTheme,
  onPaperThemeChange,
  onCodeThemeChange,
  onDiagramThemeChange,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const activePaper = normalizePaperTheme(paperTheme);
  const activeCode = normalizeCodeTheme(codeTheme);
  const activeDiagram = normalizeDiagramTheme(diagramTheme);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activePaperLabel =
    DOCUMENT_PAPER_LIST.find((item) => item.id === activePaper)?.label ?? '纯白';

  return (
    <div className="relative shrink-0" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="纸面与内容样式"
        title={`纸面与内容样式（当前纸面：${activePaperLabel}）`}
        className={`mf-button h-7 px-2 flex items-center gap-1.5 rounded-lg border text-[0.6875rem] transition-colors cursor-pointer ${
          open
            ? 'bg-primary-surface-deep/80 text-primary-ink-highlight border-primary-deep/60'
            : 'bg-surface-subtle/80 border-edge text-ink-muted hover:text-ink hover:bg-surface-hover'
        }`}
      >
        <Palette className="w-3.5 h-3.5 shrink-0" />
        <span>样式</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="纸面与内容样式"
          className="absolute right-0 top-full mt-1.5 z-40 w-64 rounded-lg border border-edge-strong bg-surface-elevated p-3 text-ink shadow-xl space-y-3"
        >
          <section className="space-y-1.5">
            <div className="text-[0.6875rem] font-medium text-ink-subtle">浅色纸面</div>
            <div className="grid grid-cols-2 gap-1.5">
              {DOCUMENT_PAPER_LIST.map((palette) => {
                const active = activePaper === palette.id;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onPaperThemeChange(palette.id)}
                    className={`mf-button flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                        : 'bg-surface-subtle/70 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full border shrink-0"
                        style={{
                          backgroundColor: palette.tokens.paper,
                          borderColor: palette.tokens.border,
                        }}
                      />
                      <span className="truncate">{palette.label}</span>
                    </span>
                    {active ? <Check className="w-3 h-3 text-primary-ink shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-1.5">
            <div className="text-[0.6875rem] font-medium text-ink-subtle">代码块</div>
            <div className="grid grid-cols-2 gap-1.5">
              {CODE_PALETTE_LIST.map((palette) => {
                const active = activeCode === palette.id;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onCodeThemeChange(palette.id)}
                    className={`mf-button flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                        : 'bg-surface-subtle/70 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full border shrink-0"
                        style={{
                          backgroundColor: palette.tokens.bg,
                          borderColor: palette.tokens.border,
                        }}
                      />
                      <span className="truncate">{palette.label}</span>
                    </span>
                    {active ? <Check className="w-3 h-3 text-primary-ink shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-1.5">
            <div className="text-[0.6875rem] font-medium text-ink-subtle">图示主题</div>
            <div className="grid grid-cols-2 gap-1.5">
              {DIAGRAM_THEME_OPTIONS.map((option) => {
                const active = activeDiagram === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onDiagramThemeChange(option.id)}
                    className={`mf-button flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary-surface-deep border-primary-deep/70 text-primary-ink-highlight font-medium'
                        : 'bg-surface-subtle/70 border-edge text-ink-secondary hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <span className="truncate">{option.label}</span>
                    {active ? <Check className="w-3 h-3 text-primary-ink shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          </section>

          <div className="pt-1.5 border-t border-edge text-[0.625rem] text-ink-subtle">
            仅作用于当前文档，随文档保存并同步至导出
          </div>
        </div>
      ) : null}
    </div>
  );
};

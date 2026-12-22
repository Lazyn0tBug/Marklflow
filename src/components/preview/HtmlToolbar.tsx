/**
 * MarkFlow (墨流) HTML 视图的工具栏
 *
 * 左边是**工具** ✓ ⇒⇒ 分页形态与公式引擎是这台视图的操作 ✓。
 * 右边是**状态** ✓ ⇒⇒ 同步联动是编辑器与这台视图之间的关系，不是操作 ✓。
 * 与编辑器工具栏同一行高 ✓ ⇒⇒ 两个视图的内容起点一致 ✓。
 */
import React from 'react';
import {ArrowUpDown} from 'lucide-react';
import type {
  CodeThemeId,
  MermaidThemeId,
  PaperThemeId,
  StoredPaperThemeId,
} from '@marklflow/engine/model';
import {PreviewStylePopover} from './PreviewStylePopover';

interface HtmlToolbarProps {
  previewMode: 'flow' | 'a4';
  onPreviewModeChange: (mode: 'flow' | 'a4') => void;
  mathMode: 'mathml' | 'svg';
  onMathModeToggle: (mode: 'mathml' | 'svg') => void;
  paperTheme: StoredPaperThemeId;
  codeTheme: CodeThemeId;
  mermaidTheme: MermaidThemeId;
  onPaperThemeChange: (theme: PaperThemeId) => void;
  onCodeThemeChange: (theme: CodeThemeId) => void;
  onMermaidThemeChange: (theme: MermaidThemeId) => void;
  /** 同步有对象才成立 ✓ ⇒⇒ 编辑器不在场时这一项不出现 ✓（设计 §2 ✓）。 */
  showSync: boolean;
  syncScroll: boolean;
  onToggleSyncScroll: () => void;
}

export const HtmlToolbar: React.FC<HtmlToolbarProps> = ({
  previewMode,
  onPreviewModeChange,
  mathMode,
  onMathModeToggle,
  paperTheme,
  codeTheme,
  mermaidTheme,
  onPaperThemeChange,
  onCodeThemeChange,
  onMermaidThemeChange,
  showSync,
  syncScroll,
  onToggleSyncScroll,
}) => {
  return (
    <div className="w-full min-h-[2.375rem] px-3 bg-surface/95 border-b border-edge flex items-center justify-between gap-2 text-ink select-none shrink-0 no-print">
      {/* 工具 ✓：分页形态与公式引擎 ✓。 */}
      <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto scrollbar-none py-1">
        {/* 模式分段：**两个都是二字，平行** ✓ ⇒⇒ 纯文字，不给一个选项配图标 ✓。 */}
        <div className="flex items-center p-0.5 rounded-lg bg-surface-subtle/80 border border-edge text-xs shrink-0">
          <button
            type="button"
            onClick={() => onPreviewModeChange('flow')}
            aria-pressed={previewMode === 'flow'}
            className={`mf-button px-2 py-0.5 rounded text-[0.6875rem] transition-colors ${
              previewMode === 'flow'
                ? 'bg-surface-elevated text-primary-ink-highlight font-medium'
                : 'text-ink-muted hover:text-ink'
            }`}
            title="流式：连续排布，不分页"
          >
            流式
          </button>
          <button
            type="button"
            onClick={() => onPreviewModeChange('a4')}
            aria-pressed={previewMode === 'a4'}
            className={`mf-button px-2 py-0.5 rounded text-[0.6875rem] transition-colors ${
              previewMode === 'a4'
                ? 'bg-surface-elevated text-primary-ink-highlight font-medium'
                : 'text-ink-muted hover:text-ink'
            }`}
            title="分页：按文档的纸张尺寸分页仿真"
          >
            分页
          </button>
        </div>

        <div className="w-px h-3.5 bg-edge shrink-0" />

        {/* 公式引擎分段：**与模式分段同一套形态** ✓ ⇒⇒ 两个选项都看得见 ✓。 */}
        <div className="flex items-center p-0.5 rounded-lg bg-surface-subtle/80 border border-edge text-xs shrink-0">
          <button
            type="button"
            onClick={() => onMathModeToggle('mathml')}
            aria-pressed={mathMode === 'mathml'}
            className={`mf-button px-2 py-0.5 rounded text-[0.6875rem] font-mono transition-colors ${
              mathMode === 'mathml'
                ? 'bg-surface-elevated text-primary-ink-highlight font-medium'
                : 'text-ink-muted hover:text-ink'
            }`}
            title="原生 MathML：公式直接写入文档，可被阅读器读取"
          >
            MathML
          </button>
          <button
            type="button"
            onClick={() => onMathModeToggle('svg')}
            aria-pressed={mathMode === 'svg'}
            className={`mf-button px-2 py-0.5 rounded text-[0.6875rem] font-mono transition-colors ${
              mathMode === 'svg'
                ? 'bg-surface-elevated text-primary-ink-highlight font-medium'
                : 'text-ink-muted hover:text-ink'
            }`}
            title="SVG 矢量：公式按矢量渲染"
          >
            SVG
          </button>
        </div>
      </div>

      {/* 文档呈现样式与同步状态 ✓：置右避免被左侧横向滚动裁剪弹层 ✓。 */}
      <div className="flex items-center gap-1.5 shrink-0">
        <PreviewStylePopover
          paperTheme={paperTheme}
          codeTheme={codeTheme}
          mermaidTheme={mermaidTheme}
          onPaperThemeChange={onPaperThemeChange}
          onCodeThemeChange={onCodeThemeChange}
          onMermaidThemeChange={onMermaidThemeChange}
        />
        {showSync && (
          <>
            <div className="w-px h-3.5 bg-edge shrink-0" />
            <button
              type="button"
              onClick={onToggleSyncScroll}
              aria-label={syncScroll ? '双向同步滚动：已开启' : '双向同步滚动：已暂停'}
              title={syncScroll ? '双向同步滚动：已开启' : '双向同步滚动：已暂停'}
              className={`mf-button w-7 h-7 shrink-0 flex items-center justify-center rounded border transition-colors ${
                syncScroll
                  ? 'bg-primary-surface-deep/80 text-primary-ink-highlight border border-primary-deep/60 shadow-xs'
                  : 'border-transparent text-ink-subtle hover:text-ink hover:bg-surface-hover'
              }`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
            <div className="hidden lg:flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-surface-subtle/80 border border-edge text-[0.6875rem] text-ink-muted">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  syncScroll ? 'bg-primary-ink animate-pulse' : 'bg-ink-subtle'
                }`}
              />
              <span className="font-mono text-[0.625rem]">
                {syncScroll ? '编辑器 ⇋ 预览 同步' : '视图独立滚动'}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

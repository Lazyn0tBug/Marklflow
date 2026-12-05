/**
 * MarkFlow (墨流) 核心编辑器组件
 * 对应设计方案第 4 章：行号、编辑工具栏、格式快捷指令、分页断点插入与中文 IME 保护
 * 支持与 HTML 渲染视窗双向精准同步滚动与联动锁保护
 */

import React, {useRef, useLayoutEffect, useImperativeHandle, useState} from 'react';
import {
  editorAlignedLineAt,
  editorGeometry,
  invalidateEditorGeometry,
  setEditorComposing,
  type EditorGeometry,
} from '../workspace/sourceScroll';
import {measureAt, placementTop} from '../../core/model/sourceLayout';
import {generateMarkdownTable} from '../../core/parse/markdown';

/**
 * **编辑器对外的把手** ✓ ⇒⇒ 应用要挪编辑器时用它 ✓ ⇒⇒ ⇒④
 *
 * **滚动位置归编辑器所有** ✓ ⇒⇒ 它自己写 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 应用不再直接写 DOM 的滚动位置 ✓ ⇒⇒ ⇒④
 */
export interface EditorHandle {
  /**
   * **按事实放编辑器** ✓ ⇒⇒ 第 line 行的行首加上 pixel ⇒⇒ ⇒④（`INV-SYNC-13` ✓）
   */
  place(line: number, pixel: number): void;
  /**
   * **量编辑器** ✓ ⇒⇒ 行、行内偏移、中心行 ⇒⇒ ⇒④
   *
   * **位置取自实际排布** ✓ ⇒⇒ 不用几何模型推算 ⇒⇒ ⇒④（`INV-SYNC-4` ✓）
   */
  measure(): {line: number; pixel: number; center: number};
}

interface EditorProps {
  sessionId?: string;
  softWrap?: boolean;
  value: string;
  onChange: (newValue: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  handleRef?: React.RefObject<EditorHandle | null>;
  /**
   * **视口动了** ✓ ⇒⇒ 只说"我变了"，不带位置 ⇒⇒ ⇒④
   *
   * **为什么不再报来源** ✓ ⇒⇒ 位置同步只认输入视图上的视口变化 ⇒⇒ ⇒④（`INV-SYNC-7` ✓）
   * ⇒⇒ ⇒⇒ 来源由门限判断 ⇒⇒ 面板不必再记账 ⇒⇒ ⇒④
   */
  onScroll?: () => void;
  /**
   * **事实里的位置** ✓ ⇒⇒ 几何变了按它重新放置自己 ✓ ⇒⇒ ⇒④（`INV-SYNC-13` ✓）
   *
   * **要的是当下的那份** ✓ ⇒⇒ 事实随时在变 ⇒⇒ ⇒④
   */
  fact?: () => {line: number; pixel: number} | undefined;
  /**
   * **自己的几何变了** ✓ ⇒⇒ 事实要重新量一次章节 ⇒⇒ ⇒④（`INV-SYNC-9` ✓）
   */
  onGeometryChange?: () => void;
  /**
   * **合成开始/结束** ✓ ⇒⇒ 应用据此判断输入与滚动是否撞上 ✓ ⇒⇒ ⇒④
   *
   * **为什么由编辑器说** ✓ ⇒⇒ 只有它知道合成期 ✓ ⇒⇒ ⇒④
   */
  onComposition?: (active: boolean) => void;
  maxWidth?: number | 'full';
}

export const Editor: React.FC<EditorProps> = ({
  value,
  sessionId,
  softWrap = true,
  onChange,
  onUndo,
  onRedo,
  textareaRef: externalTextareaRef,
  handleRef,
  onScroll,
  onComposition,
  fact,
  onGeometryChange,
  maxWidth = 1024,
}) => {
  const internalTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeTextareaRef = externalTextareaRef || internalTextareaRef;
  const lineNumbersRef = useRef<HTMLDivElement>(null);

  const composing = useRef(false);
  const [composition, setComposition] = useState<string | null>(null);
  const refreshLayout = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const editor = activeTextareaRef.current;
    setComposition(null);
    return () => {
      composing.current = false;
      if (editor) setEditorComposing(editor, false);
    };
  }, [sessionId, activeTextareaRef]);
  const lastLayout = useRef<
    | {
        value: string;
        geometry: EditorGeometry;
        sessionId: string | undefined;
        /** **视口高度** ✓ ⇒⇒ 高度变了中心就变了 ⇒⇒ ⇒④（`INV-SYNC-9` ✓） */
        height: number;
      }
    | undefined
  >(undefined);
  useLayoutEffect(() => {
    const textarea = activeTextareaRef.current,
      gutter = lineNumbersRef.current;
    if (!textarea || !gutter) return;
    let frame: number | undefined;
    const update = () => {
      frame = undefined;
      if (composing.current) return;
      const previous = lastLayout.current,
        geometry = editorGeometry(textarea);
      const style = getComputedStyle(textarea);
      gutter.style.height = textarea.clientHeight + 'px';
      gutter.style.paddingTop = geometry.paddingTop + 'px';
      gutter.style.paddingBottom = (parseFloat(style.paddingBottom) || 0) + 'px';
      /**
       * **视口高度变了 ⇒⇒ 中心就变了 ⇒⇒ 章节要重算** ✓ ⇒⇒ ⇒④（`INV-SYNC-9` ✓）
       *
       * **高度不在几何里** ⇒⇒ 排布没变 ⇒⇒ 只是中心挪了 ⇒⇒ ⇒④
       */
      const heightChanged =
        previous !== undefined &&
        previous.sessionId === sessionId &&
        previous.height !== textarea.clientHeight;
      if (previous?.sessionId === sessionId && previous?.geometry === geometry && !heightChanged)
        return;
      /**
       * **内容没变 ⇒⇒ 按事实放回** ✓ ⇒⇒ 几何变了 ⇒⇒ 逻辑行不变 ⇒⇒ ⇒④（`INV-SYNC-13` ✓）
       *
       * **刚挂上来也要放** ✓ ⇒⇒ 面板重新显示 ⇒⇒ 按当前状态对齐 ⇒⇒ ⇒④（设计 §4.3.9 ✓）
       * ⇒⇒ ⇒⇒ 没有上一份排布 ⇒⇒ 没有可还原的位置 ⇒⇒ 由事实给 ⇒⇒ ⇒④
       *
       * **内容变了不放** ✓ ⇒⇒ 光标在哪就是哪 ⇒⇒ ⇒④
       */
      if (previous === undefined || previous.value === value) {
        /*
         * **按事实还原** ✓ ⇒ ⇒ 还原的是逻辑位置 ✓ ⇒ ⇒ 换算成新几何下的像素 ✓ ⇒ ⇒ ⇒④
         *
         * **事实是上层给的** ✓ ⇒ ⇒ 编辑器只管自己的滚动位置 ✓ ⇒ ⇒ ⇒④（`INV-SYNC-13` ✓）
         */
        const position = fact?.();
        if (position) {
          const restored = placementTop(position.line, position.pixel, geometry);
          textarea.scrollTop = restored;
          // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒ ⇒④
          gutter.scrollTop = textarea.scrollTop;
        }
      }
      /**
       * **几何变了 ⇒ ⇒ 事实要重新量一次** ✓ ⇒⇒ 视口高度变了中心就变 ⇒⇒ 章节会跟着变 ⇒⇒ ⇒④
       *
       * **报的是"我变了"，不是位置** ✓ ⇒⇒ 位置由事实自己量 ⇒⇒ ⇒④（`INV-SYNC-15` ✓）
       */
      onGeometryChange?.();
      lastLayout.current = {
        value,
        geometry,
        sessionId,
        height: textarea.clientHeight,
      };
      Array.from(gutter.children).forEach((row, index) => {
        if (row instanceof HTMLElement) {
          row.style.height =
            (geometry.lineTops?.[index + 1] ?? 0) - (geometry.lineTops?.[index] ?? 0) + 'px';
          row.style.lineHeight = geometry.lineHeight + 'px';
        }
      });
      gutter.scrollTop = textarea.scrollTop;
    };
    const schedule = () => {
      if (frame === undefined) frame = requestAnimationFrame(update);
    };
    refreshLayout.current = schedule;
    update();
    const observer = new ResizeObserver(schedule);
    observer.observe(textarea);
    const attributes = new MutationObserver(schedule);
    attributes.observe(textarea, {attributes: true, attributeFilter: ['style', 'class']});
    const fontsChanged = () => {
      invalidateEditorGeometry(textarea);
      schedule();
    };
    document.fonts?.addEventListener('loadingdone', fontsChanged);
    return () => {
      refreshLayout.current = () => {};
      observer.disconnect();
      attributes.disconnect();
      document.fonts?.removeEventListener('loadingdone', fontsChanged);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [value, maxWidth, activeTextareaRef, sessionId, softWrap]);

  const lines = value.split('\n');
  const lineCount = lines.length;

  /** **量一次排布** ✓ ⇒⇒ 输入之后按最新的一行量 ⇒⇒ ⇒④ */
  const measureLayout = () => {
    refreshLayout.current();
  };

  useImperativeHandle(
    handleRef,
    () => ({
      /**
       * **量编辑器** ✓ ⇒⇒ 行、行内偏移、中心行 ⇒⇒ ⇒④
       *
       * **行内偏移取自实际排布** ✓ ⇒⇒ 不用几何模型推算 ⇒⇒ ⇒④（`INV-SYNC-4` ✓）
       */
      measure() {
        const textarea = activeTextareaRef.current;
        if (!textarea) return {line: 1, pixel: 0, center: 1};
        const geometry = editorGeometry(textarea),
          top = measureAt(textarea.scrollTop, geometry);
        return {
          line: top.line,
          pixel: top.pixel,
          center: editorAlignedLineAt(textarea.scrollTop + textarea.clientHeight / 2, geometry),
        };
      },
      /**
       * **按事实放编辑器** ✓ ⇒⇒ 第 line 行的行首加上 pixel ⇒⇒ ⇒④（`INV-SYNC-13` ✓）
       *
       * **pixel 由事实给、夹在当前行高以内** ✓ ⇒⇒ 几何是编辑器自己的 ⇒⇒ ⇒④
       */
      place(line: number, pixel: number) {
        const textarea = activeTextareaRef.current;
        if (!textarea) return;
        const geometry = editorGeometry(textarea);
        textarea.scrollTop = placementTop(line, pixel, geometry);
        const landed = textarea.scrollTop;
        // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒ ⇒④
        if (lineNumbersRef.current) lineNumbersRef.current.scrollTop = landed;
      },
    }),
    [activeTextareaRef],
  );

  // 同步行号及向外通知编辑器滚动进度
  const handleScroll = () => {
    const textarea = activeTextareaRef.current;
    if (textarea && lineNumbersRef.current) {
      if (composing.current) return;
      const geometry = editorGeometry(textarea),
        layout = lastLayout.current;
      if (layout && layout.geometry !== geometry) {
        /**
         * **几何变了 ⇒ ⇒ 排布要重算** ✓ ⇒⇒ ⇒④
         *
         * **为什么还要往下报** ⇒⇒ 这一次滚动可能是读者的 ⇒⇒ 几何重算会把位置还回去 ⇒⇒ ⇒④
         * ⇒⇒ ⇒⇒ 不报 ⇒⇒ 事实停在旧位置 ⇒⇒ 还原按旧位置走 ⇒⇒ 读者的滚动被撤掉 ⇒⇒ ⇒④
         */
        refreshLayout.current();
      }
      // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒ ⇒④
      lineNumbersRef.current.scrollTop = textarea.scrollTop;
      /**
       * **视口动了就说一声** ✓ ⇒⇒ 不带位置 ⇒⇒ ⇒④（`INV-SYNC-15` ✓）
       *
       * **报不报算数由上层定** ⇒⇒ 上层按输入视图判断 ⇒⇒ 这里不猜 ⇒⇒ ⇒④
       */
      onScroll?.();
    }
  };

  const insertTextAtCursor = (before: string, after: string = '', defaultText: string = '') => {
    const textarea = activeTextareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = value.substring(start, end) || defaultText;

    const replacement = before + selected + after;
    const newValue = value.substring(0, start) + replacement + value.substring(end);
    onChange(newValue);

    setTimeout(() => {
      textarea.focus();
      const newCursorPos = start + before.length + selected.length;
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (composing.current || e.nativeEvent.isComposing) return;
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key))
      measureLayout();
    // 快捷键支持: Ctrl/Cmd + B, Ctrl/Cmd + I, Ctrl/Cmd + Z
    if ((e.ctrlKey || e.metaKey) && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      const textarea = activeTextareaRef.current;
      if (!textarea) return;
      const end = e.key === 'End',
        position = end ? value.length : 0;
      textarea.setSelectionRange(position, position);
      textarea.scrollTo({top: end ? textarea.scrollHeight : 0, behavior: 'instant'});
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
      e.preventDefault();
      insertTextAtCursor('**', '**', '粗体文本');
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
      e.preventDefault();
      insertTextAtCursor('*', '*', '斜体文本');
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
      if (e.shiftKey) {
        e.preventDefault();
        if (onRedo) onRedo();
      } else {
        e.preventDefault();
        if (onUndo) onUndo();
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      insertTextAtCursor('[', '](https://example.com)', '链接描述');
    } else if (
      ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 't' || e.key === 'T')) ||
      (e.altKey && (e.key === 't' || e.key === 'T'))
    ) {
      e.preventDefault();
      insertTextAtCursor(generateMarkdownTable(3, 3));
    } else if (e.key === 'Tab') {
      e.preventDefault();
      insertTextAtCursor('  ');
    }
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-neutral-950 border-r border-neutral-800 text-neutral-100 overflow-hidden no-print">
      {/* Editor Centered Container respecting maxWidth; the view clearance comes from mf-view. */}
      <div className="mf-view flex-1 flex justify-center overflow-hidden bg-neutral-950">
        <div
          className="w-full h-full flex overflow-hidden relative font-mono text-sm border-x border-neutral-900/50 bg-neutral-950"
          style={{
            maxWidth: maxWidth === 'full' ? '100%' : `${maxWidth}px`,
          }}
        >
          {/* Line Numbers Bar: the width follows the digit count, not the window. */}
          <div
            ref={lineNumbersRef}
            data-line-numbers
            className="text-right select-none bg-neutral-950 text-neutral-600 font-mono text-xs border-r border-neutral-900 overflow-hidden leading-6 shrink-0"
            style={{width: `calc(${String(lineCount).length}ch + 0.5rem)`}}
          >
            {Array.from({length: lineCount}).map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>

          {/* Text Area */}
          <textarea
            ref={activeTextareaRef as React.RefObject<HTMLTextAreaElement>}
            value={composition ?? value}
            onChange={(e) => {
              // 合成中的文本先留在本地，合成结束才提交：否则一次输入会变成多次修订。
              if (composing.current) {
                setComposition(e.target.value);
                return;
              }
              onChange(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            onScroll={handleScroll}
            onWheel={measureLayout}
            onPointerDown={measureLayout}
            onPointerMove={(event) => {
              if (event.buttons === 1) measureLayout();
            }}
            wrap={softWrap ? 'soft' : 'off'}
            style={{
              whiteSpace: softWrap ? 'pre-wrap' : 'pre',
              overflowWrap: softWrap ? 'anywhere' : 'normal',
              wordBreak: 'normal',
              overflowY: 'scroll',
              minWidth: 0,
            }}
            onCompositionStart={() => {
              composing.current = true;
              const editor = activeTextareaRef.current;
              if (editor) setEditorComposing(editor, true);
              onComposition?.(true);
            }}
            onCompositionEnd={(e) => {
              composing.current = false;
              setComposition(null);
              onComposition?.(false);
              const editor = activeTextareaRef.current;
              if (editor) setEditorComposing(editor, false);
              onChange(e.currentTarget.value);
              refreshLayout.current();
            }}
            aria-label="Markdown 编辑器"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            placeholder="在此键入 Markdown 正文..."
            className="mf-source-inset flex-1 h-full resize-none bg-transparent text-neutral-200 outline-none leading-6 font-mono overflow-y-auto selection:bg-primary-surface/60 selection:text-primary-ink-bright"
          />
        </div>
      </div>
    </div>
  );
};

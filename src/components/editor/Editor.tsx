/**
 * MarkFlow (墨流) 核心编辑器组件
 * 对应设计方案第 4 章：行号、编辑工具栏、格式快捷指令、分页断点插入与中文 IME 保护
 * 支持与 HTML 渲染视窗双向精准同步滚动与联动锁保护
 */

import React, {useRef, useLayoutEffect, useImperativeHandle, useState} from 'react';
import {
  clearEditorAnchor,
  createScrollOwner,
  editorAlignedLineAt,
  editorAnchor,
  editorGeometry,
  invalidateEditorGeometry,
  setEditorAnchor,
  setEditorComposing,
  sourceAnchorAt,
  sourceAnchorTop,
  type EditorGeometry,
  type ScrollHandle,
} from '../workspace/sourceScroll';
import {measureAt, placementTop} from '../../core/model/sourceLayout';
import {generateMarkdownTable} from '../../core/parse/markdown';
import type {ScrollOrigin} from '../../application/sync/positionTruth';

/**
 * **编辑器对外的把手** ✓ ⇒⇒ 应用要挪编辑器时用它 ✓ ⇒⇒ ⇒④
 *
 * **滚动位置归编辑器所有** ✓ ⇒⇒ 它自己写 ✓ ⇒⇒ 同时更新锚点 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 应用不再直接写 DOM 的滚动位置 ✓ ⇒⇒ ⇒④
 */
export interface EditorHandle extends ScrollHandle {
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
   * **这次滚动是谁的，以及用户在看第几行** ✓ ⇒⇒ ⇒④
   *
   * **回报的是行，不是像素** ✓ ⇒⇒ 换算是编辑器自己的事 ✓ ⇒⇒ ⇒④
   * **line** ✓ ⇒⇒ 视口顶部对着的那一行 ✓ ⇒⇒ **center** ✓ ⇒⇒ 视口中心对着的那一行 ✓ ⇒⇒ ⇒④
   */
  onScroll?: (report: {origin: ScrollOrigin; line: number; center: number}) => void;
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
  maxWidth = 1024,
}) => {
  const internalTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeTextareaRef = externalTextareaRef || internalTextareaRef;
  const lineNumbersRef = useRef<HTMLDivElement>(null);

  const composing = useRef(false);
  const [composition, setComposition] = useState<string | null>(null);
  const directScroll = useRef(false);
  const refreshLayout = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const editor = activeTextareaRef.current;
    setComposition(null);
    // **换文档 ⇒ ⇒ 锚点作废** ✓ ⇒⇒ 新文档的位置由应用给 ✓ ⇒⇒ ⇒④
    if (editor) clearEditorAnchor(editor);
    return () => {
      composing.current = false;
      directScroll.current = false;
      if (editor) setEditorComposing(editor, false);
    };
  }, [sessionId, activeTextareaRef]);
  const lastLayout = useRef<
    {value: string; geometry: EditorGeometry; sessionId: string | undefined} | undefined
  >(undefined);
  useLayoutEffect(() => {
    const textarea = activeTextareaRef.current,
      gutter = lineNumbersRef.current;
    if (!textarea || !gutter) return;
    let frame: number | undefined;
    const update = () => {
      frame = undefined;
      if (composing.current) return;
      directScroll.current = false;
      const previous = lastLayout.current,
        geometry = editorGeometry(textarea);
      const style = getComputedStyle(textarea);
      gutter.style.height = textarea.clientHeight + 'px';
      gutter.style.paddingTop = geometry.paddingTop + 'px';
      gutter.style.paddingBottom = (parseFloat(style.paddingBottom) || 0) + 'px';
      if (previous?.sessionId === sessionId && previous?.geometry === geometry) return;
      if (previous?.sessionId === sessionId && previous?.value === value) {
        /*
         * **按锚点还原** ✓ ⇒ ⇒ 还原的是逻辑位置 ✓ ⇒ ⇒ 换算成新几何下的像素 ✓ ⇒ ⇒ ⇒④
         *
         * **锚点是模块里的那一份** ✓ ⇒ ⇒ 用户滚动与应用放置都写它 ✓ ⇒ ⇒ 这里读到的
         * ⇒ ⇒ 一定是**当前该在的地方** ✓ ⇒ ⇒ ⇒④
         */
        const anchor = editorAnchor(textarea);
        if (anchor) {
          // **这一下也是程序写的** ✓ ⇒⇒ 不是用户又滚了一次 ✓ ⇒⇒ ⇒④
          const restored = sourceAnchorTop(anchor, geometry);
          textarea.scrollTop = restored;
          /**
           * **记下浏览器真正取到的那个值** ✓ ⇒⇒ 浏览器会夹住 ⇒⇒ 记夹住的那个 ⇒⇒ ⇒④
           *
           * **为什么不能记自己写下去的那个** ✓ ⇒⇒ 夹住以后两者对不上 ⇒⇒ ⇒④
           * ⇒⇒ ⇒⇒ 对不上就被判成读者的滚动 ⇒⇒ 程序自己的落位成了新意图 ⇒⇒ ⇒④
           */
          owner.notePlacement(textarea.scrollTop);
          // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒ ⇒④
          gutter.scrollTop = textarea.scrollTop;
        }
      }
      lastLayout.current = {
        value,
        geometry,
        sessionId,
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

  const markScrollIntent = () => {
    directScroll.current = true;
    refreshLayout.current();
  };

  /*
   * **应用放下的那一次滚动** ✓ ⇒⇒ 下一次滚动事件是**应用自己的** ✓ ⇒⇒ ⇒④
   *
   * **为什么记在这里** ✓ ⇒⇒ 只有组件知道自己写没写过 ✓ ⇒⇒ 应用不用比对位置来猜 ✓ ⇒⇒ ⇒④
   */
  const owner = useRef(createScrollOwner()).current;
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
        // **锚点跟着这次放置走** ✓ ⇒⇒ 谁挪了滚动谁改它 ✓ ⇒⇒ ⇒④
        setEditorAnchor(textarea, sourceAnchorAt(landed, geometry));
        owner.notePlacement(landed);
        // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒ ⇒④
        if (lineNumbersRef.current) lineNumbersRef.current.scrollTop = landed;
      },
      placePixel(top: number) {
        const textarea = activeTextareaRef.current;
        if (!textarea) return;
        const geometry = editorGeometry(textarea);
        textarea.scrollTop = top;
        /**
         * **落定之后才记账** ✓ ⇒⇒ 记浏览器真正取到的那个值 ⇒⇒ ⇒④
         *
         * **为什么不再自己夹** ⇒⇒ 浏览器会夹 ⇒⇒ 夹完再读回来就是实际值 ⇒⇒ ⇒④
         * ⇒⇒ ⇒④ 记下的与回报的是同一个 ⇒⇒ 判身份是等值比较 ⇒⇒ ⇒④
         */
        const landed = textarea.scrollTop;
        // **锚点跟着这次放置走** ✓ ⇒⇒ 谁挪了滚动谁改它 ✓ ⇒⇒ ⇒④
        setEditorAnchor(textarea, sourceAnchorAt(landed, geometry));
        owner.notePlacement(landed);
        // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒ ⇒④
        if (lineNumbersRef.current) lineNumbersRef.current.scrollTop = landed;
      },
      lineAt() {
        const textarea = activeTextareaRef.current;
        if (!textarea) return 1;
        return editorAlignedLineAt(textarea.scrollTop, editorGeometry(textarea));
      },
    }),
    [activeTextareaRef],
  );

  // 同步行号及向外通知编辑器滚动进度
  const handleScroll = () => {
    const textarea = activeTextareaRef.current;
    if (textarea && lineNumbersRef.current) {
      if (composing.current) return;
      /*
       * **这次滚动是谁的** ✓ ⇒⇒ 自己写的那一下 ⇒⇒ 程序写的 ✓ ⇒⇒ 不作同步源 ✓ ⇒⇒ ⇒④
       * **别的一律算用户的** ✓ ⇒⇒ 拖滚动条、滚轮、键盘都算 ✓ ⇒⇒ ⇒④
       */
      const origin: ScrollOrigin = owner.originOf(textarea.scrollTop);
      const geometry = editorGeometry(textarea),
        layout = lastLayout.current;
      const line = editorAlignedLineAt(textarea.scrollTop, geometry);
      const center = editorAlignedLineAt(textarea.scrollTop + textarea.clientHeight / 2, geometry);
      if (layout && layout.geometry !== geometry) {
        if (directScroll.current) {
          setEditorAnchor(textarea, sourceAnchorAt(textarea.scrollTop, geometry));
          onScroll?.({origin, line, center});
        }
        refreshLayout.current();
        return;
      }
      if (layout) setEditorAnchor(textarea, sourceAnchorAt(textarea.scrollTop, geometry));
      lineNumbersRef.current.scrollTop = textarea.scrollTop;
      if (onScroll) onScroll({origin, line, center});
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
      markScrollIntent();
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
            onWheel={markScrollIntent}
            onPointerDown={markScrollIntent}
            onPointerMove={(event) => {
              if (event.buttons === 1) markScrollIntent();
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

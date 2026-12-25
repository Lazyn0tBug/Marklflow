/**
 * MarkFlow (墨流) 核心编辑器组件
 * 对应设计方案第 4 章：行号、编辑工具栏、格式快捷指令、分页断点插入与中文 IME 保护
 * 支持与 HTML 渲染视窗双向精准同步滚动与联动锁保护
 */

import React, {useRef, useLayoutEffect, useImperativeHandle, useState} from 'react';
import {editorAlignedLineAt, type EditorGeometry} from '../workspace/sourceScroll';
import type {EditorReadings} from '../../application/layout/readings';
import {
  alignLayer,
  measureSourceLayer,
  sameMeasurement,
  SOURCE_PROBE,
  SOURCE_ROWS,
  type MeasuredSource,
} from './sourceMeasure';
import {measureAt, placementTop, insertAtSelection} from '@marklflow/engine/model';
import {generateMarkdownTable} from '@marklflow/engine/parse';

import {editorShortcut} from '../../application/workspace/editorShortcuts';
import type {EditorCommands} from '../../application/workspace/editorCommands';

/**
 * **编辑器对外的把手** ✓ ⇒⇒ 应用要挪编辑器时用它 ✓ ⇒⇒⇒④
 *
 * **滚动位置归编辑器所有** ✓ ⇒⇒ 它自己写 ✓ ⇒⇒⇒④
 * ⇒⇒ 应用不再直接写 DOM 的滚动位置 ✓ ⇒⇒⇒④
 *
 * **形状出自两个端口** ⇒⇒ 编辑器读数（`application/layout/readings.ts`）＋ 编辑命令（`application/workspace/editorCommands.ts`）⇒⇒
 * 这里是它们的实现 ⇒⇒ 应用不拿 textarea ⇒⇒⇒④
 */
export type EditorHandle = EditorReadings & EditorCommands;

interface EditorProps {
  sessionId?: string;
  softWrap?: boolean;
  value: string;
  onChange: (newValue: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  handleRef?: React.RefObject<EditorHandle | null>;
  /**
   * **视口动了** ✓ ⇒⇒ 只说"我变了"，不带位置 ⇒⇒⇒④
   *
   * **为什么不再报来源** ✓ ⇒⇒ 位置同步只认输入视图上的视口变化 ⇒⇒⇒④（`INV-SYNC-7` ✓）
   * ⇒⇒ 来源由门限判断 ⇒⇒ 面板不必再记账 ⇒⇒⇒④
   */
  onScroll?: () => void;
  /**
   * **事实里的位置** ✓ ⇒⇒ 几何变了按它重新放置自己 ✓ ⇒⇒⇒④（`INV-SYNC-13` ✓）
   *
   * **要的是当下的那份** ✓ ⇒⇒ 事实随时在变 ⇒⇒⇒④
   */
  fact?: () => {line: number; pixel: number} | undefined;
  /**
   * **自己的几何变了** ✓ ⇒⇒ 事实要重新量一次章节 ⇒⇒⇒④（`INV-SYNC-9` ✓）
   */
  onGeometryChange?: () => void;
  /**
   * **合成开始/结束** ✓ ⇒⇒ 应用据此判断输入与滚动是否撞上 ✓ ⇒⇒⇒④
   *
   * **为什么由编辑器说** ✓ ⇒⇒ 只有它知道合成期 ✓ ⇒⇒⇒④
   */
  onComposition?: (active: boolean) => void;
  maxWidth?: number | 'full';
  /** 编辑区排版指纹（字体、字号或行高变化时立即触发替身重测与行号同步）。 */
  typographyKey?: string;
}

export const Editor: React.FC<EditorProps> = ({
  value,
  sessionId,
  softWrap = true,
  onChange,
  onUndo,
  onRedo,
  handleRef,
  onScroll,
  onComposition,
  fact,
  onGeometryChange,
  maxWidth = 1024,
  typographyKey,
}) => {
  const activeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  /**
   * **替身** ⇒⇒ 与 textarea 共用样式类、由浏览器排版的那一层 ⇒⇒ 几何从它量 ⇒⇒⇒④（`sourceMeasure.ts`）
   */
  const layerRef = useRef<HTMLDivElement>(null);
  /** **上一次量到的** ⇒⇒ 数不变就沿用同一个对象 ⇒⇒ */
  const measured = useRef<MeasuredSource | undefined>(undefined);
  /** **观察器叫醒过** ⇒⇒ 下一次取几何时重量 ⇒⇒ 没叫醒就沿用 ⇒⇒ */
  const stale = useRef(true);

  const composing = useRef(false);
  const onCompositionRef = useRef(onComposition);
  onCompositionRef.current = onComposition;
  const [composition, setComposition] = useState<string | null>(null);
  const refreshLayout = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    setComposition(null);
    return () => {
      if (composing.current) {
        composing.current = false;
        onCompositionRef.current?.(false);
      }
    };
  }, [sessionId, activeTextareaRef]);
  /**
   * **当下的几何** ⇒⇒ 每次都先对齐真身 ⇒⇒ 盒子变了就重量 ⇒⇒ 合成期间沿用（合成中的文本不是提交的文本）⇒⇒⇒④
   *
   * **为什么每次都对齐** ⇒⇒ 观察器是"叫醒" ⇒⇒ 它下一帧才响 ⇒⇒⇒④
   * ⇒⇒ 而这一帧里应用可能已经在用**旧几何**量位置 ⇒⇒ 量出来的行与像素是错的 ⇒⇒⇒④
   * ⇒⇒ 实测：视口变窄 ⇒⇒ 浏览器把视口锚到读者那一行（23000）⇒⇒ 那一刻替身还是旧宽度 ⇒⇒⇒④
   * ⇒⇒ 量出"末行 + 夹到行内"⇒⇒ 事实被改写 ⇒⇒ 编辑器按错的事实放回 ⇒⇒ 读者位置丢失 ⇒⇒⇒④
   * ⇒⇒ 对齐本身就是"真身盒子变了"的证据 ⇒⇒ 每问一次几何就对一次 ⇒⇒⇒④
   *
   * **量不到返回 undefined** ⇒⇒ 不拿行高去估 ⇒⇒ 仍记着"要重量" ⇒⇒ 下一次再试 ⇒⇒⇒④
   */
  const currentLayout = (): MeasuredSource | undefined => {
    const textarea = activeTextareaRef.current,
      layer = layerRef.current;
    if (composing.current && measured.current) return measured.current;
    if (!textarea || !layer) return undefined;
    /** **真身的盒子变了 ⇒⇒ 几何可能变了 ⇒⇒ 这次要重量** ⇒⇒⇒④ */
    if (alignLayer(layer, textarea)) stale.current = true;
    if (!stale.current && measured.current) return measured.current;
    const next = measureSourceLayer(layer);
    if (!next) return undefined;
    stale.current = false;
    if (!sameMeasurement(measured.current, next)) measured.current = next;
    return measured.current;
  };
  const currentGeometry = (): EditorGeometry | undefined => currentLayout()?.geometry;
  const lastLayout = useRef<
    | {
        value: string;
        geometry: EditorGeometry;
        sessionId: string | undefined;
        /** **视口高度** ✓ ⇒⇒ 高度变了中心就变了 ⇒⇒⇒④（`INV-SYNC-9` ✓） */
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
      const layout = currentLayout();
      gutter.style.height = textarea.clientHeight + 'px';
      if (!layout) return;
      const previous = lastLayout.current,
        geometry = layout.geometry;
      // **行号列的留白也是量出来的** ⇒⇒ 首行行首、末行之后到内容底 ⇒⇒ 不读 textarea 的 CSS ⇒⇒⇒④
      gutter.style.paddingTop = geometry.paddingTop + 'px';
      gutter.style.paddingBottom = layout.paddingBottom + 'px';
      /**
       * **视口高度变了 ⇒⇒ 中心就变了 ⇒⇒ 章节要重算** ✓ ⇒⇒⇒④（`INV-SYNC-9` ✓）
       *
       * **高度不在几何里** ⇒⇒ 排布没变 ⇒⇒ 只是中心挪了 ⇒⇒⇒④
       */
      const heightChanged =
        previous !== undefined &&
        previous.sessionId === sessionId &&
        previous.height !== textarea.clientHeight;
      if (previous?.sessionId === sessionId && previous?.geometry === geometry && !heightChanged)
        return;
      /**
       * **内容没变 ⇒⇒ 按事实放回** ✓ ⇒⇒ 几何变了 ⇒⇒ 逻辑行不变 ⇒⇒⇒④（`INV-SYNC-13` ✓）
       *
       * **刚挂上来也要放** ✓ ⇒⇒ 面板重新显示 ⇒⇒ 按当前状态对齐 ⇒⇒⇒④（设计 §4.3.9 ✓）
       * ⇒⇒ 没有上一份排布 ⇒⇒ 没有可还原的位置 ⇒⇒ 由事实给 ⇒⇒⇒④
       *
       * **内容变了不放** ✓ ⇒⇒ 光标在哪就是哪 ⇒⇒⇒④
       * ⇒⇒ **⇒⇒ 除非换了一份文档 ⇒⇒** 那不是读者改的 ⇒⇒⇒④
       * ⇒⇒ 读者刚离开这份文档时它在哪儿 ⇒⇒ 事实记着 ⇒⇒⇒④（`INV-SYNC-1` ✓）
       * ⇒⇒ **⇒⇒ 放回要当拍 ⇒⇒** 不等帧末的结算 ⇒⇒ 换文档那一刻摆在旧位置 ⇒⇒⇒④
       * ⇒⇒ **⇒⇒ 预览自己放自己（`createPreviewRestoration`）⇒⇒ 两栏一个规矩 ⇒⇒⇒④**
       */
      const switched = previous !== undefined && previous.sessionId !== sessionId;
      if (previous === undefined || previous.value === value || switched) {
        /*
         * **按事实还原** ✓ ⇒⇒ 还原的是逻辑位置 ✓ ⇒⇒ 换算成新几何下的像素 ✓ ⇒⇒⇒④
         *
         * **事实是上层给的** ✓ ⇒⇒ 编辑器只管自己的滚动位置 ✓ ⇒⇒⇒④（`INV-SYNC-13` ✓）
         */
        const position = fact?.();
        if (position) {
          const restored = placementTop(position.line, position.pixel, geometry);
          textarea.scrollTop = restored;
          // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒⇒④
          gutter.scrollTop = textarea.scrollTop;
        }
      }
      /**
       * **几何变了 ⇒⇒ 事实要重新量一次** ✓ ⇒⇒ 视口高度变了中心就变 ⇒⇒ 章节会跟着变 ⇒⇒⇒④
       *
       * **报的是"我变了"，不是位置** ✓ ⇒⇒ 位置由事实自己量 ⇒⇒⇒④（`INV-SYNC-15` ✓）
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
            (geometry.lineTops[index + 1] ?? 0) - (geometry.lineTops[index] ?? 0) + 'px';
          row.style.lineHeight = geometry.lineHeight + 'px';
        }
      });
      gutter.scrollTop = textarea.scrollTop;
    };
    const schedule = () => {
      if (frame === undefined) frame = requestAnimationFrame(update);
    };
    /**
     * **叫醒** ⇒⇒ 只说"可能变了" ⇒⇒ 变没变由下一次测量回答（`sameMeasurement`）⇒⇒⇒④
     *
     * **谁会叫醒** ⇒⇒ textarea 的尺寸、替身行区的尺寸（任何一行折行变了，它的高度就变）、
     * textarea 的属性、字体加载、以及这个效果本身重跑（内容、换行、宽度、会话变了）⇒⇒⇒④
     */
    const wake = () => {
      stale.current = true;
      schedule();
    };
    refreshLayout.current = schedule;
    stale.current = true;
    update();
    const observer = new ResizeObserver(wake);
    observer.observe(textarea);
    const rows = layerRef.current?.querySelector('[' + SOURCE_ROWS + ']');
    if (rows) observer.observe(rows);
    const attributes = new MutationObserver(wake);
    attributes.observe(textarea, {attributes: true, attributeFilter: ['style', 'class']});
    const fontsChanged = wake;
    document.fonts?.addEventListener('loadingdone', fontsChanged);
    return () => {
      refreshLayout.current = () => {};
      observer.disconnect();
      attributes.disconnect();
      document.fonts?.removeEventListener('loadingdone', fontsChanged);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [value, maxWidth, activeTextareaRef, sessionId, softWrap, typographyKey]);

  // **不留行尾那个 `\r`** ✓ ⇒⇒ 文本框给的是 LF ✓ ⇒⇒ 镜像层量的与用户看到的不是同一份 ✓
  // ⇒⇒ **CRLF 文档的折行位置会偏** ✓ ⇒⇒ ⇒④
  const lines = value.replace(/\r\n/g, '\n').split('\n');
  const lineCount = lines.length;
  /** **替身显示的就是 textarea 显示的** ⇒⇒ 合成期间是合成中的文本（几何在合成期沿用，不重量）⇒⇒ */
  const shownLines = (composition ?? value).replace(/\r\n/g, '\n').split('\n');

  /** **量一次排布** ✓ ⇒⇒ 输入之后按最新的一行量 ⇒⇒⇒④ */
  const measureLayout = () => {
    refreshLayout.current();
  };

  useImperativeHandle(
    handleRef,
    () => ({
      /**
       * **量编辑器** ✓ ⇒⇒ 行、行内偏移、中心行 ⇒⇒⇒④
       *
       * **行内偏移取自实际排布** ✓ ⇒⇒ 不用几何模型推算 ⇒⇒⇒④（`INV-SYNC-4` ✓）
       */
      measure() {
        const textarea = activeTextareaRef.current,
          geometry = currentGeometry();
        if (!textarea || !geometry) return null;
        const top = measureAt(textarea.scrollTop, geometry);
        return {
          line: top.line,
          pixel: top.pixel,
          center: editorAlignedLineAt(textarea.scrollTop + textarea.clientHeight / 2, geometry),
        };
      },
      /**
       * **按事实放编辑器** ✓ ⇒⇒ 第 line 行的行首加上 pixel ⇒⇒⇒④（`INV-SYNC-13` ✓）
       *
       * **pixel 由事实给、夹在当前行高以内** ✓ ⇒⇒ 几何是编辑器自己的 ⇒⇒⇒④
       */
      place(line: number, pixel: number) {
        const textarea = activeTextareaRef.current,
          geometry = currentGeometry();
        // **量不到就不放** ⇒⇒ 不按行高估一个位置 ⇒⇒ 编辑器回到场上、几何量得到时按事实自己放回 ⇒⇒⇒④（`INV-SYNC-13` ✓）
        if (!textarea || !geometry) return;
        textarea.scrollTop = placementTop(line, pixel, geometry);
        const landed = textarea.scrollTop;
        // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒⇒④
        if (lineNumbersRef.current) lineNumbersRef.current.scrollTop = landed;
      },
      /** **横向滚动** ⇒⇒ 会话快照的读数与放回 ⇒⇒ 经端口，App 不碰 textarea 的滚动 ⇒⇒⇒④（L4） */
      scrollLeft: () => activeTextareaRef.current?.scrollLeft ?? null,
      placeScrollLeft(left: number) {
        const textarea = activeTextareaRef.current;
        if (textarea) textarea.scrollLeft = left;
      },
      /** **编辑命令** ⇒⇒ 选区与光标 ⇒⇒ App 经它们碰编辑器，不拿 textarea ⇒⇒⇒④（`editorCommands.ts`） */
      selection() {
        const textarea = activeTextareaRef.current;
        return textarea ? {start: textarea.selectionStart, end: textarea.selectionEnd} : null;
      },
      restoreSelection({start, end}) {
        activeTextareaRef.current?.setSelectionRange(start, end);
      },
      caretAt(offset: number) {
        const textarea = activeTextareaRef.current;
        if (!textarea) return;
        textarea.focus();
        textarea.setSelectionRange(offset, offset);
      },
      isComposing: () => composing.current,
    }),
    [activeTextareaRef],
  );

  // 同步行号及向外通知编辑器滚动进度
  const handleScroll = () => {
    const textarea = activeTextareaRef.current;
    if (textarea && lineNumbersRef.current) {
      if (composing.current) return;
      const geometry = currentGeometry(),
        layout = lastLayout.current;
      if (layout && geometry && layout.geometry !== geometry) {
        /**
         * **几何变了 ⇒⇒ 排布要重算** ✓ ⇒⇒⇒④
         *
         * **为什么还要往下报** ⇒⇒ 这一次滚动可能是读者的 ⇒⇒ 几何重算会把位置还回去 ⇒⇒⇒④
         * ⇒⇒ 不报 ⇒⇒ 事实停在旧位置 ⇒⇒ 还原按旧位置走 ⇒⇒ 读者的滚动被撤掉 ⇒⇒⇒④
         */
        refreshLayout.current();
      }
      // **行号列照着实际位置挪** ✓ ⇒⇒ 它是滚动位置的镜子 ⇒⇒ 不许停在上一帧 ✓ ⇒⇒⇒④
      lineNumbersRef.current.scrollTop = textarea.scrollTop;
      /**
       * **视口动了就说一声** ✓ ⇒⇒ 不带位置 ⇒⇒⇒④（`INV-SYNC-15` ✓）
       *
       * **报不报算数由上层定** ⇒⇒ 上层按输入视图判断 ⇒⇒ 这里不猜 ⇒⇒⇒④
       */
      onScroll?.();
    }
  };

  const insertTextAtCursor = (before: string, after: string = '', defaultText: string = '') => {
    const textarea = activeTextareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    // **插入的规则只有一处** ✓ ⇒⇒ 工具栏与快捷键共用它 ✓ ⇒⇒⇒④
    const insertion = insertAtSelection(value, start, end, before, after, defaultText);
    onChange(insertion.text);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(insertion.cursor, insertion.cursor);
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (composing.current || e.nativeEvent.isComposing) return;
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key))
      measureLayout();
    // **那几个快捷键的判法在应用层** ✓ ⇒⇒ 界面不自己判 ✓ ⇒⇒ 组件只照着做 ✓ ⇒⇒⇒④
    const shortcut = editorShortcut(e);
    if (shortcut === 'undo') {
      e.preventDefault();
      if (onUndo) onUndo();
    } else if (shortcut === 'redo') {
      e.preventDefault();
      if (onRedo) onRedo();
    } else if (shortcut === 'bold') {
      e.preventDefault();
      insertTextAtCursor('**', '**', '粗体文本');
    } else if (shortcut === 'italic') {
      e.preventDefault();
      insertTextAtCursor('*', '*', '斜体文本');
    } else if (shortcut === 'link') {
      e.preventDefault();
      insertTextAtCursor('[', '](https://example.com)', '链接描述');
    } else if (shortcut === 'table') {
      e.preventDefault();
      insertTextAtCursor(generateMarkdownTable(3, 3));
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      const textarea = activeTextareaRef.current;
      if (!textarea) return;
      const end = e.key === 'End',
        position = end ? value.length : 0;
      textarea.setSelectionRange(position, position);
      textarea.scrollTo({top: end ? textarea.scrollHeight : 0, behavior: 'instant'});
    } else if (e.key === 'Tab') {
      e.preventDefault();
      insertTextAtCursor('  ');
    }
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-editor-bg border-r border-edge text-editor-ink overflow-hidden no-print">
      {/* Editor Centered Container respecting maxWidth; the view clearance comes from mf-view. */}
      <div className="mf-view flex-1 flex justify-center overflow-hidden bg-editor-bg">
        <div
          className="w-full h-full flex overflow-hidden relative text-(length:--mf-code-size) border-x bg-editor-bg"
          style={{
            maxWidth: maxWidth === 'full' ? '100%' : `${maxWidth}px`,
            fontFamily: 'var(--mf-editor-font, var(--font-mono))',
            borderColor: 'var(--mf-editor-border, var(--mf-edge))',
          }}
        >
          {/* Line Numbers Bar: the width follows the digit count, not the window. */}
          <div
            ref={lineNumbersRef}
            data-line-numbers
            className="text-right select-none bg-editor-gutter text-editor-muted text-xs border-r overflow-hidden shrink-0"
            style={{
              width: `calc(${String(lineCount).length}ch + 0.5rem)`,
              fontFamily: 'var(--mf-editor-font, var(--font-mono))',
              borderColor: 'var(--mf-editor-border, var(--mf-edge))',
            }}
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
            data-wrap={softWrap ? 'soft' : 'off'}
            style={{minWidth: 0}}
            onCompositionStart={() => {
              composing.current = true;
              onComposition?.(true);
            }}
            onCompositionEnd={(e) => {
              composing.current = false;
              setComposition(null);
              onComposition?.(false);
              onChange(e.currentTarget.value);
              stale.current = true;
              refreshLayout.current();
            }}
            aria-label="Markdown 编辑器"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            placeholder="在此键入 Markdown 正文..."
            className="mf-source-text mf-source-inset flex-1 h-full resize-none bg-transparent text-editor-ink placeholder:text-editor-muted outline-none selection:bg-editor-selection selection:text-ink"
          />
          {/*
           * **替身** ⇒⇒ 与 textarea 共用 mf-source-text / mf-source-inset ⇒⇒ 样式由层叠给出 ⇒⇒ 盒子按 textarea 量出来的摆 ⇒⇒
           * 每个逻辑行一行 ⇒⇒ 几何从这里量（sourceMeasure.ts）⇒⇒ 看不见、不接收指针、读屏跳过 ⇒⇒
           */}
          <div
            ref={layerRef}
            aria-hidden="true"
            data-source-layer
            data-wrap={softWrap ? 'soft' : 'off'}
            className="mf-source-text mf-source-inset"
            style={{position: 'absolute', visibility: 'hidden', pointerEvents: 'none'}}
          >
            <div {...{[SOURCE_PROBE]: ''}} style={{position: 'absolute', top: 0, left: 0}}>
              {'\u200b'}
            </div>
            <div {...{[SOURCE_ROWS]: ''}} aria-hidden="true">
              {shownLines.map((line, index) => (
                <div key={index}>{line || '\u200b'}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

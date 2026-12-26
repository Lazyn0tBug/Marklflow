/**
 * MarkFlow (墨流) 核心编辑器组件（CodeMirror 6 内核）
 *
 * - 完整 Markdown（CommonMark + GFM）+ 围栏代码块 + MarkFlow 扩展（公式、YAML Frontmatter、分页指令）语法高亮；
 * - 撤销/重做仍归 `DocumentSessions` 独占（禁用 CM6 内置 `history()`，快捷键桥接 `onUndo` / `onRedo`）；
 * - 中文 IME 合成期隔离（合成中暂不提交修订，切会话或卸载时主动释放合成态）；
 * - 几何读数与滚动落位经 `cm6Measure.ts` 直接读取 `EditorView` 行块，零替身 DOM，保持 `EditorHandle` 契约 100% 不变。
 */

import React, {useEffect, useImperativeHandle, useLayoutEffect, useRef} from 'react';
import {defaultKeymap} from '@codemirror/commands';
import {bracketMatching} from '@codemirror/language';
import {Compartment, EditorState} from '@codemirror/state';
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from '@codemirror/view';
import {insertAtSelection} from '@marklflow/engine/model';
import {generateMarkdownTable} from '@marklflow/engine/parse';
import type {EditorReadings} from '../../application/layout/readings';
import type {EditorCommands} from '../../application/workspace/editorCommands';
import {editorShortcut} from '../../application/workspace/editorShortcuts';
import {markflowMarkdownExtension} from './cm6Markdown';
import {measureEditorView, placeEditorLine, placeEditorView} from './cm6Measure';
import {markflowThemeExtension} from './cm6Theme';

/**
 * **编辑器对外的把手** ✓ ⇒⇒ 应用要挪编辑器时用它 ✓ ⇒⇒⇒④
 *
 * 形状出自两个端口：编辑器读数（`application/layout/readings.ts`）＋ 编辑命令（`application/workspace/editorCommands.ts`）。
 */
export type EditorHandle = EditorReadings & EditorCommands;

/** 供端到端编辑器测试对象（`tests/e2e/editor.ts`）经 DOM 桥接读写的最小契约。 */
export const MARKFLOW_EDITOR_BRIDGE_SYMBOL = Symbol.for('markflow.editorBridge');

export interface MarkflowEditorScrollMetrics {
  scrollTop: number;
  scrollLeft: number;
  scrollHeight: number;
  scrollWidth: number;
  clientHeight: number;
  clientWidth: number;
}

export interface MarkflowEditorGutterParity {
  matched: number;
  totalLines: number;
  worst: number;
  wrapped: number;
  lineHeights: number[];
  gutterHeights: number[];
  totalDelta: number;
}

export interface MarkflowEditorBridge {
  read(): string;
  write(text: string): void;
  select(from: number, to: number): void;
  selection(): [number, number];
  scrollTop(): number;
  setScrollTop(top: number, emitScroll?: boolean): void;
  scrollLeft(): number;
  setScrollLeft(left: number): void;
  scrollMetrics(): MarkflowEditorScrollMetrics;
  lineAtRatio(ratio?: number): number;
  scrollToLine(line: number, align?: 'top' | 'center'): void;
  gutterLineParity(): MarkflowEditorGutterParity;
}

interface EditorProps {
  sessionId?: string;
  softWrap?: boolean;
  value: string;
  onChange: (newValue: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  handleRef?: React.RefObject<EditorHandle | null>;
  /** 视口动了：只报"我变了"，不带位置（`INV-SYNC-7`、`INV-SYNC-15`）。 */
  onScroll?: () => void;
  /** 事实里的位置：几何变了或切换会话时按它重新放置自己（`INV-SYNC-13`）。 */
  fact?: () => {line: number; pixel: number} | undefined;
  /** 自己的几何变了：事实要重新量一次章节（`INV-SYNC-9`）。 */
  onGeometryChange?: () => void;
  /** 合成开始/结束：应用据此判断输入与滚动是否撞上。 */
  onComposition?: (active: boolean) => void;
  maxWidth?: number | 'full';
  /** 编辑区排版指纹（字体、字号或行高变化时立即触发 CM6 重测）。 */
  typographyKey?: string;
}

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function wrapExtensions(softWrap: boolean) {
  return [
    softWrap ? EditorView.lineWrapping : [],
    EditorView.contentAttributes.of({
      'data-wrap': softWrap ? 'soft' : 'off',
    }),
  ];
}

function syncSemanticDomAttributes(view: EditorView): void {
  view.dom.classList.add('bg-editor-bg', 'text-editor-ink');
  const gutters = view.dom.querySelector<HTMLElement>('.cm-gutters');
  const lineNumbersEl = view.dom.querySelector<HTMLElement>('.cm-lineNumbers');
  if (gutters) {
    gutters.classList.add('bg-editor-gutter', 'text-editor-muted');
  }
  const target = lineNumbersEl ?? gutters;
  if (target) {
    target.setAttribute('data-line-numbers', '');
    target.classList.add('bg-editor-gutter', 'text-editor-muted');
  }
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
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapCompartmentRef = useRef<Compartment | null>(null);
  const composingRef = useRef(false);
  const applyingExternalRef = useRef(false);
  const lastGeometryRef = useRef<
    | {
        sessionId: string | undefined;
        value: string;
        contentHeight: number;
        clientWidth: number;
        clientHeight: number;
        scrollTop: number;
      }
    | undefined
  >(undefined);

  // 最新回调引用，避免因闭包陈旧而重建 EditorView 实例
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onUndoRef = useRef(onUndo);
  onUndoRef.current = onUndo;
  const onRedoRef = useRef(onRedo);
  onRedoRef.current = onRedo;
  const onScrollRef = useRef(onScroll);
  onScrollRef.current = onScroll;
  const onCompositionRef = useRef(onComposition);
  onCompositionRef.current = onComposition;
  const factRef = useRef(fact);
  factRef.current = fact;
  const onGeometryChangeRef = useRef(onGeometryChange);
  onGeometryChangeRef.current = onGeometryChange;
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;
  const valueRef = useRef(value);
  valueRef.current = value;

  // 在切换会话或卸载时确保释放残留的 IME 合成态
  useLayoutEffect(() => {
    return () => {
      if (composingRef.current) {
        composingRef.current = false;
        onCompositionRef.current?.(false);
      }
    };
  }, [sessionId]);

  // 挂载 CodeMirror 6 实例
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const wrapCompartment = new Compartment();
    wrapCompartmentRef.current = wrapCompartment;

    const insertAtViewCursor = (
      view: EditorView,
      before: string,
      after: string = '',
      defaultText: string = '',
    ) => {
      const currentText = view.state.doc.toString();
      const selection = view.state.selection.main;
      const insertion = insertAtSelection(
        currentText,
        selection.from,
        selection.to,
        before,
        after,
        defaultText,
      );
      view.dispatch({
        changes: {from: 0, to: view.state.doc.length, insert: insertion.text},
        selection: {anchor: insertion.cursor},
      });
      view.focus();
    };

    const state = EditorState.create({
      doc: normalizeLineEndings(valueRef.current),
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        bracketMatching(),
        drawSelection(),
        dropCursor(),
        placeholder('在此键入 Markdown 正文...'),
        markflowThemeExtension,
        markflowMarkdownExtension,
        wrapCompartment.of(wrapExtensions(softWrap)),
        EditorView.contentAttributes.of({
          'aria-label': 'Markdown 编辑器',
          spellcheck: 'false',
          autocapitalize: 'off',
          autocomplete: 'off',
          autocorrect: 'off',
          class: 'mf-source-text text-editor-ink selection:bg-editor-selection',
        }),
        EditorView.domEventHandlers({
          compositionstart() {
            if (!composingRef.current) {
              composingRef.current = true;
              onCompositionRef.current?.(true);
            }
            return false;
          },
          compositionend(_event, view) {
            if (composingRef.current) {
              composingRef.current = false;
              onCompositionRef.current?.(false);
              onChangeRef.current(view.state.doc.toString());
              view.requestMeasure();
            }
            return false;
          },
          keydown(event, view) {
            if (composingRef.current || event.isComposing) return false;
            const shortcut = editorShortcut(event);
            if (shortcut === 'undo') {
              event.preventDefault();
              onUndoRef.current?.();
              return true;
            }
            if (shortcut === 'redo') {
              event.preventDefault();
              onRedoRef.current?.();
              return true;
            }
            if (shortcut === 'bold') {
              event.preventDefault();
              insertAtViewCursor(view, '**', '**', '粗体文本');
              return true;
            }
            if (shortcut === 'italic') {
              event.preventDefault();
              insertAtViewCursor(view, '*', '*', '斜体文本');
              return true;
            }
            if (shortcut === 'link') {
              event.preventDefault();
              insertAtViewCursor(view, '[', '](https://example.com)', '链接描述');
              return true;
            }
            if (shortcut === 'table') {
              event.preventDefault();
              insertAtViewCursor(view, generateMarkdownTable(3, 3));
              return true;
            }
            if ((event.ctrlKey || event.metaKey) && (event.key === 'Home' || event.key === 'End')) {
              event.preventDefault();
              const end = event.key === 'End';
              const position = end ? view.state.doc.length : 0;
              view.dispatch({selection: {anchor: position}});
              view.scrollDOM.scrollTo({
                top: end ? view.scrollDOM.scrollHeight : 0,
                behavior: 'instant',
              });
              return true;
            }
            if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
              event.preventDefault();
              insertAtViewCursor(view, '  ');
              return true;
            }
            return false;
          },
        }),
        keymap.of(defaultKeymap),
        EditorView.updateListener.of((update) => {
          syncSemanticDomAttributes(update.view);
          if (update.docChanged && !applyingExternalRef.current && !composingRef.current) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.geometryChanged && !composingRef.current) {
            const scroller = update.view.scrollDOM;
            const prev = lastGeometryRef.current;
            const next = {
              sessionId: sessionIdRef.current,
              value: valueRef.current,
              contentHeight: update.view.contentHeight,
              clientWidth: scroller.clientWidth,
              clientHeight: scroller.clientHeight,
              scrollTop: scroller.scrollTop,
            };
            if (
              !prev ||
              prev.contentHeight !== next.contentHeight ||
              prev.clientWidth !== next.clientWidth ||
              prev.clientHeight !== next.clientHeight
            ) {
              const switched = prev !== undefined && prev.sessionId !== next.sessionId;
              if (prev === undefined || prev.value === next.value || switched) {
                /*
                 * **回放推迟到下一帧** ✓：滚动事件在渲染步之后才派发 ⇒⇒ 本帧里事实可能还没
                 * 记到刚发生的滚动（实测被旧事实抹掉 632px）⇒⇒ 下一帧事实已新 ✓。
                 *
                 * **滚动自己动过的几何变化不做事实回放** ✓：估算精化跟着滚动来 ✓
                 * ⇒⇒ 那一刻读者刚滚过、事实还没记到那一格 ✓
                 * ⇒⇒ 按旧事实放回会把读者的滚动撤掉（实测：5549 → 8）⇒⇒⇒④
                 * ⇒⇒ 判别式是"scrollTop 是否也动了" ✓（`viewportMoved` 太宽 ✓：
                 * wrap 切换的高度塌缩同样移动视口范围 ✓，但读者没动 ✓
                 * ⇒⇒ 那是版面造成的位置变化 ✓ 按事实放回正是 `INV-SYNC-13` ✓）。
                 */
                // FIXME(B2): wrap 切换（高度塌缩、滚动未动）需要按事实回放 ✓，但
                // `viewportMoved` 会把它跳过 ✓；而七种 A4 组合又依赖跳过 ✓
                // ——单靠几何判别式分不开这两个场景 ✓，需要"高度变化是否由滚动引起"的
                // 源头判定（落位/换栏写下的滚动不算读者滚动）⇒⇒ 待办 ✓。
                if (!update.viewportMoved) {
                  requestAnimationFrame(() => {
                    const view = viewRef.current;
                    if (!view || composingRef.current) return;
                    const position = factRef.current?.();
                    if (position) {
                      placeEditorView(view, position.line, position.pixel);
                    }
                  });
                }
              }
              lastGeometryRef.current = next;
              onGeometryChangeRef.current?.();
            }
          }
        }),
      ],
    });

    const view = new EditorView({state, parent: host});
    viewRef.current = view;
    syncSemanticDomAttributes(view);

    // 挂载给 E2E 测试对象（`tests/e2e/editor.ts`）的最小只读/写/选区/滚动桥接
    const bridge: MarkflowEditorBridge = {
      read: () => view.state.doc.toString(),
      write: (text: string) => {
        const normalized = normalizeLineEndings(text);
        view.dispatch({
          changes: {from: 0, to: view.state.doc.length, insert: normalized},
        });
      },
      select: (from: number, to: number) => {
        const len = view.state.doc.length;
        const anchor = Math.max(0, Math.min(from, len));
        const head = Math.max(0, Math.min(to, len));
        view.dispatch({selection: {anchor, head}});
      },
      selection: () => {
        const main = view.state.selection.main;
        return [main.from, main.to];
      },
      scrollTop: () => view.scrollDOM.scrollTop,
      setScrollTop: (top: number, emitScroll = false) => {
        view.scrollDOM.scrollTop = Math.max(0, top);
        if (emitScroll) {
          view.scrollDOM.dispatchEvent(new Event('scroll'));
        }
      },
      scrollLeft: () => view.scrollDOM.scrollLeft,
      setScrollLeft: (left: number) => {
        view.scrollDOM.scrollLeft = Math.max(0, left);
      },
      scrollMetrics: () => ({
        scrollTop: view.scrollDOM.scrollTop,
        scrollLeft: view.scrollDOM.scrollLeft,
        scrollHeight: view.scrollDOM.scrollHeight,
        scrollWidth: view.scrollDOM.scrollWidth,
        clientHeight: view.scrollDOM.clientHeight,
        clientWidth: view.scrollDOM.clientWidth,
      }),
      lineAtRatio: (ratio = 0) => {
        const scroller = view.scrollDOM;
        const paddingTop = view.documentPadding.top;
        const docY = scroller.scrollTop + ratio * scroller.clientHeight - paddingTop;
        const block = docY <= 0 ? view.lineBlockAt(0) : view.lineBlockAtHeight(docY);
        const lineNum = view.state.doc.lineAt(block.from).number;
        const fraction =
          block.height > 0 ? Math.max(0, Math.min(1, (docY - block.top) / block.height)) : 0;
        return lineNum + fraction;
      },
      scrollToLine: (line: number, align: 'top' | 'center' = 'top') => {
        // **委托几何层** ✓：首拍估算落位 + 真坐标收敛（远处行的首拍会漂 ⇒⇒ 校准拉回 ✓）
        placeEditorLine(view, line, align);
      },
      gutterLineParity: () => {
        const totalLines = view.state.doc.lines;
        const gutterEls = Array.from(
          view.dom.querySelectorAll<HTMLElement>('.cm-lineNumbers .cm-gutterElement'),
        );
        const lineHeights: number[] = [];
        const gutterHeights: number[] = [];
        let worst = 0;
        for (const gutterEl of gutterEls) {
          if (getComputedStyle(gutterEl).visibility === 'hidden') continue;
          const num = Number((gutterEl.textContent ?? '').trim());
          if (!Number.isInteger(num) || num < 1 || num > totalLines) continue;
          const gHeight = gutterEl.getBoundingClientRect().height;
          if (gHeight <= 0) continue;
          const lineInfo = view.state.doc.line(num);
          const domPos = view.domAtPos(lineInfo.from);
          const node = domPos.node;
          const lineEl =
            node instanceof HTMLElement
              ? node.closest<HTMLElement>('.cm-line')
              : node.parentElement?.closest<HTMLElement>('.cm-line');
          const lHeight = lineEl
            ? lineEl.getBoundingClientRect().height
            : view.lineBlockAt(lineInfo.from).height;
          lineHeights.push(lHeight);
          gutterHeights.push(gHeight);
          worst = Math.max(worst, Math.abs(gHeight - lHeight));
        }
        const baseline = lineHeights.length > 0 ? Math.min(...lineHeights) : view.defaultLineHeight;
        const wrapped = lineHeights.filter((h) => h > baseline + 1).length;
        const guttersEl = view.dom.querySelector<HTMLElement>('.cm-gutters');
        const totalDelta = guttersEl
          ? guttersEl.getBoundingClientRect().height -
            view.contentDOM.getBoundingClientRect().height
          : 0;
        return {
          matched: lineHeights.length,
          totalLines,
          worst,
          wrapped,
          lineHeights,
          gutterHeights,
          totalDelta,
        };
      },
    };
    Reflect.set(view.contentDOM, MARKFLOW_EDITOR_BRIDGE_SYMBOL, bridge);

    const handleScroll = () => {
      if (composingRef.current) return;
      onScrollRef.current?.();
    };
    view.scrollDOM.addEventListener('scroll', handleScroll, {passive: true});

    const restoreAndNotifyGeometry = () => {
      if (composingRef.current) return;
      view.requestMeasure();
      const position = factRef.current?.();
      if (position) {
        placeEditorView(view, position.line, position.pixel);
      }
      lastGeometryRef.current = {
        sessionId: sessionIdRef.current,
        value: valueRef.current,
        contentHeight: view.contentHeight,
        clientWidth: view.scrollDOM.clientWidth,
        clientHeight: view.scrollDOM.clientHeight,
        scrollTop: view.scrollDOM.scrollTop,
      };
      onGeometryChangeRef.current?.();
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!composingRef.current) view.requestMeasure();
          })
        : null;
    resizeObserver?.observe(host);

    const onFontsLoaded = () => {
      if (!composingRef.current) view.requestMeasure();
    };
    document.fonts?.addEventListener('loadingdone', onFontsLoaded);

    // 首次挂起按事实落位并上报几何（`INV-SYNC-13` / `INV-SYNC-9`）
    restoreAndNotifyGeometry();

    return () => {
      view.scrollDOM.removeEventListener('scroll', handleScroll);
      resizeObserver?.disconnect();
      document.fonts?.removeEventListener('loadingdone', onFontsLoaded);
      Reflect.deleteProperty(view.contentDOM, MARKFLOW_EDITOR_BRIDGE_SYMBOL);
      view.destroy();
      viewRef.current = null;
      wrapCompartmentRef.current = null;
      lastGeometryRef.current = undefined;
    };
    // 仅在挂载/卸载时创建/销毁 CM6 实例；软换行、内容、排版与会话切换均由下方效果增量同步
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 同步外部 value 或 sessionId 变更到 CM6 文档
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view || composingRef.current) return;
    const normalized = normalizeLineEndings(value);
    const current = view.state.doc.toString();
    const switched =
      lastGeometryRef.current !== undefined && lastGeometryRef.current.sessionId !== sessionId;

    if (normalized !== current) {
      const prevSelection = view.state.selection.main;
      const nextLen = normalized.length;
      const anchor = switched ? 0 : Math.max(0, Math.min(prevSelection.anchor, nextLen));
      const head = switched ? 0 : Math.max(0, Math.min(prevSelection.head, nextLen));
      applyingExternalRef.current = true;
      try {
        view.dispatch({
          changes: {from: 0, to: view.state.doc.length, insert: normalized},
          selection: {anchor, head},
        });
      } finally {
        applyingExternalRef.current = false;
      }
    }

    // 若上方 dispatch 触发了几何变更监听器，lastGeometryRef.sessionId 已被更新并完成落位，此处避免二次重复落位与上报
    if (switched && lastGeometryRef.current?.sessionId !== sessionId) {
      const position = factRef.current?.();
      if (position) {
        placeEditorView(view, position.line, position.pixel);
      }
      lastGeometryRef.current = {
        sessionId,
        value,
        contentHeight: view.contentHeight,
        clientWidth: view.scrollDOM.clientWidth,
        clientHeight: view.scrollDOM.clientHeight,
        scrollTop: view.scrollDOM.scrollTop,
      };
      onGeometryChangeRef.current?.();
    }
  }, [value, sessionId]);

  // 动态切换软换行（无需重建 EditorView）
  useEffect(() => {
    const view = viewRef.current;
    const compartment = wrapCompartmentRef.current;
    if (!view || !compartment) return;
    view.dispatch({
      effects: compartment.reconfigure(wrapExtensions(softWrap)),
    });
    view.requestMeasure();
  }, [softWrap]);

  // 排版或容器最大宽度变化时通知 CM6 重新测量行高与折行
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view || composingRef.current) return;
    view.requestMeasure();
    const position = factRef.current?.();
    if (position) {
      placeEditorView(view, position.line, position.pixel);
    }
    onGeometryChangeRef.current?.();
  }, [maxWidth, typographyKey]);

  useImperativeHandle(
    handleRef,
    () => ({
      measure() {
        const view = viewRef.current;
        return view ? measureEditorView(view) : null;
      },
      place(line: number, pixel: number) {
        const view = viewRef.current;
        if (!view) return;
        placeEditorView(view, line, pixel);
      },
      scrollLeft: () => viewRef.current?.scrollDOM.scrollLeft ?? null,
      placeScrollLeft(left: number) {
        const view = viewRef.current;
        if (view) view.scrollDOM.scrollLeft = left;
      },
      selection() {
        const view = viewRef.current;
        if (!view) return null;
        const main = view.state.selection.main;
        return {start: main.from, end: main.to};
      },
      restoreSelection({start, end}) {
        const view = viewRef.current;
        if (!view) return;
        const len = view.state.doc.length;
        const anchor = Math.max(0, Math.min(start, len));
        const head = Math.max(0, Math.min(end, len));
        view.dispatch({selection: {anchor, head}});
      },
      caretAt(offset: number) {
        const view = viewRef.current;
        if (!view) return;
        const pos = Math.max(0, Math.min(offset, view.state.doc.length));
        view.focus();
        view.dispatch({selection: {anchor: pos}, scrollIntoView: true});
      },
      isComposing: () => composingRef.current,
    }),
    [],
  );

  return (
    <div className="flex-1 h-full flex flex-col bg-editor-bg border-r border-edge text-editor-ink overflow-hidden no-print">
      {/* Editor Centered Container respecting maxWidth; the view clearance comes from mf-view. */}
      <div className="mf-view flex-1 flex justify-center overflow-hidden bg-editor-bg">
        <div
          ref={hostRef}
          className="mf-editor-host w-full h-full flex overflow-hidden relative text-(length:--mf-code-size) border-x bg-editor-bg"
          style={{
            maxWidth: maxWidth === 'full' ? '100%' : `${maxWidth}px`,
            fontFamily: 'var(--mf-editor-font, var(--font-mono))',
            borderColor: 'var(--mf-editor-border, var(--mf-edge))',
          }}
        />
      </div>
    </div>
  );
};

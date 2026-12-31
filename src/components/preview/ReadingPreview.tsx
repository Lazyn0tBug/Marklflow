import React, {useCallback, useRef} from 'react';
import type {ThemeSpec} from '@marklflow/engine/model';

import {documentStyle, escapeHtml} from '@marklflow/engine';
import type {PreviewView} from '../../application/rendering';

import type {PreviewReadings} from '../../application/layout/readings';
import type {PreviewFact} from './previewRestoration';
import {usePreviewPlacement} from './usePreviewPlacement';
import {usePreviewFindHighlight} from './usePreviewFindHighlight';
interface Props {
  view: PreviewView;
  theme: ThemeSpec;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  handleRef?: React.RefObject<PreviewReadings | null>;
  /** **视口动了** ✓ ⇒⇒ 只说"我变了"，不带位置 ⇒⇒⇒④（`INV-SYNC-7` ✓） */
  onScroll?: () => void;
  /**
   * **事实给的那一行** ✓ ⇒⇒ 排版变了按它放回 ⇒⇒⇒④
   *
   * **为什么由事实给** ⇒⇒ 位置只此一处 ⇒⇒ 预览不另存 ⇒⇒⇒④
   *
   * **同步关着时给不出** ⇒⇒ 预览待在自己的地方 ⇒⇒⇒④
   */
  fact?: () => PreviewFact | undefined;
  /** **文档的行数** ✓ ⇒⇒ 换算行与像素时用它 ✓ ⇒⇒⇒④ */
  totalLines: number;

  /**
   * **它自己的位置存着多少** ✓ ⇒⇒ 重建了就放回去 ⇒⇒⇒④
   *
   * **为什么由外面给** ⇒⇒ 位置归会话管 ⇒⇒ 预览不存它 ⇒⇒⇒④（`INV-WB-4` ✓）
   */
  restoreTop?: () => number | undefined;
  maxWidth?: number | 'full';
}

/** Presentation only; all production generation belongs to PreviewRuntime. */
export function ReadingPreview({
  view,
  theme,
  containerRef,
  handleRef,
  onScroll,
  fact,
  totalLines,
  restoreTop,
  maxWidth = 1024,
}: Props) {
  const internal = useRef<HTMLDivElement>(null);
  const element = useCallback(() => (containerRef ?? internal).current, [containerRef, internal]);
  /**
   * **落位与核对** ⇒⇒ 与分页预览共用一份 ⇒⇒ 预览读数挂到把手上 ⇒⇒⇒④（`usePreviewPlacement.ts`，测量层 L3）
   *
   * **看的是内容那一块** ⇒⇒ 容器的大小不动 ⇒⇒ 变的是内容的高度 ⇒⇒ 宽度变了 ⇒⇒ 重排 ⇒⇒ 内容变高 ⇒⇒ 自己放回 ⇒⇒⇒④
   */
  const articleRef = useRef<HTMLElement | null>(null);
  // **查找高亮** ✓（CI-34 后新增 ✓）：预览自己的可见文本上独立高亮 ✓（`usePreviewFindHighlight` ✓）。
  usePreviewFindHighlight(articleRef);
  const placement = usePreviewPlacement({
    element,
    content: articleRef,
    handleRef,
    fact,
    totalLines,
    mdHash: view.mdHash,
    restoreTop,
  });
  const busy = view.state === 'pending',
    html =
      view.state === 'error'
        ? '<pre class="mf-diagnostic">' + escapeHtml(view.error ?? '预览失败') + '</pre>'
        : (view.rendered?.html ?? '');
  return (
    <div
      ref={containerRef ?? internal}
      /**
       * **可聚焦 ⇒⇒ 键盘的落点在这一栏身上** ⇒⇒⇒④
       *
       * **为什么** ⇒⇒ 设计要的是"用户输入移动了输入视图的视口"（总体设计 §4.3.6）⇒⇒⇒④
       * ⇒⇒ 键盘滚得动这一栏 ⇒⇒ 那一下的落点就得在这一栏 ⇒⇒⇒④
       * ⇒⇒ **⇒⇒ 落点不在 ⇒⇒ 门限按兜底把它记成编辑器 ⇒⇒ 那次滚动不被准入 ⇒⇒⇒④**
       * ⇒⇒ **⇒⇒ 编辑器不跟 ⇒⇒⇒④**
       * ⇒⇒ 滚动区可聚焦本来就是可访问性该有的 ⇒⇒ 键盘也进得来 ⇒⇒⇒④
       */
      tabIndex={0}
      aria-label="预览"
      onScroll={() => {
        placement.wake();
        onScroll?.();
      }}
      className="mf-view flex-1 h-full overflow-auto bg-preview-backdrop select-text"
      /**
       * **锚定写明为开** ✓ ⇒⇒ 与总体设计 §4.3.9 一致 ⇒⇒⇒④
       *
       * **为什么依赖它** ⇒⇒ 读者滚动之后核对器收手（那是读者的输入）⇒⇒
       * ⇒⇒ 那时的内容位移仍要靠锚定兜底 ⇒⇒ 关掉会带来新的跳动 ⇒⇒⇒④
       *
       * **它不管什么** ⇒⇒ 容器自身的内边距变化（探针：默认与 `none` 读数相同）⇒⇒
       * ⇒⇒ 那一类由核对器量位置来管 ⇒⇒⇒④
       */
      style={{overflowAnchor: 'auto'}}
      aria-busy={busy}
    >
      {busy && (
        <p role="status" className="no-print text-xs text-ink-subtle">
          预览更新中
        </p>
      )}
      <div
        className="mf-document-shell mx-auto w-full"
        style={{maxWidth: maxWidth === 'full' ? '100%' : maxWidth}}
      >
        <article
          ref={articleRef}
          className="mf-doc mf-reading-document"
          data-render-state={
            view.state === 'ready' ? 'ready' : view.state === 'error' ? 'error' : 'pending'
          }
          /**
           * **这份产物依据的是哪份 md** ✓ ⇒⇒ 内容身份出 DOM ✓ ⇒⇒⇒④
           *
           * **为什么** ⇒⇒ 正文编辑走尾沿防抖 ⇒⇒ 编辑之后、产物切换之前 state 仍是 ready ✓
           * ⇒⇒ 只看 state 分不清"当前内容"与"上一份内容" ✓ ⇒⇒ 显示侧要拿内容身份比对 ✓
           * ⇒⇒（应用内是 `previewContentSynced` ✓；DOM 契约面给测试与外部工具同一把尺 ✓）
           */
          data-md-hash={view.mdHash}
          data-preview-reference={view.referenceId}
          style={(() => {
            const base = documentStyle(theme);
            const slotVar =
              theme.fontFamily === 'serif'
                ? '--mf-doc-serif-font'
                : theme.fontFamily === 'mono'
                  ? '--mf-doc-mono-font'
                  : '--mf-doc-sans-font';
            return {
              ...base,
              '--mf-font': `var(${slotVar}, ${base['--mf-font']})`,
              '--mf-doc-code-font': `var(--mf-doc-mono-font, ${base['--mf-doc-code-font']})`,
            } as React.CSSProperties;
          })()}
          dangerouslySetInnerHTML={{__html: html}}
        />
      </div>
    </div>
  );
}

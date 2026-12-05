import React, {useRef, useImperativeHandle, useLayoutEffect} from 'react';
import type {ThemeSpec} from '../../core/model/document';
import {documentStyle} from '../../core/render/documentPresentation';
import type {PreviewView} from '../../core/platform/web/workbenchPreviewRuntime';
import {escapeHtml} from '../../core/render/htmlPolicy';
import {
  createScrollOwner,
  previewBlockAtTop,
  previewPlacementTop,
  previewSourceBlocks,
  type ScrollHandle,
} from '../workspace/sourceScroll';
import type {ScrollOrigin} from '../../application/sync/positionTruth';
interface Props {
  view: PreviewView;
  theme: ThemeSpec;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  handleRef?: React.RefObject<ScrollHandle | null>;
  onScroll?: (report: {
    origin: ScrollOrigin;
    line: number;
    center: number;
    generation: string;
  }) => void;
  /** **文档的行数** ✓ ⇒⇒ 换算行与像素时用它 ✓ ⇒⇒ ⇒④ */
  totalLines: number;
  maxWidth?: number | 'full';
}
/** Presentation only; all production generation belongs to WorkbenchPreviewRuntime. */
export function ReadingPreview({
  view,
  theme,
  containerRef,
  handleRef,
  onScroll,
  totalLines,
  maxWidth = 1024,
}: Props) {
  const internal = useRef<HTMLDivElement>(null);
  const owner = useRef(createScrollOwner()).current;
  /**
   * **内容换了 ⇒ ⇒ 浏览器会挪一下滚动位置 ⇒ ⇒ 那是内容造成的，不是读者 ⇒ ⇒ ⇒④
   *
   * **为什么记在换完之后** ⇒ ⇒ 挪动发生在渲染之后 ⇒ ⇒ 那时看到的就是挪完的值 ⇒ ⇒ ⇒④
   * ⇒⇒ ⇒⇒ 记下它 ⇒⇒ 随后那一次滚动事件就被认成自己的 ⇒⇒ 不成为读者的动作 ⇒⇒ ⇒④
   */
  const contentRef = useRef(view.referenceId);
  useLayoutEffect(() => {
    if (contentRef.current === view.referenceId) return;
    contentRef.current = view.referenceId;
    const el = (containerRef ?? internal).current;
    if (el) owner.notePlacement(el.scrollTop);
  }, [view.referenceId, containerRef, internal, owner]);

  useImperativeHandle(
    handleRef,
    () => ({
      /**
       * **对齐到某行** ✓ ⇒⇒ 落在含它的那一块的开头 ⇒⇒ ⇒④
       *
       * **pixel 在预览这边没有意义** ⇒⇒ 预览对齐的是块边界 ⇒⇒ ⇒④
       */
      place(line: number, _pixel: number) {
        const el = (containerRef ?? internal).current;
        if (!el) return;
        /**
         * **落在块边界上** ⇒ ⇒ 块顶像素原样放进去 ⇒ ⇒ 两栏落在同一行上 ⇒ ⇒ ⇒④
         *
         * **为什么不按比例插值** ⇒ ⇒ 插值落不到任何一行的行首 ⇒ ⇒ ⇒④
         */
        const blocks = previewSourceBlocks(el, totalLines);
        const last = blocks.at(-1);
        const top =
          last && line >= last.end
            ? el.scrollHeight - el.clientHeight
            : previewPlacementTop(blocks, line);
        this.placePixel(top);
      },
      placePixel(top: number) {
        const el = (containerRef ?? internal).current;
        if (!el) return;
        const clamped = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight));
        owner.notePlacement(clamped);
        el.scrollTop = clamped;
      },
      lineAt() {
        const el = (containerRef ?? internal).current;
        if (!el) return 1;
        const block = previewBlockAtTop(previewSourceBlocks(el, totalLines), el.scrollTop);
        return block?.line ?? 1;
      },
    }),
    [containerRef, internal, owner, totalLines],
  );
  const busy = view.state === 'pending',
    html =
      view.state === 'error'
        ? '<pre class="mf-diagnostic">' + escapeHtml(view.error ?? '预览失败') + '</pre>'
        : (view.rendered?.html ?? '');
  return (
    <div
      ref={containerRef ?? internal}
      onScroll={(event) => {
        const el = event.currentTarget;
        const blocks = previewSourceBlocks(el, totalLines);
        onScroll?.({
          origin: owner.originOf(el.scrollTop),
          line: previewBlockAtTop(blocks, el.scrollTop)?.line ?? 1,
          center: previewBlockAtTop(blocks, el.scrollTop + el.clientHeight / 2)?.line ?? 1,
          generation: view.referenceId ?? '',
        });
      }}
      className="mf-view flex-1 h-full overflow-auto bg-neutral-100 dark:bg-neutral-900 select-text"
      aria-busy={busy}
    >
      {busy && (
        <p role="status" className="no-print text-xs text-neutral-500">
          预览更新中
        </p>
      )}
      <div
        className="mf-document-shell mx-auto w-full"
        style={{maxWidth: maxWidth === 'full' ? '100%' : maxWidth}}
      >
        <article
          className="mf-doc mf-reading-document"
          data-render-state={
            view.state === 'ready' ? 'ready' : view.state === 'error' ? 'error' : 'pending'
          }
          data-preview-reference={view.referenceId}
          style={documentStyle(theme)}
          dangerouslySetInnerHTML={{__html: html}}
        />
      </div>
    </div>
  );
}

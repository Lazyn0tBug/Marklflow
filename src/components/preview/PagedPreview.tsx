import React, {useRef, useImperativeHandle} from 'react';
import type {PreviewView} from '../../core/platform/web/workbenchPreviewRuntime';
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
}
/** 分页显示消耗与流式显示同一份完整产物缓存 ✓。 */
export function PagedPreview({view, containerRef, handleRef, onScroll, totalLines}: Props) {
  const internal = useRef<HTMLDivElement>(null),
    pages = view.rendered;
  const owner = useRef(createScrollOwner()).current;
  useImperativeHandle(
    handleRef,
    () => ({
      place(line: number) {
        const el = (containerRef ?? internal).current;
        if (!el) return;
        /**
         * **落在块边界上** ⇒ ⇒ 块顶像素原样放进去 ⇒ ⇒ 两栏落在同一行上 ⇒ ⇒ ⇒④
         *
         * **分页把一块切开时取那一块的最上边** ⇒ ⇒ ⇒④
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
  return (
    <div
      ref={containerRef ?? internal}
      className="mf-pagination mf-view flex-1 h-full overflow-auto bg-neutral-800 select-text"
      aria-busy={view.state === 'pending'}
      data-pagination-state={
        view.state === 'ready' ? 'ready' : view.state === 'error' ? 'error' : 'pending'
      }
      aria-label="分页预览"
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
    >
      <p role="status" className="no-print text-xs text-neutral-300">
        {view.state === 'pending'
          ? '排版更新中'
          : view.state === 'error'
            ? '排版失败：' + view.error
            : '共 ' + pages?.total + ' 页'}
      </p>
      {pages && view.state === 'ready' && (
        <>
          <style>{pages.css}</style>
          <div
            data-page-count={pages.total}
            data-preview-reference={view.referenceId}
            dangerouslySetInnerHTML={{__html: pages.html}}
          />
        </>
      )}
    </div>
  );
}

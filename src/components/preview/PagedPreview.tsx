import React, {useRef, useImperativeHandle} from 'react';
import type {PreviewView} from '../../core/platform/web/workbenchPreviewRuntime';
import {createScrollOwner, type ScrollHandle} from '../workspace/sourceScroll';
import type {ScrollOrigin} from '../../application/sync/scrollCoordinator';
interface Props {
  view: PreviewView;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  handleRef?: React.RefObject<ScrollHandle | null>;
  onScroll?: (report: {origin: ScrollOrigin; ratio: number; top: number}) => void;
}
/** 分页显示消耗与流式显示同一份完整产物缓存 ✓。 */
export function PagedPreview({view, containerRef, handleRef, onScroll}: Props) {
  const internal = useRef<HTMLDivElement>(null),
    pages = view.rendered;
  const owner = useRef(createScrollOwner()).current;
  useImperativeHandle(
    handleRef,
    () => ({
      place(top: number) {
        const el = (containerRef ?? internal).current;
        if (!el) return;
        const clamped = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight));
        owner.notePlacement(clamped);
        el.scrollTop = clamped;
      },
    }),
    [containerRef, internal, owner],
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
        onScroll?.({
          origin: owner.originOf(el.scrollTop),
          ratio: el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight),
          top: el.scrollTop,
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

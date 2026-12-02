import React, {useRef, useImperativeHandle} from 'react';
import type {ThemeSpec} from '../../core/model/document';
import {documentStyle} from '../../core/render/documentPresentation';
import type {PreviewView} from '../../core/platform/web/workbenchPreviewRuntime';
import {escapeHtml} from '../../core/render/htmlPolicy';
import {createScrollOwner, type ScrollHandle} from '../workspace/sourceScroll';
import type {ScrollOrigin} from '../../application/sync/scrollCoordinator';
interface Props {
  view: PreviewView;
  theme: ThemeSpec;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  handleRef?: React.RefObject<ScrollHandle | null>;
  onScroll?: (report: {origin: ScrollOrigin; ratio: number; top: number}) => void;
  maxWidth?: number | 'full';
}
/** Presentation only; all production generation belongs to WorkbenchPreviewRuntime. */
export function ReadingPreview({
  view,
  theme,
  containerRef,
  handleRef,
  onScroll,
  maxWidth = 1024,
}: Props) {
  const internal = useRef<HTMLDivElement>(null);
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
        onScroll?.({
          origin: owner.originOf(el.scrollTop),
          ratio: el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight),
          top: el.scrollTop,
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

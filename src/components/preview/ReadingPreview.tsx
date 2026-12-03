import React, {useRef, useImperativeHandle} from 'react';
import type {ThemeSpec} from '../../core/model/document';
import {documentStyle} from '../../core/render/documentPresentation';
import type {PreviewView} from '../../core/platform/web/workbenchPreviewRuntime';
import {escapeHtml} from '../../core/render/htmlPolicy';
import {
  createScrollOwner,
  interpolate,
  previewSourcePoints,
  type ScrollHandle,
} from '../workspace/sourceScroll';
import type {ScrollOrigin} from '../../application/sync/scrollCoordinator';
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
  useImperativeHandle(
    handleRef,
    () => ({
      /**
       * **显示第几行** ✓ ⇒⇒ 像素自己算 ✓ ⇒⇒ ⇒④
       *
       * **为什么像素不出这个面板** ✓ ⇒⇒ 几何是它自己的 ✓ ⇒⇒ ⇒④
       */
      movedByUser() {
        const el = (containerRef ?? internal).current;
        return el ? owner.movedByUser(el.scrollTop) : false;
      },
      place(line: number) {
        const el = (containerRef ?? internal).current;
        if (!el) return;
        const points = previewSourcePoints(el, totalLines);
        const last = points.at(-1);
        const top =
          last && line >= last.line
            ? el.scrollHeight - el.clientHeight
            : interpolate(points, line, 'line');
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
        return interpolate(previewSourcePoints(el, totalLines), el.scrollTop, 'top');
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
        const points = previewSourcePoints(el, totalLines);
        onScroll?.({
          origin: owner.originOf(el.scrollTop),
          line: interpolate(points, el.scrollTop, 'top'),
          center: interpolate(points, el.scrollTop + el.clientHeight / 2, 'top'),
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

import React, {useCallback, useLayoutEffect, useRef, useImperativeHandle} from 'react';
import type {ThemeSpec} from '../../core/model/document';
import {documentStyle} from '../../core/render/documentPresentation';
import type {PreviewView} from '../../core/platform/web/workbenchPreviewRuntime';
import {escapeHtml} from '../../core/render/htmlPolicy';
import {
  previewBlockAtLine,
  previewPlacementTop,
  previewSourceBlocks,
  type ScrollHandle,
} from '../workspace/sourceScroll';
import {
  createPreviewRestoration,
  createPreviewVerifier,
  type PreviewFact,
} from './previewRestoration';
interface Props {
  view: PreviewView;
  theme: ThemeSpec;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  handleRef?: React.RefObject<ScrollHandle | null>;
  /** **视口动了** ✓ ⇒⇒ 只说"我变了"，不带位置 ⇒⇒ ⇒④（`INV-SYNC-7` ✓） */
  onScroll?: () => void;
  /**
   * **事实给的那一行** ✓ ⇒⇒ 排版变了按它放回 ⇒⇒ ⇒④
   *
   * **为什么由事实给** ⇒⇒ 位置只此一处 ⇒⇒ 预览不另存 ⇒⇒ ⇒④
   *
   * **同步关着时给不出** ⇒⇒ 预览待在自己的地方 ⇒⇒ ⇒④
   */
  fact?: () => PreviewFact | undefined;
  /** **文档的行数** ✓ ⇒⇒ 换算行与像素时用它 ✓ ⇒⇒ ⇒④ */
  totalLines: number;
  maxWidth?: number | 'full';
}

/** **放到哪个像素** ⇒⇒ 原样放回 ⇒⇒ 夹在能滚的范围里 ⇒⇒ ⇒④ */
function placePixel(element: HTMLElement, top: number): void {
  const clamped = Math.max(0, Math.min(top, element.scrollHeight - element.clientHeight));
  element.scrollTop = clamped;
}

/** **一轮里最多再放几次** ⇒⇒ 内容一直在动时不无限追 ⇒⇒ ⇒④ */
const MAX_REPLACES = 8;

/**
 * **采样窗口** ⇒⇒ 叫醒之后量几帧 ⇒⇒ ⇒④
 *
 * **为什么带退避** ⇒⇒ 位移多半发生在放回后的头几帧 ⇒⇒ 之后越拉越稀 ⇒⇒
 * ⇒⇒ 一直每帧量会白白强制布局 ⇒⇒ ⇒④
 *
 * **为什么要有窗口** ⇒⇒ 叫醒的信号只说"可能变了" ⇒⇒ 真正的判据是量出来的位置 ⇒⇒
 * ⇒⇒ 无论位移由什么引起（内边距、兄弟插入、节点替换、字体、锚定、夹取）⇒⇒
 * ⇒⇒ 下一次测量都会看到 ⇒⇒ 不需要知道它改了哪个盒子 ⇒⇒ ⇒④
 */
const CHECK_EAGER = 30;
const CHECK_EVERY = 4;
const CHECK_LATE = 16;
const CHECK_LIMIT = 600;

/** Presentation only; all production generation belongs to WorkbenchPreviewRuntime. */
export function ReadingPreview({
  view,
  theme,
  containerRef,
  handleRef,
  onScroll,
  fact,
  totalLines,
  maxWidth = 1024,
}: Props) {
  const internal = useRef<HTMLDivElement>(null);
  const element = useCallback(() => (containerRef ?? internal).current, [containerRef, internal]);
  /** **位置的核对器** ⇒⇒ 补观察器看不见的那一类位移 ⇒⇒ ⇒④ */
  const verifier = useRef(createPreviewVerifier()).current;
  const factRef = useRef(fact);
  factRef.current = fact;
  /** **这一轮还剩几次再放** ⇒⇒ ⇒④ */
  const replaces = useRef(0);
  /** **叫醒入口** ⇒⇒ `placeAt` 要调它 ⇒⇒ 用 ref 免得两者互相依赖 ⇒⇒ ⇒④ */
  const armRef = useRef<() => void>(() => {});
  /** **正在跑的那一条采样链** ⇒⇒ 新的叫醒让旧的那条自己停 ⇒⇒ ⇒④ */
  const checkToken = useRef(0);
  /**
   * **按行放** ✓ ⇒⇒ 落在含它的那一块的开头 ⇒⇒ ⇒④
   *
   * **pixel 在预览这边没有意义** ⇒⇒ 预览对齐的是块边界 ⇒⇒ ⇒④
   *
   * **量不出块 ⇒⇒ 对不齐** ⇒⇒ 报否 ⇒⇒ 欠着 ⇒⇒ 下一次再试 ⇒⇒ ⇒④（`INV-SYNC-17` ✓）
   *
   * **为什么** ⇒⇒ 预览刚挂上来时内容还没渲染 ⇒⇒ 那时放下去是放到文首 ⇒⇒ ⇒④
   */
  const placeAt = useCallback(
    (line: number): boolean => {
      const el = element();
      if (!el) return false;
      const blocks = previewSourceBlocks(el, totalLines);
      if (!blocks.length) return false;
      const last = blocks.at(-1);
      const top =
        last && line >= last.end
          ? el.scrollHeight - el.clientHeight
          : previewPlacementTop(blocks, line);
      placePixel(el, top);
      /**
       * **记下放下的位置** ⇒⇒ 之后核对它有没有被动过 ⇒⇒ ⇒④
       *
       * **为什么** ⇒⇒ 尺寸不变而位置变了时观察器不报 ⇒⇒ 只能自己核对 ⇒⇒ ⇒④
       */
      const block = previewBlockAtLine(blocks, line);
      if (block)
        verifier.record({scrollTop: el.scrollTop, blockLine: block.line, blockTop: block.top});
      else verifier.clear();
      armRef.current();
      return true;
    },
    [element, totalLines, verifier],
  );
  /**
   * **核对一次** ✓ ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 有些位移不让内容的高度变 ⇒⇒ 只看内容的观察器不报 ⇒⇒
   * ⇒⇒ 容器内边距跳一档（`--mf-view-padding` 12 / 18 / 24px，每档 6px）时内容整体挪 6px ⇒⇒
   * ⇒⇒ 偏移会永久保持（探针：6.3281，且锚定默认与 `none` 读数相同）⇒⇒ 这里按"谁动了什么"补上 ⇒⇒ ⇒④
   *
   * **读者动了视口就收手** ⇒⇒ 那是读者的输入 ⇒⇒ 不跟他抢 ⇒⇒ ⇒④
   *
   * **同步关着就收手** ⇒⇒ 事实给不出那一行 ⇒⇒ 预览待在自己的地方 ⇒⇒ ⇒④
   */
  const verifyNow = useCallback(() => {
    const el = element();
    const placed = verifier.placed();
    if (!el || !placed) return 'stop';
    const node = el.querySelector<HTMLElement>('[data-line="' + placed.blockLine + '"]');
    const blockTop = node
      ? node.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
      : NaN;
    const verdict = verifier.verify({scrollTop: el.scrollTop, blockTop});
    if (verdict === 'stop') {
      verifier.clear();
      return 'stop';
    }
    if (verdict === 'replace') {
      const position = factRef.current?.();
      if (!position || replaces.current <= 0) {
        verifier.clear();
        return 'stop';
      }
      replaces.current -= 1;
      placeAt(position.line);
    }
    return verdict;
  }, [element, placeAt, verifier]);
  /**
   * **叫醒** ✓ ⇒⇒ 开一段采样窗口 ⇒⇒ 判据只有"量出来的位置" ⇒⇒ ⇒④
   *
   * **谁叫醒** ⇒⇒ 放置、容器内 DOM 变更、容器尺寸变化、内容高度变化、任何 scroll 事件 ⇒⇒
   * ⇒⇒ 它们只说"可能变了" ⇒⇒ 不承担"接住某一类位移"的职责 ⇒⇒ ⇒④
   */
  const arm = useCallback(() => {
    const token = ++checkToken.current;
    let frames = 0;
    const step = () => {
      if (token !== checkToken.current) return;
      frames += 1;
      const due =
        frames <= CHECK_EAGER ||
        frames % (frames <= CHECK_EAGER * CHECK_EVERY ? CHECK_EVERY : CHECK_LATE) === 0;
      /** **只有该量的那一帧才量** ⇒⇒ 其余帧只是排队 ⇒⇒ 不白强制布局 ⇒⇒ ⇒④ */
      if (due && verifyNow() !== 'hold') return;
      if (frames < CHECK_LIMIT) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [verifyNow]);
  armRef.current = arm;
  /**
   * **容器里的 DOM 变了 ⇒⇒ 立刻核对** ✓ ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 节点变了也是一次核对的机会 ⇒⇒ 尺寸可能没变而位置变了 ⇒⇒ ⇒④
   *
   * **为什么看整个容器** ⇒⇒ 位移也可能来自内容之外的兄弟（状态段、包裹层）⇒⇒ ⇒④
   */
  useLayoutEffect(() => {
    const el = element();
    if (!el) return;
    const observer = new MutationObserver(() => {
      armRef.current();
    });
    observer.observe(el, {childList: true, subtree: true, attributes: true});
    return () => observer.disconnect();
  }, [element, verifyNow]);
  /**
   * **容器自己变了 ⇒⇒ 立刻核对** ✓ ⇒⇒ ⇒④
   *
   * **为什么必须看容器** ⇒⇒ 内边距在容器上（`.mf-view` 的 `--mf-view-padding` 按 `mf-pane`
   * ⇒⇒ 容器查询取 12 / 18 / 24px，每档 6px）⇒⇒ 内容的高度一个像素都不变 ⇒⇒
   * ⇒⇒ 只看内容的观察器永远不报 ⇒⇒ 偏移会永久保持 ⇒⇒ ⇒④
   *
   * **为什么默认的 content-box 就够** ⇒⇒ 容器是 `h-full`（定高）⇒⇒ 内边距变化只改 content-box ⇒⇒
   * ⇒⇒ 探针读数：padding 24→30 时 clientHeight 793 不变、scrollHeight +12 ⇒⇒ border-box 没动 ⇒⇒
   * ⇒⇒ 宽度变化与滚动条出现也都会改 content-box ⇒⇒ 所以 `border-box` 那一档是多余的 ⇒⇒ ⇒④
   */
  useLayoutEffect(() => {
    const el = element();
    if (!el) return;
    const onResize = () => {
      replaces.current = MAX_REPLACES;
      armRef.current();
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [element, verifyNow]);
  useImperativeHandle(
    handleRef,
    () => ({
      place: (line: number, _pixel: number) => {
        replaces.current = MAX_REPLACES;
        return placeAt(line);
      },
      placePixel: (top: number) => {
        const el = element();
        if (!el) return;
        placePixel(el, top);
        /** **同步关着时的存档还原** ⇒⇒ 不由事实管 ⇒⇒ 不核对 ⇒⇒ ⇒④ */
        verifier.clear();
      },
    }),
    [element, placeAt, verifier],
  );
  /**
   * **排版变了 ⇒⇒ 自己放回自己** ✓ ⇒⇒ ⇒④
   *
   * **看的是内容那一块** ⇒⇒ 容器的大小不动 ⇒⇒ 变的是内容的高度 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 宽度变了 ⇒⇒ 重排 ⇒⇒ 内容变高 ⇒⇒ 这里放回 ⇒⇒ ⇒④
   *
   * **为什么自己放** ⇒⇒ 应用放在输入视图上 ⇒⇒ 输入视图被清掉 ⇒⇒ 读者的那一下就没了 ⇒⇒ ⇒④
   *
   * **回调拿最新的** ⇒⇒ 观察器不跟着换 ⇒⇒ 换一次就重新观察一次 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 每次渲染都重连 ⇒⇒ 每重连一次就报一次 ⇒⇒ ⇒④
   */
  const articleRef = useRef<HTMLElement | null>(null);
  const restoration = useRef(createPreviewRestoration()).current;
  useLayoutEffect(() => {
    const article = articleRef.current;
    if (!article) return;
    const observer = new ResizeObserver(() => {
      replaces.current = MAX_REPLACES;
      restoration.restore(
        view.mdHash ?? '',
        () => factRef.current?.(),
        (line) => placeAt(line),
      );
    });
    observer.observe(article);
    return () => observer.disconnect();
  }, [restoration, placeAt, view.mdHash]);
  const busy = view.state === 'pending',
    html =
      view.state === 'error'
        ? '<pre class="mf-diagnostic">' + escapeHtml(view.error ?? '预览失败') + '</pre>'
        : (view.rendered?.html ?? '');
  return (
    <div
      ref={containerRef ?? internal}
      onScroll={() => {
        armRef.current();
        onScroll?.();
      }}
      className="mf-view flex-1 h-full overflow-auto bg-neutral-100 dark:bg-neutral-900 select-text"
      /**
       * **锚定写明为开** ✓ ⇒⇒ 与总体设计 §4.3.9 一致 ⇒⇒ ⇒④
       *
       * **为什么依赖它** ⇒⇒ 读者滚动之后核对器收手（那是读者的输入）⇒⇒
       * ⇒⇒ 那时的内容位移仍要靠锚定兜底 ⇒⇒ 关掉会带来新的跳动 ⇒⇒ ⇒④
       *
       * **它不管什么** ⇒⇒ 容器自身的内边距变化（探针：默认与 `none` 读数相同）⇒⇒
       * ⇒⇒ 那一类由核对器量位置来管 ⇒⇒ ⇒④
       */
      style={{overflowAnchor: 'auto'}}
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
          ref={articleRef}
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

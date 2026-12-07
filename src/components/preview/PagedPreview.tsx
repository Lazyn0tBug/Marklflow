import React, {useCallback, useLayoutEffect, useRef, useImperativeHandle, useState} from 'react';
import type {PreviewView} from '../../core/platform/web/workbenchPreviewRuntime';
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
import {overflowingPages} from './pageOverflow';
interface Props {
  view: PreviewView;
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

/** 分页显示消耗与流式显示同一份完整产物缓存 ✓。 */
export function PagedPreview({view, containerRef, handleRef, onScroll, fact, totalLines}: Props) {
  const internal = useRef<HTMLDivElement>(null),
    pages = view.rendered;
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
   * **分页把一块切开时取那一块的最上边** ⇒ ⇒ ⇒④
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
   * **核对一次** ✓ ⇒⇒ 与流式预览同一套规则 ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 有些位移不让内容的高度变 ⇒⇒ 只看内容的观察器不报 ⇒⇒
   * ⇒⇒ 容器内边距跳一档（`--mf-view-padding` 12 / 18 / 24px，每档 6px）时内容整体挪 6px ⇒⇒
   * ⇒⇒ 偏移会永久保持（探针：6.3281，且锚定默认与 `none` 读数相同）⇒⇒ 这里按"谁动了什么"补上 ⇒⇒ ⇒④
   *
   * **读者动了视口就收手** ⇒⇒ 那是读者的输入 ⇒⇒ 不跟他抢 ⇒⇒ ⇒④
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
   * **容器自己变了 ⇒⇒ 立刻核对** ✓ ⇒⇒ 与流式预览同一套规则 ⇒⇒ ⇒④
   *
   * **为什么必须看容器** ⇒⇒ 内边距在容器上 ⇒⇒ 内容的高度一个像素都不变 ⇒⇒ 只看内容的观察器永远不报 ⇒⇒ ⇒④
   *
   * **为什么默认的 content-box 就够** ⇒⇒ 容器是定高 ⇒⇒ 内边距变化只改 content-box（border-box 不动）⇒⇒
   * ⇒⇒ 宽度变化与滚动条出现也都会改 content-box ⇒⇒ `border-box` 那一档是多余的 ⇒⇒ ⇒④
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
   *
   * **为什么自己放** ⇒⇒ 应用放在输入视图上 ⇒⇒ 输入视图被清掉 ⇒⇒ 读者的那一下就没了 ⇒⇒ ⇒④
   */
  const contentRef = useRef<HTMLDivElement | null>(null);
  const restoration = useRef(createPreviewRestoration()).current;
  /**
   * **哪些页溢出了页框** ✓ ⇒⇒ 注入之后量的 ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 屏外分页 ⇒⇒ 字符串注回预览 ⇒⇒ 显示出来的那份没人检查过 ⇒⇒ ⇒④
   * ⇒⇒ 原则 §2 第 5 条：**生成之后要感知** ⇒⇒ ⇒④
   *
   * **为什么不是失败** ⇒⇒ 页面照样能看 ⇒⇒ 它是**诊断** ⇒⇒ 报在状态行上 ⇒⇒ ⇒④
   * ⇒⇒ 要不要重分页留给 M3 的结论 ⇒⇒ ⇒④
   */
  const [overflowPages, setOverflowPages] = useState<readonly number[]>([]);
  const measureOverflow = useCallback(() => {
    const content = contentRef.current;
    if (!content) return;
    setOverflowPages(overflowingPages(content));
  }, []);
  useLayoutEffect(() => {
    measureOverflow();
  }, [measureOverflow, pages?.html, view.referenceId]);
  /**
   * **内容变了 ⇒⇒ 再量一次** ✓ ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 注入只是其中一次变化 ⇒⇒ 字体加载、图片加载、样式变化都会改页内排版 ⇒⇒ ⇒④
   * ⇒⇒ 只在"注入那一刻"量 ⇒⇒ 后面变了就没人知道 ⇒⇒ ⇒④
   *
   * **触发只叫醒** ⇒⇒ 判据仍是量出来的那个伸出量 ⇒⇒ ⇒④
   */
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    let frame: number | undefined;
    const schedule = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        measureOverflow();
      });
    };
    const mutations = new MutationObserver(schedule);
    mutations.observe(content, {childList: true, subtree: true, attributes: true});
    const sizes = new ResizeObserver(schedule);
    sizes.observe(content);
    return () => {
      mutations.disconnect();
      sizes.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
    /**
     * **依赖里带产物** ⇒⇒ 分页产物注入之后这个效果才跑 ⇒⇒ 观察器才挂得上 ⇒⇒ ⇒④
     *
     * **为什么** ⇒⇒ 内容那块在产物到达之前不在场 ⇒⇒ 效果先跑一次就返回了 ⇒⇒ ⇒④
     * ⇒⇒ 之后依赖不变 ⇒⇒ 观察器一直没挂 ⇒⇒ 后面内容变了也没人重量 ⇒⇒ ⇒④
     */
  }, [measureOverflow, pages?.html]);
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const observer = new ResizeObserver(() => {
      replaces.current = MAX_REPLACES;
      restoration.restore(
        view.mdHash ?? '',
        () => factRef.current?.(),
        (line) => placeAt(line),
      );
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [restoration, placeAt, view.mdHash, view.state]);
  return (
    <div
      ref={containerRef ?? internal}
      className="mf-pagination mf-view flex-1 h-full overflow-auto bg-neutral-800 select-text"
      /** **锚定写明为开** ✓ ⇒⇒ 与流式预览同一条理由 ⇒⇒ ⇒④ */
      style={{overflowAnchor: 'auto'}}
      aria-busy={view.state === 'pending'}
      data-pagination-state={
        view.state === 'ready' ? 'ready' : view.state === 'error' ? 'error' : 'pending'
      }
      aria-label="分页预览"
      onScroll={() => {
        armRef.current();
        onScroll?.();
      }}
    >
      <p role="status" className="no-print text-xs text-neutral-300">
        {view.state === 'pending'
          ? '排版更新中'
          : view.state === 'error'
            ? '排版失败：' + view.error
            : '共 ' +
              pages?.total +
              ' 页' +
              (overflowPages.length
                ? '（第 ' + overflowPages.join('、') + ' 页内容超出页框）'
                : '')}
      </p>
      {pages && view.state === 'ready' && (
        <>
          <style>{pages.css}</style>
          <div
            ref={contentRef}
            data-page-count={pages.total}
            data-preview-reference={view.referenceId}
            dangerouslySetInnerHTML={{__html: pages.html}}
          />
        </>
      )}
    </div>
  );
}

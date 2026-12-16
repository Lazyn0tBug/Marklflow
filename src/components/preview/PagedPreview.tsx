import React, {useCallback, useLayoutEffect, useRef, useState} from 'react';
import type {PreviewView} from '@/src/platform/web/workbenchPreviewRuntime';
import type {PreviewReadings} from '../../application/layout/readings';
import type {PreviewFact} from './previewRestoration';
import {usePreviewPlacement} from './usePreviewPlacement';
import {overflowingPages} from './pageOverflow';
interface Props {
  view: PreviewView;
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
}

/** 分页显示消耗与流式显示同一份完整产物缓存 ✓。 */
export function PagedPreview({
  view,
  containerRef,
  handleRef,
  onScroll,
  fact,
  totalLines,
  restoreTop,
}: Props) {
  const internal = useRef<HTMLDivElement>(null),
    pages = view.rendered;
  const element = useCallback(() => (containerRef ?? internal).current, [containerRef, internal]);
  /**
   * **排版变了 ⇒⇒ 自己放回自己** ✓ ⇒⇒⇒④
   *
   * **看的是内容那一块** ⇒⇒ 容器的大小不动 ⇒⇒ 变的是内容的高度 ⇒⇒⇒④
   *
   * **为什么自己放** ⇒⇒ 应用放在输入视图上 ⇒⇒ 输入视图被清掉 ⇒⇒ 读者的那一下就没了 ⇒⇒⇒④
   */
  const contentRef = useRef<HTMLDivElement | null>(null);
  /**
   * **哪些页溢出了页框** ✓ ⇒⇒ 注入之后量的 ⇒⇒⇒④
   *
   * **为什么** ⇒⇒ 屏外分页 ⇒⇒ 字符串注回预览 ⇒⇒ 显示出来的那份没人检查过 ⇒⇒⇒④
   * ⇒⇒ 原则 §2 第 5 条：**生成之后要感知** ⇒⇒⇒④
   *
   * **为什么不是失败** ⇒⇒ 页面照样能看 ⇒⇒ 它是**诊断** ⇒⇒ 报在状态行上 ⇒⇒⇒④
   * ⇒⇒ 要不要重分页留给 M3 的结论 ⇒⇒⇒④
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
   * **内容变了 ⇒⇒ 再量一次** ✓ ⇒⇒⇒④
   *
   * **为什么** ⇒⇒ 注入只是其中一次变化 ⇒⇒ 字体加载、图片加载、样式变化都会改页内排版 ⇒⇒⇒④
   * ⇒⇒ 只在"注入那一刻"量 ⇒⇒ 后面变了就没人知道 ⇒⇒⇒④
   *
   * **触发只叫醒** ⇒⇒ 判据仍是量出来的那个伸出量 ⇒⇒⇒④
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
     * **依赖里带产物** ⇒⇒ 分页产物注入之后这个效果才跑 ⇒⇒ 观察器才挂得上 ⇒⇒⇒④
     *
     * **为什么** ⇒⇒ 内容那块在产物到达之前不在场 ⇒⇒ 效果先跑一次就返回了 ⇒⇒⇒④
     * ⇒⇒ 之后依赖不变 ⇒⇒ 观察器一直没挂 ⇒⇒ 后面内容变了也没人重量 ⇒⇒⇒④
     */
  }, [measureOverflow, pages?.html]);
  /**
   * **落位与核对** ⇒⇒ 与流式预览共用一份 ⇒⇒ 预览读数挂到把手上 ⇒⇒⇒④（`usePreviewPlacement.ts`，测量层 L3）
   * ⇒⇒ 分页的内容只在就绪时挂上 ⇒⇒ 渲染状态作为内容重挂的标记 ⇒⇒⇒④
   */
  const placement = usePreviewPlacement({
    element,
    content: contentRef,
    handleRef,
    fact,
    totalLines,
    mdHash: view.mdHash,
    restoreTop,
    contentKey: view.state,
  });
  /**
   * **显示级适宽** ✓（2026-12-16 实单 ✓）：页盒是**物理毫米**（§7.2 ✓）⇒⇒ 面板窄于纸宽时
   * 页右缘初始就在视口外（实测 1600 宽视口下页右缘仍越界 138px ✓）⇒⇒ 缩放把整页收进视口。
   *
   * **只动显示、不动布局** ✓：分页照旧按物理尺寸发生（§7.2 禁的是"缩小整页实现手机阅读"
   * 那种**布局**适配 ✓）⇒⇒ 换纸（B5/A3 ✓）、内容重排都按原尺寸 ⇒⇒ 这里只是视口变换 ✓。
   * **量的是盒子的布局宽**（`offsetWidth` ✓，实测在 zoom 下不变 ✓）⇒⇒ 反复重算不漂 ✓；
   * 视觉坐标（`getBoundingClientRect` ✓）随缩放 ⇒⇒ 位置同步天然按视觉对 ✓。
   */
  const [fit, setFit] = useState(1);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const refit = useCallback(() => {
    const sheet = contentRef.current?.querySelector<HTMLElement>('.pagedjs_page');
    const availableHost = statusRef.current;
    if (!sheet || !availableHost) return;
    // **可用宽量盒子、不解析计算样式** ✓（测量层 L2 ✓，`check:css-knowledge` 门禁 ✓）：
    // 流内块级兄弟（状态行 ✓）的 `clientWidth` 就是容器的内容宽 ⇒⇒ 它在缩放包装之外 ⇒⇒ 不受 fit 影响 ✓。
    const available = availableHost.clientWidth;
    const paper = sheet.offsetWidth;
    if (!(available > 0) || !(paper > 0)) return;
    setFit((prior) => {
      const next = Math.min(1, available / paper);
      return Math.abs(prior - next) < 0.001 ? prior : next;
    });
  }, []);
  useLayoutEffect(() => {
    refit();
  }, [refit, pages?.html, view.referenceId]);
  useLayoutEffect(() => {
    const container = element();
    if (!container) return;
    const sizes = new ResizeObserver(refit);
    sizes.observe(container);
    return () => sizes.disconnect();
  }, [refit, element]);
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
      className="mf-pagination mf-view flex-1 h-full overflow-auto bg-neutral-800 select-text"
      /** **锚定写明为开** ✓ ⇒⇒ 与流式预览同一条理由 ⇒⇒⇒④ */
      style={{overflowAnchor: 'auto'}}
      aria-busy={view.state === 'pending'}
      data-pagination-state={
        view.state === 'ready' ? 'ready' : view.state === 'error' ? 'error' : 'pending'
      }
      aria-label="分页预览"
      onScroll={() => {
        placement.wake();
        onScroll?.();
      }}
    >
      <p ref={statusRef} role="status" className="no-print text-xs text-neutral-300">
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
            style={{zoom: fit}}
            dangerouslySetInnerHTML={{__html: pages.html}}
          />
        </>
      )}
    </div>
  );
}

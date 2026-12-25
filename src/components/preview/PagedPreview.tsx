import React, {useCallback, useLayoutEffect, useRef, useState} from 'react';
import type {ThemeSpec} from '@marklflow/engine/model';
import {documentStyle} from '@marklflow/engine';
import type {PreviewView} from '../../application/rendering';
import type {PreviewReadings} from '../../application/layout/readings';
import type {PreviewFact} from './previewRestoration';
import {usePreviewPlacement} from './usePreviewPlacement';
import {overflowingPages} from './pageOverflow';
interface Props {
  view: PreviewView;
  theme?: ThemeSpec;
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
  /**
   * **溢出诊断报给应用状态栏** ✓（2026-12-20 真机验收反馈 ✓）⇒⇒ 预览列不自设状态行 ✓
   * ⇒⇒ 值去重后才报 ⇒⇒ 观察器噪音不引起 App 整树重渲染 ✓。
   */
  onOverflowChange?: (pages: readonly number[]) => void;
}

/** 分页显示消耗与流式显示同一份完整产物缓存 ✓。 */
export function PagedPreview({
  view,
  theme,
  containerRef,
  handleRef,
  onScroll,
  fact,
  totalLines,
  restoreTop,
  onOverflowChange,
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
  const overflowRef = useRef<readonly number[]>([]);
  const reportOverflow = useCallback(
    (next: readonly number[]) => {
      const previous = overflowRef.current;
      if (
        previous.length === next.length &&
        previous.every((value, index) => value === next[index])
      )
        return;
      overflowRef.current = next;
      onOverflowChange?.(next);
    },
    [onOverflowChange],
  );
  const measureOverflow = useCallback(() => {
    const content = contentRef.current;
    // 不在场（过场/出错）⇒⇒ 报空 ⇒⇒ 状态栏不挂上一份文档的旧诊断 ✓。
    reportOverflow(content ? overflowingPages(content) : []);
  }, [reportOverflow]);
  useLayoutEffect(() => {
    measureOverflow();
  }, [measureOverflow, pages?.html, view.referenceId]);
  useLayoutEffect(() => {
    return () => {
      overflowRef.current = [];
      onOverflowChange?.([]);
    };
  }, [onOverflowChange]);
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
   * **显示级适宽** ✓（2026-12-16 实单 ✓，2026-12-20 几何修复 ✓）：
   * - 可用宽量 `.mf-view` 内流内舞台 `stageRef.clientWidth`（天然扣除 `.mf-view` 左右内边距与纵向滚动条，
   *   不解析计算样式，遵守 `check:css-knowledge` 门禁 ✓）。
   * - 用纯显示变换 `transform: scale(fit)` 而非 CSS `zoom`：分页页盒的物理布局尺寸（`offsetWidth`/`offsetHeight`）
   *   在任何缩放比下恒定不变，不再因 Blink 缩放像素量化在 1122/1123 间跳 1px（`INV-PAGE-5` ✓）；
   * - 外层 `mf-pagination-frame` 显式收束缩放后的宽高并做 `overflow: clip`，视觉宽与滚动区宽同步收进视口、
   *   不产生横向溢出，同时借 `overflow-clip-margin` 完整保留纸缘阴影 ✓。
   */
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [fitBox, setFitBox] = useState<{fit: number; width: number; height: number}>({
    fit: 1,
    width: 0,
    height: 0,
  });
  const refit = useCallback(() => {
    const content = contentRef.current;
    const sheet = content?.querySelector<HTMLElement>('.pagedjs_page');
    const stage = stageRef.current;
    if (!content || !sheet || !stage) return;
    const available = stage.clientWidth;
    const paper = sheet.offsetWidth;
    const contentHeight = content.offsetHeight;
    if (!(available > 0) || !(paper > 0)) return;
    const nextFit = Math.min(1, available / paper);
    const nextWidth = nextFit < 1 ? Math.min(available, Math.floor(paper * nextFit)) : paper;
    const nextHeight = nextFit < 1 ? Math.ceil(contentHeight * nextFit) : contentHeight;
    setFitBox((prior) => {
      if (
        Math.abs(prior.fit - nextFit) < 0.001 &&
        Math.abs(prior.width - nextWidth) < 1 &&
        Math.abs(prior.height - nextHeight) < 1
      )
        return prior;
      return {fit: nextFit, width: nextWidth, height: nextHeight};
    });
  }, []);
  useLayoutEffect(() => {
    refit();
  }, [refit, pages?.html, view.referenceId]);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const content = contentRef.current;
    if (!stage) return;
    const sizes = new ResizeObserver(refit);
    sizes.observe(stage);
    if (content) sizes.observe(content);
    return () => sizes.disconnect();
  }, [refit, pages?.html, view.referenceId]);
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
      className="mf-pagination mf-view flex-1 h-full overflow-auto bg-preview-backdrop select-text"
      /** **锚定写明为开** ✓ ⇒⇒ 与流式预览同一条理由 ⇒⇒⇒④ */
      style={(() => {
        if (!theme) return {overflowAnchor: 'auto'} as React.CSSProperties;
        const base = documentStyle(theme);
        const slotVar =
          theme.fontFamily === 'serif'
            ? '--mf-doc-serif-font'
            : theme.fontFamily === 'mono'
              ? '--mf-doc-mono-font'
              : '--mf-doc-sans-font';
        return {
          overflowAnchor: 'auto',
          ...base,
          '--mf-font': `var(${slotVar}, ${base['--mf-font']})`,
          '--mf-doc-code-font': `var(--mf-doc-mono-font, ${base['--mf-doc-code-font']})`,
        } as React.CSSProperties;
      })()}
      aria-busy={view.state === 'pending'}
      data-pagination-state={
        view.state === 'ready' ? 'ready' : view.state === 'error' ? 'error' : 'pending'
      }
      data-md-hash={view.mdHash}
      aria-label="分页预览"
      onScroll={() => {
        placement.wake();
        onScroll?.();
      }}
    >
      {/**
       * **列里不再自设状态行** ✓（2026-12-20 真机验收反馈 ✓）：页数、更新中、失败、溢出诊断
       * **全部住应用底部状态显示台右区**（`preview.pagination` 通道 ✓）⇒⇒ 这里只管纸 ✓ ⇒⇒⇒④
       */}
      <div ref={stageRef} className="w-full py-3">
        {pages && view.state === 'ready' && (
          <>
            <style>{pages.css}</style>
            <div
              className="mf-pagination-frame mx-auto"
              style={
                fitBox.fit < 1 && fitBox.height > 0
                  ? {width: fitBox.width, height: fitBox.height}
                  : {width: 'fit-content'}
              }
            >
              <div
                ref={contentRef}
                data-page-count={pages.total}
                data-preview-reference={view.referenceId}
                className="w-fit origin-top-left"
                style={fitBox.fit < 1 ? {transform: `scale(${fitBox.fit})`} : undefined}
                dangerouslySetInnerHTML={{__html: pages.html}}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

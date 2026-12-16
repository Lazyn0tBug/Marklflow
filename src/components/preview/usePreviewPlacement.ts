/**
 * **预览的落位与核对：两种预览共用的一份** ⇒⇒ 测量层第 2 条的实现 ⇒⇒⇒④（测量层 §6 L3）
 *
 * **模型** ⇒⇒ 按事实给的那一行把块放到视口顶 ⇒⇒ 之后在采样窗口里核对量出来的位置 ⇒⇒ 被挪了就再放（有上限）⇒⇒
 * 排版变了就自己放回自己 ⇒⇒ 预览读数（`PreviewReadings`）挂到把手上 ⇒⇒⇒④
 *
 * **为什么并成一份** ⇒⇒ 流式与分页两份逐行相同 153 行（占较小者 75%）⇒⇒ 两份会各自漂 ⇒⇒⇒④
 * ⇒⇒ 两种预览只在"内容节点何时挂上"上不同 ⇒⇒ 由 `contentKey` 表达 ⇒⇒⇒④
 *
 * **判据只看量出来的位置** ⇒⇒ 观察器与事件只叫醒 ⇒⇒⇒④（《测量，不复刻》§2、《预览的放置》§五）
 *
 * **不归它管** ⇒⇒ 预览内容怎么渲染（各预览组件）⇒⇒ 块怎么量（`core/platform/web/layout/previewBlocks.ts`）⇒⇒
 * 什么时候该放（`viewSync`）⇒⇒⇒④
 */
import React, {useCallback, useImperativeHandle, useLayoutEffect, useRef} from 'react';
import type {PreviewReadings} from '../../application/layout/readings';
import {
  previewBlockAtLine,
  previewBlockAtTop,
  previewPlacementTop,
  previewSourceBlocks,
} from '@/src/platform/web/layout/previewBlocks';
import {
  createPreviewRestoration,
  createPreviewVerifier,
  type PreviewFact,
} from './previewRestoration';

/** **放到哪个像素** ⇒⇒ 原样放回 ⇒⇒ 夹在能滚的范围里 ⇒⇒⇒④ */
function placePixel(element: HTMLElement, top: number): void {
  const clamped = Math.max(0, Math.min(top, element.scrollHeight - element.clientHeight));
  element.scrollTop = clamped;
}

/** **一轮里最多再放几次** ⇒⇒ 内容一直在动时不无限追 ⇒⇒⇒④ */
const MAX_REPLACES = 8;

/**
 * **采样窗口** ⇒⇒ 叫醒之后量几帧 ⇒⇒⇒④
 *
 * **为什么带退避** ⇒⇒ 位移多半发生在放回后的头几帧 ⇒⇒ 之后越拉越稀 ⇒⇒
 * ⇒⇒ 一直每帧量会白白强制布局 ⇒⇒⇒④
 *
 * **为什么要有窗口** ⇒⇒ 叫醒的信号只说"可能变了" ⇒⇒ 真正的判据是量出来的位置 ⇒⇒
 * ⇒⇒ 无论位移由什么引起（内边距、兄弟插入、节点替换、字体、锚定、夹取）⇒⇒
 * ⇒⇒ 下一次测量都会看到 ⇒⇒ 不需要知道它改了哪个盒子 ⇒⇒⇒④
 */
const CHECK_EAGER = 30;
const CHECK_EVERY = 4;
const CHECK_LATE = 16;
const CHECK_LIMIT = 600;

export interface PreviewPlacementOptions {
  /** 滚动容器 ⇒⇒ */
  readonly element: () => HTMLElement | null;
  /** 内容节点 ⇒⇒ 它的高度变了就自己放回自己 ⇒⇒ */
  readonly content: React.RefObject<HTMLElement | null>;
  readonly handleRef?: React.RefObject<PreviewReadings | null> | undefined;
  /**
   * **事实给的那一行** ✓ ⇒⇒ 排版变了按它放回 ⇒⇒ 位置只此一处、预览不另存 ⇒⇒ 同步关着时给不出 ⇒⇒⇒④
   */
  readonly fact?: (() => PreviewFact | undefined) | undefined;
  /** **文档的行数** ✓ ⇒⇒ 换算行与像素时用它 ✓ ⇒⇒ */
  readonly totalLines: number;
  /** 内容身份 ⇒⇒ 换了内容才重新放回 ⇒⇒ */
  readonly mdHash: string | undefined;
  /**
   * **内容节点重挂的标记** ⇒⇒ 分页预览的内容只在就绪时挂上 ⇒⇒ 传渲染状态 ⇒⇒ 流式预览的内容常驻 ⇒⇒ 不传 ⇒⇒⇒④
   */
  readonly contentKey?: unknown;
  /**
   * **它自己的位置存着多少** ✓ ⇒⇒ 重建了就放回去 ⇒⇒⇒④
   *
   * **为什么由外面给** ⇒⇒ 位置归会话管 ⇒⇒ 预览不存它 ⇒⇒⇒④（`INV-WB-4` ✓）
   *
   * **没有就是不放** ✓ ⇒⇒ 同步开着的时候不放 ⇒⇒⇒④
   */
  readonly restoreTop?: (() => number | undefined) | undefined;
}

/**
 * **装上落位与核对** ⇒⇒ 返回"叫醒"⇒⇒ 预览的 scroll 事件调它 ⇒⇒⇒④
 */
export function usePreviewPlacement(options: PreviewPlacementOptions): {wake: () => void} {
  const {element, content, handleRef, totalLines, mdHash, contentKey, restoreTop} = options;
  /**
   * **上一个是哪个节点** ✓ ⇒⇒ 换了就是"被重建了" ⇒⇒⇒④
   *
   * **为什么在这里** ⇒⇒ "预览被重建了没有"是预览自己的事 ⇒⇒⇒④
   */
  const positioned = useRef<HTMLElement | null>(null);
  /** **位置的核对器** ⇒⇒ 补观察器看不见的那一类位移 ⇒⇒⇒④ */
  const verifier = useRef(createPreviewVerifier()).current;
  const factRef = useRef(options.fact);
  factRef.current = options.fact;
  /** **这一轮还剩几次再放** ⇒⇒⇒④ */
  const replaces = useRef(0);
  /** **叫醒入口** ⇒⇒ `placeAt` 要调它 ⇒⇒ 用 ref 免得两者互相依赖 ⇒⇒⇒④ */
  const armRef = useRef<() => void>(() => {});
  /** **正在跑的那一条采样链** ⇒⇒ 新的叫醒让旧的那条自己停 ⇒⇒⇒④ */
  const checkToken = useRef(0);
  /**
   * **预览被重建了 ⇒⇒ 把它自己的位置放回去** ✓ ⇒⇒⇒④
   *
   * **为什么在这里判** ⇒⇒ 重建了没有是预览自己的事 ⇒⇒⇒④
   * ⇒⇒ **⇒⇒ 外面判 ⇒⇒ 外面就得记着上一个节点** ⇒⇒⇒④
   */
  useLayoutEffect(() => {
    if (!restoreTop) return;
    const el = element();
    if (!el) return;
    const saved = restoreTop();
    /**
     * **没有要放的位置 ⇒⇒ 不放、也不记它** ⇒⇒⇒④
     *
     * **为什么"也不记"要紧** ⇒⇒ 记了它 ⇒⇒ 后面就再也不会放 ⇒⇒⇒④
     * ⇒⇒ **⇒⇒ 同步开着的时候放不了 ⇒⇒ 那时候不能把它记成"已经放过了"** ⇒⇒⇒④
     */
    if (saved === undefined) return;
    const rebuilt = positioned.current !== el;
    positioned.current = el;
    // **没重建 ⇒⇒ 不动它** ⇒⇒⇒④
    if (!rebuilt) return;
    if (saved > 0) handleRef?.current?.placePixel(saved);
  });
  /**
   * **按行放** ✓ ⇒⇒ 落在含它的那一块的开头 ⇒⇒⇒④
   *
   * **pixel 在预览这边没有意义** ⇒⇒ 预览对齐的是块边界 ⇒⇒⇒④
   *
   * **量不出块 ⇒⇒ 对不齐** ⇒⇒ 报否 ⇒⇒ 欠着 ⇒⇒ 下一次再试 ⇒⇒⇒④（`INV-SYNC-17` ✓）
   *
   * **为什么** ⇒⇒ 预览刚挂上来时内容还没渲染 ⇒⇒ 那时放下去是放到文首 ⇒⇒⇒④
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
          : /** 锚定块顶落在固定上沿（透明边框）**之下** ✓：块顶的坐标含容器上沿内衬 ⇒⇒ 不减会被边框裁掉 12px（与编辑器首行错位，2026-12-16） */
            previewPlacementTop(blocks, line) - el.clientTop;
      placePixel(el, top);
      /**
       * **记下放下的位置** ⇒⇒ 之后核对它有没有被动过 ⇒⇒⇒④
       *
       * **为什么** ⇒⇒ 尺寸不变而位置变了时观察器不报 ⇒⇒ 只能自己核对 ⇒⇒⇒④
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
   * **核对一次** ✓ ⇒⇒⇒④
   *
   * **为什么** ⇒⇒ 有些位移不让内容的高度变 ⇒⇒ 只看内容的观察器不报 ⇒⇒
   * ⇒⇒ 容器上的块向留白变化（2026-12-16 起是固定透明边框，旧机制是 `--mf-view-padding` 跳档）
   * ⇒⇒ 会把内容整体挪 ⇒⇒ 偏移会永久保持（探针：6.3281，且锚定默认与 `none` 读数相同）⇒⇒ 这里按"谁动了什么"补上 ⇒⇒⇒④
   *
   * **读者动了视口就收手** ⇒⇒ 那是读者的输入 ⇒⇒ 不跟他抢 ⇒⇒⇒④
   *
   * **同步关着就收手** ⇒⇒ 事实给不出那一行 ⇒⇒ 预览待在自己的地方 ⇒⇒⇒④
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
   * **叫醒** ✓ ⇒⇒ 开一段采样窗口 ⇒⇒ 判据只有"量出来的位置" ⇒⇒⇒④
   *
   * **谁叫醒** ⇒⇒ 放置、容器内 DOM 变更、容器尺寸变化、内容高度变化、任何 scroll 事件 ⇒⇒
   * ⇒⇒ 它们只说"可能变了" ⇒⇒ 不承担"接住某一类位移"的职责 ⇒⇒⇒④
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
      /** **只有该量的那一帧才量** ⇒⇒ 其余帧只是排队 ⇒⇒ 不白强制布局 ⇒⇒⇒④ */
      if (due && verifyNow() !== 'hold') return;
      if (frames < CHECK_LIMIT) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [verifyNow]);
  armRef.current = arm;
  /**
   * **容器里的 DOM 变了 ⇒⇒ 立刻核对** ✓ ⇒⇒⇒④
   *
   * **为什么** ⇒⇒ 节点变了也是一次核对的机会 ⇒⇒ 尺寸可能没变而位置变了 ⇒⇒⇒④
   *
   * **为什么看整个容器** ⇒⇒ 位移也可能来自内容之外的兄弟（状态段、包裹层）⇒⇒⇒④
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
   * **容器自己变了 ⇒⇒ 立刻核对** ✓ ⇒⇒⇒④
   *
   * **为什么必须看容器** ⇒⇒ 块向留白在容器上（2026-12-16 起是固定透明边框；旧机制是
   * `.mf-view` 的 `--mf-view-padding` 按 `mf-pane` 容器查询跳档，每档 6px）⇒⇒
   * ⇒⇒ 内容的高度一个像素都不变 ⇒⇒ 只看内容的观察器永远不报 ⇒⇒ 偏移会永久保持 ⇒⇒⇒④
   *
   * **为什么默认的 content-box 就够** ⇒⇒ 容器是 `h-full`（定高）⇒⇒ 内边距变化只改 content-box ⇒⇒
   * ⇒⇒ 探针读数：padding 24→30 时 clientHeight 793 不变、scrollHeight +12 ⇒⇒ border-box 没动 ⇒⇒
   * ⇒⇒ 宽度变化与滚动条出现也都会改 content-box ⇒⇒ 所以 `border-box` 那一档是多余的 ⇒⇒⇒④
   */
  useLayoutEffect(() => {
    const el = element();
    if (!el) return;
    /**
     * **上一次见过的固定上沿宽** ✓ ⇒⇒ 裁剪顶的基准（`clientTop`）⇒⇒⇒④
     *
     * **为什么单独盯它** ⇒⇒ 块向留白是透明边框（间距契约 §0 增补二，2026-12-16）⇒⇒ 它变了 ⇒⇒
     * ⇒⇒ 裁剪顶整体挪动，浏览器锚定会把内容按原样钉住（探针：边框 +6 ⇒⇒ scrollTop 自 +6、
     * 内容不动 ⇒⇒ 核对器按"补偿已补满"判 hold）⇒⇒ 锚定块顶就停在裁剪顶之上被裁掉 ⇒⇒
     * ⇒⇒ **基准挪了 ⇒⇒ 按事实重放一次**，不走核对的差值路径 ⇒⇒⇒④
     */
    let stripWidth = el.clientTop;
    const onResize = () => {
      replaces.current = MAX_REPLACES;
      if (el.clientTop !== stripWidth) {
        stripWidth = el.clientTop;
        const line = factRef.current?.()?.line;
        if (line !== undefined) {
          placeAt(line);
          return;
        }
      }
      armRef.current();
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [element, verifyNow, placeAt]);
  /**
   * **预览读数挂到把手上** ⇒⇒ 端口形状出自测量层（`PreviewReadings`）⇒⇒⇒④（L3）
   *
   * **视口顶在哪一块由预览自己量** ⇒⇒ 应用不再自己重算块、不再读预览的 `scrollTop` ⇒⇒⇒④（`INV-WB-10`）
   */
  useImperativeHandle(
    handleRef,
    () => ({
      blockAtTop: () => {
        const el = element();
        if (!el) return null;
        /** 视口顶在块坐标里的位置 = scrollTop + 固定上沿 ✓：与 placeAt 的 -clientTop 同一套坐标 ⇒⇒ 回报的块与落位的块仍是同一块（`previewBlocks` §往返 ✓） */
        const block = previewBlockAtTop(
          previewSourceBlocks(el, totalLines),
          el.scrollTop + el.clientTop,
        );
        return block ? {start: block.line, end: block.end} : null;
      },
      align: (line: number) => {
        replaces.current = MAX_REPLACES;
        return placeAt(line);
      },
      scrollTop: () => element()?.scrollTop ?? null,
      placePixel: (top: number) => {
        const el = element();
        if (!el) return;
        placePixel(el, top);
        /** **同步关着时的存档还原** ⇒⇒ 不由事实管 ⇒⇒ 不核对 ⇒⇒⇒④ */
        verifier.clear();
      },
    }),
    [element, placeAt, verifier, totalLines],
  );
  /**
   * **排版变了 ⇒⇒ 自己放回自己** ✓ ⇒⇒⇒④
   *
   * **看的是内容那一块** ⇒⇒ 容器的大小不动 ⇒⇒ 变的是内容的高度 ⇒⇒⇒④
   * ⇒⇒ 宽度变了 ⇒⇒ 重排 ⇒⇒ 内容变高 ⇒⇒ 这里放回 ⇒⇒⇒④
   *
   * **为什么自己放** ⇒⇒ 应用放在输入视图上 ⇒⇒ 输入视图被清掉 ⇒⇒ 读者的那一下就没了 ⇒⇒⇒④
   *
   * **回调拿最新的** ⇒⇒ 观察器不跟着换 ⇒⇒ 换一次就重新观察一次 ⇒⇒⇒④
   * ⇒⇒ 每次渲染都重连 ⇒⇒ 每重连一次就报一次 ⇒⇒⇒④
   */
  const restoration = useRef(createPreviewRestoration()).current;
  useLayoutEffect(() => {
    const article = content.current;
    if (!article) return;
    const observer = new ResizeObserver(() => {
      replaces.current = MAX_REPLACES;
      restoration.restore(
        mdHash ?? '',
        () => factRef.current?.(),
        (line) => placeAt(line),
      );
    });
    observer.observe(article);
    return () => observer.disconnect();
  }, [restoration, placeAt, mdHash, contentKey, content]);
  return {wake: () => armRef.current()};
}

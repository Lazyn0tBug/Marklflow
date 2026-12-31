import {useEffect, useSyncExternalStore} from 'react';
import type {RefObject} from 'react';
import {getFindQuery, subscribeFindQuery} from '../../application/find/findQueryStore';
import {matchAllIn} from '../../application/find/findMatches';

/**
 * **预览侧的查找高亮** ✓：在预览自己的可见文本上独立枚举命中 ✓
 * ⇒⇒ 高亮它**展示**出来的匹配 ✓（渲染文本与源码不是一一对应 ✓ 两侧计数不一致是语义 ✓ 不是缺陷 ✓）。
 *
 * **载体是 CSS Custom Highlight API** ✓：收集 `Range` 注册进 `CSS.highlights` ✓
 * ⇒⇒ **零 DOM 变更** ✓ 不碰 React 渲染的受控子树 ✓（塞 `<mark>` 会在下一次渲染被抹掉 ✓）。
 * API 不在（老浏览器/jsdom）⇓ 静默降级为无高亮 ✓ 功能不因它坏 ✓。
 *
 * **重扫时机** ✓：查询一变立刻扫 ✓ 内容一变（MutationObserver ✓）防抖重扫 ✓
 * ⇒⇒ 查询为空时彻底退场 ✓（观察器断开 ✓ 注册表清空 ✓）。
 */

/** **注册表的名字** ✓：配套的 CSS 规则写在 `workbench.css` 的 `::highlight(mf-find)` ✓。 */
const HIGHLIGHT_NAME = 'mf-find';

/** 范围上限 ✓：巨文档的千级命中只标前 2000 ✓（计数与跳转归编辑器管 ✓）。 */
const RANGE_CAP = 2000;

/** **收集一个文本节点里的命中** ✓：纯函数 ✓ 偏移在节点自身的 `data` 上 ✓。 */
function rangesInNode(node: Text, query: string, caseSensitive: boolean): Range[] {
  return matchAllIn(node.data, query, {caseSensitive}).map((hit) => {
    const range = document.createRange();
    range.setStart(node, hit.index);
    range.setEnd(node, hit.index + hit.length);
    return range;
  });
}

/** **遍历容器的文本节点收集全部命中** ✓（jsdom 也可测 ✓）。 */
export function collectFindRanges(root: Element, query: string, caseSensitive: boolean): Range[] {
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node !== null && ranges.length < RANGE_CAP) {
    const text = node as Text;
    if (text.data.length > 0) ranges.push(...rangesInNode(text, query, caseSensitive));
    node = walker.nextNode();
  }
  return ranges.slice(0, RANGE_CAP);
}

function applyHighlight(root: Element | null, query: string, caseSensitive: boolean): void {
  if (typeof CSS === 'undefined' || !('highlights' in CSS)) return;
  if (query === '' || root === null) {
    CSS.highlights.delete(HIGHLIGHT_NAME);
    return;
  }
  const ranges = collectFindRanges(root, query, caseSensitive);
  if (ranges.length === 0) {
    CSS.highlights.delete(HIGHLIGHT_NAME);
    return;
  }
  CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(...ranges));
}

/** **预览挂这个** ✓：给它渲染正文的那个元素引用 ✓。 */
export function usePreviewFindHighlight(articleRef: RefObject<HTMLElement | null>): void {
  const {query, caseSensitive} = useSyncExternalStore(subscribeFindQuery, getFindQuery);

  useEffect(() => {
    if (typeof CSS === 'undefined' || !('highlights' in CSS)) return;
    const root = articleRef.current;
    if (root === null || query === '') {
      CSS.highlights.delete(HIGHLIGHT_NAME);
      return;
    }
    /** **防抖一帧** ✓：内容连续变更时按最后一帧扫 ✓（流式渲染会连续打点 ✓）。 */
    let scheduled = 0;
    const rescan = () => {
      if (scheduled) cancelAnimationFrame(scheduled);
      scheduled = requestAnimationFrame(() => {
        scheduled = 0;
        applyHighlight(articleRef.current, query, caseSensitive);
      });
    };
    rescan();
    const observer = new MutationObserver(rescan);
    observer.observe(root, {childList: true, characterData: true, subtree: true});
    return () => {
      observer.disconnect();
      if (scheduled) cancelAnimationFrame(scheduled);
      CSS.highlights.delete(HIGHLIGHT_NAME);
    };
  }, [articleRef, query, caseSensitive]);
}

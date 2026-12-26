/**
 * **编辑器几何从 CodeMirror 6 视图直接读取**（测量层第 1 条 `editor-lines`）
 *
 * - 零替身 DOM、零 `getComputedStyle`、零 `parseFloat`；
 * - 行号为 1-based（`1..doc.lines`），行首与 `scrollTop` 对齐整像素网格（`snapToPixel`）；
 * - 首行留白（`1ch`）之上保留负像素偏移，行内偏移夹在当前行盒高以内；
 * - 编辑器不在场（`clientWidth <= 0` 或 `contentHeight <= 0`）时返回 `null` / `false`，
 *   遵守 `INV-SYNC-4` 与 `INV-SYNC-13`。
 *
 * **落位与量测一律以真实 DOM 坐标为准** ✓：高度图里远处行的行高是估算 ✓
 * ⇒⇒ `HeightOracle` 随测量重缩放估算行 ✓ ⇒⇒ 估算前缀和会漂（实测 5549px 由 201 读成 217）✓
 * ⇒⇒ 量得到真坐标的地方绝不拿估算值 ✓（探针迁移实测的四条缺陷都在这条根上 ✓）。
 */

import {EditorView} from '@codemirror/view';
import {snapToPixel} from '@marklflow/engine/model';
import type {EditorReading} from '../../application/layout/readings';

function isMeasurable(view: EditorView): boolean {
  return view.scrollDOM.clientWidth > 0 && view.contentHeight > 0;
}

/**
 * 读取编辑器视口顶的源行、行内像素偏移及视口中心行。
 */
export function measureEditorView(view: EditorView): EditorReading | null {
  if (!isMeasurable(view)) return null;

  const scroller = view.scrollDOM;
  const paddingTop = snapToPixel(view.documentPadding.top);
  const scrollTop = scroller.scrollTop;
  const docY = scrollTop - paddingTop;

  const topBlock = docY <= 0 ? view.lineBlockAt(0) : view.lineBlockAtHeight(docY);
  const line = view.state.doc.lineAt(topBlock.from).number;
  const lastPixel = Math.max(0, snapToPixel(topBlock.height) - 1);
  /*
   * **pixel 用真坐标量** ✓：视口顶行已渲染 ⇒⇒ `coordsAtPos` 给真值 ✓
   * ⇒⇒ pixel = 视口口切进行内多深（切入为正 ✓，与落位的 `scrollTop = lineTop + pixel` 同一约定 ✓）
   * ⇒⇒ 行顶的前缀口径混着估算误差 ⇒⇒ 回放时（高度图已变）会差出几十像素（实测 70px）⇒⇒⇒④
   * ⇒⇒ 量不到（替身/无头）才退回前缀口径 ✓。
   */
  const coords = typeof view.coordsAtPos === 'function' ? view.coordsAtPos(topBlock.from) : null;
  const pixel =
    coords === null
      ? Math.min(scrollTop - snapToPixel(paddingTop + topBlock.top), lastPixel)
      : Math.min(
          snapToPixel(scroller.getBoundingClientRect().top + scroller.clientTop - coords.top),
          lastPixel,
        );

  const centerDocY = scrollTop + scroller.clientHeight / 2 - paddingTop;
  const centerBlock = centerDocY <= 0 ? view.lineBlockAt(0) : view.lineBlockAtHeight(centerDocY);
  const center = view.state.doc.lineAt(centerBlock.from).number;

  return {line, pixel, center};
}

/**
 * **落位收敛** ✓：首拍按当时的高度图放 ✓，之后按**真实 DOM 坐标**做相对校准
 * ⇒⇒ 估算误差逐拍消掉 ✓（`HeightOracle` 重缩放会让估算前缀和漂移 ✓）。
 *
 * **三道护栏** ✓：
 * 1. **目标行不在视口就不量** ✓（`visibleRanges` 判）⇒⇒ 视口外的坐标是高度图估算值 ✓
 *    ⇒⇒ 拿它校准是越追越偏（实测 16 行）⇒⇒ 先请 CM6 `scrollIntoView` 把它弄进来 ✓；
 * 2. **落位要越过分界线之上 0.5px** ✓：`lineBlockAtHeight` 的边界归属对亚像素残差敏感
 *    （残差在分界线之下时整行被判给上一行，实测 201 量成 200）⇒⇒⇒④
 * 3. **校准间隙别人动过滚动就收手** ✓（`scrollTop` 偏离我们写进的值）⇒⇒ 不回拽用户的滚动 ✓。
 *
 * **无头/替身环境**（`coordsAtPos`/`dispatch` 不在）没有真几何可收敛 ✓ ⇒⇒ 直接收手 ✓。
 */
function convergePlacement(view: EditorView, pos: number, offset: () => number): void {
  if (typeof view.coordsAtPos !== 'function' || typeof view.dispatch !== 'function') return;
  let rounds = 0;
  let lastSet: number | null = null;
  const step = () => {
    rounds += 1;
    const scroller = view.scrollDOM;
    const rendered = (view.visibleRanges ?? []).some(
      (range) => pos >= range.from && pos <= range.to,
    );
    if (!rendered) {
      view.dispatch({effects: EditorView.scrollIntoView(pos, {y: 'start'})});
      // CM6 自己会滚这一拍 ⇒⇒ 下拍不把它的滚动当"别人动了" ✓
      lastSet = null;
      if (rounds < 4) requestAnimationFrame(step);
      return;
    }
    if (lastSet !== null && Math.abs(scroller.scrollTop - lastSet) > 1) return;
    const coords = view.coordsAtPos(pos);
    if (!coords) {
      if (rounds < 4) requestAnimationFrame(step);
      return;
    }
    const scrollerTop = scroller.getBoundingClientRect().top + scroller.clientTop;
    const delta = coords.top - scrollerTop + offset();
    const drift = delta > 0 || delta < -0.5;
    if (drift) {
      scroller.scrollTop += delta + 0.5;
      lastSet = scroller.scrollTop;
    }
    if (drift && rounds < 4) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * 将编辑器滚动位置放置到第 `line` 行行首加上 `pixel`（夹在当前行盒高以内）。
 * 首拍按当时的高度图放（同步落位 ✓），随后经 `convergePlacement` 校准到真实几何。
 */
export function placeEditorView(view: EditorView, line: number, pixel: number): boolean {
  if (!isMeasurable(view)) return false;

  const totalLines = view.state.doc.lines;
  const target = Math.max(1, Math.min(Math.floor(line), totalLines));
  const lineInfo = view.state.doc.line(target);
  const block = view.lineBlockAt(lineInfo.from);
  const paddingTop = snapToPixel(view.documentPadding.top);
  const start = snapToPixel(paddingTop + block.top);
  const lastPixel = Math.max(0, snapToPixel(block.height) - 1);

  view.scrollDOM.scrollTop = Math.max(0, start + Math.min(pixel, lastPixel));
  convergePlacement(view, lineInfo.from, () => Math.min(pixel, lastPixel));
  return true;
}

export type EditorLineAlign = 'top' | 'center';

/**
 * **把第 `line` 行落到视口 `align` 处** ✓（`top` 行首在视口顶；`center` 行盒中心在视口中心 ✓）。
 * 首拍按当时的高度图放（同步落位 ✓），随后经 `convergePlacement` 校准到真实几何
 * ⇒⇒ 远处行首拍会漂（估算高度图）⇒⇒ 校准按真坐标把它拉回来 ✓。
 */
export function placeEditorLine(
  view: EditorView,
  line: number,
  align: EditorLineAlign = 'top',
): boolean {
  if (!isMeasurable(view)) return false;
  const totalLines = view.state.doc.lines;
  const target = Math.max(1, Math.min(Math.floor(line), totalLines));
  const lineInfo = view.state.doc.line(target);
  const block = view.lineBlockAt(lineInfo.from);
  const paddingTop = snapToPixel(view.documentPadding.top);
  const scroller = view.scrollDOM;
  scroller.scrollTop =
    align === 'center'
      ? Math.max(0, paddingTop + block.top + block.height / 2 - scroller.clientHeight / 2)
      : Math.max(0, paddingTop + block.top);
  convergePlacement(view, lineInfo.from, () =>
    align === 'center' ? view.lineBlockAt(lineInfo.from).height / 2 - scroller.clientHeight / 2 : 0,
  );
  return true;
}

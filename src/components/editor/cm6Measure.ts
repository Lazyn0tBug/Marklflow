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
 * **进行中的落位意图** ✓（每视图一份）⇒⇒ CM6 的落位要收敛好几个动画帧 ✓
 * ⇒⇒ 期间滚动事件会不断来问"视口顶是第几行" ✓
 * ⇒⇒ 设计的口径是"导航不记目标、编辑器**已经放好**，量它就是那份记录"（`INV-SYNC-10` ✓）
 * ⇒⇒ textarea 时代落位是原子的 ✓ ⇒⇒ CM6 下"放好"就是**朝目标收敛** ✓
 * ⇒⇒ 量测在落位进行中答**目标**而不是中间态 ✓（实测：目标 199 被中间态 172 覆盖 ⇒⇒ 预览对齐到 172，差 1623px）⇒⇒⇒④
 */
const placementIntents = new WeakMap<EditorView, {line: number; pixel: number}>();

/**
 * **落位的代次** ✓（每视图一计数）⇒⇒ 新落位使进行中的旧收敛回路作废 ✓
 * ⇒⇒ 并发的两条回路只剩**最新一条**在收敛 ✓（CI-29 的双落位竞态从机制上消除 ✓）。
 */
const placementGenerations = new WeakMap<EditorView, number>();
function nextPlacementGeneration(view: EditorView): number {
  const generation = (placementGenerations.get(view) ?? 0) + 1;
  placementGenerations.set(view, generation);
  return generation;
}

/**
 * **落位轨迹（临时取证，CI-29）**：环形缓冲记录每次落位的估算写入与收敛步
 * ⇒⇒ CI 上红了才有现场可读（本机恒绿，窗口在 runner 上）。**取证结束整段删除。**
 */
export interface PlacementTraceEntry {
  seq: number;
  op: string;
  round?: number;
  line?: number;
  pixel?: number;
  scrollTop?: number;
  lastSet?: number | null;
  delta?: number;
  rendered?: boolean;
  path?: string;
}
const placementTrace: PlacementTraceEntry[] = [];
let placementTraceSeq = 0;
export function tracePlacement(entry: Omit<PlacementTraceEntry, 'seq'>): void {
  placementTraceSeq += 1;
  placementTrace.push({seq: placementTraceSeq, ...entry});
  if (placementTrace.length > 300) placementTrace.splice(0, placementTrace.length - 300);
}
/** **给测试读现场** ✓：挂在 window 上（`Editor.tsx` 挂载时接 ✓）。 */
export function readPlacementTrace(): readonly PlacementTraceEntry[] {
  return placementTrace;
}

/**
 * **吸附反验** ✓：`posAtCoords` 在行底附近会把探测点的 caret 判给**下一行行首**
 * （实测：视口顶在 17 行内 0.83 处，探测点 +1px 量成 18 ⇒⇒ 事实记 (18, 17 行的 pixel)
 * ⇒⇒ 线号与像素配错行 ⇒⇒ 恢复忠实执行就低一行，判据读数也被同款吸附抬一行 ✓）
 * ⇒⇒ 拿 `coordsAtPos` 的精确矩形反验 ✓：cut < 0 说明探测点在该行顶之上 ⇒⇒ 实际在上一行 ✓
 * cut ≥ 行高 ⇒⇒ 实际在下一行 ✓ ⇒⇒ 一步修正 ✓。
 */
export function correctSnappedLine(
  view: EditorView,
  lineInfo: {number: number; from: number},
  probeY: number,
): {number: number; from: number} {
  if (typeof view.coordsAtPos !== 'function') return lineInfo;
  const coords = view.coordsAtPos(lineInfo.from);
  if (!coords) return lineInfo;
  const cut = probeY - coords.top;
  const height = view.lineBlockAt(lineInfo.from).height;
  if (cut < 0 && lineInfo.number > 1) return view.state.doc.line(lineInfo.number - 1);
  if (cut >= height && lineInfo.number < view.state.doc.lines) {
    return view.state.doc.line(lineInfo.number + 1);
  }
  return lineInfo;
}

/** **视口中心行** ✓：独立量（落位意图只盖行与像素，中心照实答 ✓）。 */
function measureCenterLine(view: EditorView): number {
  const scroller = view.scrollDOM;
  const scrollTop = scroller.scrollTop;
  const centerDocY = scrollTop - snapToPixel(view.documentPadding.top) + scroller.clientHeight / 2;
  const centerBlock = centerDocY <= 0 ? view.lineBlockAt(0) : view.lineBlockAtHeight(centerDocY);
  return view.state.doc.lineAt(centerBlock.from).number;
}

/**
 * 读取编辑器视口顶的源行、行内像素偏移及视口中心行。
 */
export function measureEditorView(view: EditorView): EditorReading | null {
  if (!isMeasurable(view)) return null;

  const intent = placementIntents.get(view);
  if (intent) return {...intent, center: measureCenterLine(view)};

  const scroller = view.scrollDOM;
  const paddingTop = snapToPixel(view.documentPadding.top);
  const scrollTop = scroller.scrollTop;
  const docY = scrollTop - paddingTop;

  const topBlock = docY <= 0 ? view.lineBlockAt(0) : view.lineBlockAtHeight(docY);
  const lastPixel = Math.max(0, snapToPixel(topBlock.height) - 1);
  /*
   * **行号与 pixel 都用真坐标量** ✓：落位收敛要滚好几天帧 ✓
   * ⇒⇒ 收敛那几帧里估算高度图与真实 DOM 互相不一致 ✓
   * ⇒⇒ 按高度图问"视口顶是第几行"量到的是中间态（实测：落位行 199 记成 188 ⇒⇒ 预览对齐到 188，差 1623px）⇒⇒⇒④
   * ⇒⇒ `posAtCoords` 读的是已渲染的 DOM ✓ ⇒⇒ 量不到（替身/无头）才退回高度图口径 ✓。
   */
  const live =
    typeof view.coordsAtPos === 'function' && typeof view.posAtCoords === 'function'
      ? (() => {
          // **量测永不打断同步链** ✓：真坐标读不出来（几何中间态/越界）就退回高度图口径 ✓
          try {
            const scrollerTop = scroller.getBoundingClientRect().top + scroller.clientTop;
            const content = view.contentDOM.getBoundingClientRect();
            const probe = (y: number): number | null => {
              // **这个版本直接答数字** ✓（不是 `{pos, inside}` ✓）⇒⇒ 视口外/量不到答 null ✓
              const clampedY = Math.max(0, y);
              const pos = view.posAtCoords({
                x: content.left + content.width / 2,
                y: clampedY,
              });
              if (pos === null || pos < 0) return null;
              const clamped = Math.max(0, Math.min(pos, view.state.doc.length));
              const lineInfo = correctSnappedLine(view, view.state.doc.lineAt(clamped), clampedY);
              return lineInfo.number;
            };
            return {
              line: probe(scrollerTop + 1),
              center: probe(scrollerTop + scroller.clientHeight / 2),
            };
          } catch {
            return null;
          }
        })()
      : null;
  const line = live
    ? (live.line ?? view.state.doc.lineAt(topBlock.from).number)
    : view.state.doc.lineAt(topBlock.from).number;
  // **临时取证（CI-29）**：量测退回高度图口径的那一刻要留痕 ✓
  // ⇒⇒ CI 上若 posAtCoords 一直失败，事实与判据全走估算 ⇒⇒ 与收敛端的分歧就在这里 ✓。
  if (!live || live.line === null) tracePlacement({op: 'measure-fallback', line});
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
  const center = live
    ? (live.center ?? view.state.doc.lineAt(centerBlock.from).number)
    : view.state.doc.lineAt(centerBlock.from).number;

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
function convergePlacement(
  view: EditorView,
  pos: number,
  offset: () => number,
  onDone: (externalMove: boolean) => void,
  generation: number,
): void {
  if (typeof view.coordsAtPos !== 'function' || typeof view.dispatch !== 'function') {
    onDone(false);
    return;
  }
  let rounds = 0;
  let lastSet: number | null = null;
  const step = () => {
    // **代次接管** ✓：新落位把旧回路作废 ✓ ⇒⇒ 旧回路静默退出 ✓
    // ⇒⇒ 它的估算写入不会再被当成"别人动了滚动"（CI-26/CI-29 ✓：实测两条并发回路
    // 的估算拍互相覆盖 ⇒⇒ 校正方按收手护栏中止 ⇒⇒ 位置停在错的收敛点上 ✓）。
    if (placementGenerations.get(view) !== generation) {
      tracePlacement({op: 'superseded', round: rounds});
      return;
    }
    rounds += 1;
    const scroller = view.scrollDOM;
    const rendered = (view.visibleRanges ?? []).some(
      (range) => pos >= range.from && pos <= range.to,
    );
    if (!rendered) {
      tracePlacement({op: 'prime', round: rounds, scrollTop: scroller.scrollTop});
      view.dispatch({effects: EditorView.scrollIntoView(pos, {y: 'start'})});
      // CM6 自己会滚这一拍 ⇒⇒ 下拍不把它的滚动当"别人动了" ✓
      lastSet = null;
      if (rounds < 4) requestAnimationFrame(step);
      else {
        tracePlacement({op: 'rounds-out', round: rounds});
        onDone(false);
      }
      return;
    }
    if (lastSet !== null && Math.abs(scroller.scrollTop - lastSet) > 1) {
      tracePlacement({
        op: 'abort',
        round: rounds,
        scrollTop: scroller.scrollTop,
        lastSet,
      });
      // **外部滚动的中止必须重新上报** ✓（CI-31 ✓）：收敛窗口里读者的 Ctrl+Home
      // 先滚走 ⇒⇒ 那一发滚动事件被意图答成目标 ⇒⇒ 回路中止后编辑器停在顶上
      // **再无新滚动事件** ⇒⇒ 没人把真实位置补记进事实 ⇒⇒ 预览永久停在目标 ✓
      // ⇒⇒ onDone(true) 让上层重发一次"视口动了" ✓（意图此时已清 ⇒⇒ 补记的是真位置 ✓）。
      onDone(true);
      return;
    }
    const coords = view.coordsAtPos(pos);
    if (!coords) {
      tracePlacement({op: 'no-coords', round: rounds});
      if (rounds < 4) requestAnimationFrame(step);
      else {
        tracePlacement({op: 'rounds-out', round: rounds});
        onDone(false);
      }
      return;
    }
    const scrollerTop = scroller.getBoundingClientRect().top + scroller.clientTop;
    const delta = coords.top - scrollerTop + offset();
    const drift = delta > 0 || delta < -0.5;
    if (drift) {
      scroller.scrollTop += delta + 0.5;
      lastSet = scroller.scrollTop;
    }
    tracePlacement({
      op: drift ? 'correct' : 'settled',
      round: rounds,
      delta,
      scrollTop: scroller.scrollTop,
      lastSet,
    });
    if (drift && rounds < 4) requestAnimationFrame(step);
    else onDone(false);
  };
  requestAnimationFrame(step);
}

/**
 * 将编辑器滚动位置放置到第 `line` 行行首加上 `pixel`（夹在当前行盒高以内）。
 * 首拍按当时的高度图放（同步落位 ✓），随后经 `convergePlacement` 校准到真实几何。
 */
export function placeEditorView(
  view: EditorView,
  line: number,
  pixel: number,
  onExternalMove?: () => void,
): boolean {
  if (!isMeasurable(view)) return false;

  const totalLines = view.state.doc.lines;
  const target = Math.max(1, Math.min(Math.floor(line), totalLines));
  const lineInfo = view.state.doc.line(target);
  const block = view.lineBlockAt(lineInfo.from);
  const paddingTop = snapToPixel(view.documentPadding.top);
  const start = snapToPixel(paddingTop + block.top);
  const lastPixel = Math.max(0, snapToPixel(block.height) - 1);

  view.scrollDOM.scrollTop = Math.max(0, start + Math.min(pixel, lastPixel));
  const clamped = Math.min(pixel, lastPixel);
  tracePlacement({op: 'place', line: target, pixel: clamped, scrollTop: view.scrollDOM.scrollTop});
  placementIntents.set(view, {line: target, pixel: clamped});
  const generation = nextPlacementGeneration(view);
  convergePlacement(
    view,
    lineInfo.from,
    () => Math.min(pixel, lastPixel),
    (externalMove) => {
      // **只有当前代次才清意图** ✓：被接管的旧回路不擦新回路的意图 ✓。
      if (placementGenerations.get(view) === generation) placementIntents.delete(view);
      // **外部滚动的中止要重新上报** ✓（CI-31 ✓）：上层重发"视口动了" ⇒⇒ 事实补记真位置 ✓。
      if (externalMove) onExternalMove?.();
    },
    generation,
  );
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
  onExternalMove?: () => void,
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
  // **意图的 pixel 记真实偏移** ✓：center 落位等价于 `scrollTop = lineTop + pixel` 的
  // `pixel = blockHeight/2 - clientHeight/2` ✓ ⇒⇒ 回放按它还原的是**中心**不是行首 ✓
  // （实测：记 0 会让 resize 后的回放把行提到顶，中心行整体下移，U4(e) delta 反号 ✓）
  tracePlacement({
    op: 'place-line',
    line: target,
    pixel: align === 'center' ? block.height / 2 - scroller.clientHeight / 2 : 0,
    scrollTop: scroller.scrollTop,
  });
  placementIntents.set(view, {
    line: target,
    pixel: align === 'center' ? block.height / 2 - scroller.clientHeight / 2 : 0,
  });
  const generation = nextPlacementGeneration(view);
  convergePlacement(
    view,
    lineInfo.from,
    () =>
      align === 'center'
        ? view.lineBlockAt(lineInfo.from).height / 2 - scroller.clientHeight / 2
        : 0,
    (externalMove) => {
      // **只有当前代次才清意图** ✓：被接管的旧回路不擦新回路的意图 ✓。
      if (placementGenerations.get(view) === generation) placementIntents.delete(view);
      // **外部滚动的中止要重新上报** ✓（CI-31 ✓）。
      if (externalMove) onExternalMove?.();
    },
    generation,
  );
  return true;
}

import {sourceLayout, sourceLineAt, sourceTopAt} from '../../core/model/sourceLayout';
import type {SourceAnchor, SourceGeometry} from '../../core/model/sourceLayout';
import type {ScrollOrigin} from '../../application/sync/scrollCoordinator';
export {sourceAnchorAt, sourceAnchorTop} from '../../core/model/sourceLayout';
/** Source-line coordinates shared by editor, flow and paginated presentation. */
export interface SourcePoint {
  line: number;
  top: number;
}
export type EditorGeometry = SourceGeometry;
const layouts = new WeakMap<
  HTMLTextAreaElement,
  {value: string; key: string; geometry: EditorGeometry}
>();
export function invalidateEditorGeometry(editor: HTMLTextAreaElement): void {
  const cached = layouts.get(editor);
  if (cached) cached.key = '';
}

/**
 * **编辑器位置的锚点** ✓ ⇒⇒ 一个事实一处存放 ✓ ⇒⇒ 组件与应用共用这一份 ✓ ⇒⇒ ⇒④
 *
 * **谁挪了滚动谁改它** ✓ ⇒⇒ 用户滚动 ⇒⇒ 滚动事件改 ✓ ⇒⇒ 应用放下位置 ⇒⇒ 应用改 ✓ ⇒⇒ ⇒④
 * **一处都不改时布局变了** ⇒⇒ 按它还原 ✓ ⇒⇒ 还原的是逻辑位置 ✓ ⇒⇒ 换算成新几何下的像素 ✓ ⇒⇒ ⇒④
 *
 * **它为什么不能只活在组件里** ✓ ⇒⇒ 组件只听得见滚动事件 ✓ ⇒⇒ 事件晚到一帧 ✓ ⇒⇒
 * ⇒⇒ 而应用放下位置时不等那一帧 ✓ ⇒⇒ ⇒⇒ 那一帧里布局变了 ⇒⇒ 组件按**旧锚点**贴回去 ✓ ⇒⇒
 * ⇒⇒ **把应用刚放下的位置撤掉** ✓ ⇒⇒ ⇒④
 */
const anchors = new WeakMap<HTMLTextAreaElement, SourceAnchor>();

/**
 * **滚动位置的主人** ✓ ⇒⇒ 自己写的位置自己知道 ✓ ⇒⇒ ⇒④
 *
 * **它回答两件事** ✓ ⇒⇒ 这次滚动**是谁的** ✓ ⇒⇒ 用户**挪过我吗** ✓ ⇒⇒ ⇒④
 * **为什么要有它** ✓ ⇒⇒ 应用在别处比对位置 ⇒⇒ 那是猜 ✓ ⇒⇒ 猜错就是吞掉用户的滚动 ✓ ⇒⇒ ⇒④
 */
/** **挪动一个面板的把手** ✓ ⇒⇒ 自己写、自己记账 ✓ ⇒⇒ ⇒④ */
export interface ScrollHandle {
  /** **显示第几行** ✓ ⇒⇒ 像素自己算 ✓ ⇒⇒ ⇒④ */
  place(line: number): void;
  /**
   * **放到哪个像素** ✓ ⇒⇒ 原样放回 ✓ ⇒⇒ 布局没变时最准 ✓ ⇒⇒ ⇒④
   *
   * **为什么要有这一支** ✓ ⇒⇒ 会话里存的就是像素 ✓ ⇒⇒ 切回页签时布局没变 ✓ ⇒⇒ ⇒④
   */
  placePixel(top: number): void;
  /** **我现在视口顶部对着第几行** ✓ ⇒⇒ 面板自己答 ✓ ⇒⇒ ⇒④ */
  lineAt(): number;
  /** **用户挪过我吗，而且我还没上报** ✓ ⇒⇒ ⇒④ */
  movedByUser(): boolean;
}

export interface ScrollOwner {
  /** **这次滚动是谁的** ✓ ⇒⇒ 自己刚写的那一下是**应用自己的** ✓ ⇒⇒ 别的是用户的 ✓ ⇒⇒ ⇒④ */
  originOf(top: number): ScrollOrigin;
  /** **记下这次放置** ✓ ⇒⇒ ⇒④ */
  notePlacement(top: number): void;
  /**
   * **用户挪过我吗，而且我还没上报** ✓ ⇒⇒ ⇒④
   *
   * **已上报的那一下不算** ✓ ⇒⇒ 那是旧消息 ✓ ⇒⇒ 应用的新放置不必为它让路 ✓ ⇒⇒ ⇒④
   * **没上报的那一下算** ✓ ⇒⇒ 应用这次放置会把它抹掉 ⇒⇒ ⇒④
   */
  movedByUser(top: number): boolean;
}

/** 造一个滚动位置的主人 ✓ ⇒⇒ ⇒④ */
export function createScrollOwner(): ScrollOwner {
  let placement: number | null = null,
    reported: number | null = null;
  return {
    originOf(top: number): ScrollOrigin {
      const mine = placement !== null && Math.abs(placement - top) < 1;
      placement = null;
      reported = top;
      return mine ? 'app' : 'user';
    },
    notePlacement(top: number): void {
      placement = top;
      reported = top;
    },
    movedByUser(top: number): boolean {
      if (placement === null) return false;
      if (Math.abs(placement - top) < 1) return false;
      return reported === null || Math.abs(reported - top) >= 1;
    },
  };
}

/** **读锚点** ✓ ⇒⇒ 没有就是没有 ✓ ⇒⇒ ⇒④ */
export function editorAnchor(editor: HTMLTextAreaElement): SourceAnchor | undefined {
  return anchors.get(editor);
}

/** **写锚点** ✓ ⇒⇒ 谁挪了滚动谁写 ✓ ⇒⇒ ⇒④ */
export function setEditorAnchor(editor: HTMLTextAreaElement, anchor: SourceAnchor): void {
  anchors.set(editor, anchor);
}

/** **换文档时锚点作废** ✓ ⇒⇒ 新文档的位置由应用给 ✓ ⇒⇒ ⇒④ */
export function clearEditorAnchor(editor: HTMLTextAreaElement): void {
  anchors.delete(editor);
}
let layoutVersion = 0;
const composingEditors = new WeakSet<HTMLTextAreaElement>();
export function setEditorComposing(editor: HTMLTextAreaElement, active: boolean): void {
  if (active) composingEditors.add(editor);
  else composingEditors.delete(editor);
}
const mirroredProperties = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-stretch',
  'font-variant',
  'font-feature-settings',
  'font-variation-settings',
  'letter-spacing',
  'word-spacing',
  'tab-size',
  'text-indent',
  'text-transform',
  'direction',
  'text-rendering',
] as const;
/** Read all row rectangles after constructing the mirror; never put document text into HTML. */
function wrappedHeights(
  editor: HTMLTextAreaElement,
  style: CSSStyleDeclaration,
  lines: readonly string[],
  lineHeight: number,
): number[] {
  const width =
    editor.clientWidth -
    (parseFloat(style.paddingLeft) || 0) -
    (parseFloat(style.paddingRight) || 0);
  if (width <= 0) return lines.map(() => lineHeight);
  const mirror = document.createElement('div');
  mirror.setAttribute('aria-hidden', 'true');
  mirror.style.cssText =
    'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;box-sizing:content-box;padding:0;border:0;white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;';
  mirror.style.width = width + 'px';
  mirror.style.font = style.font;
  mirror.style.lineHeight = lineHeight + 'px';
  for (const property of mirroredProperties)
    if (typeof style.getPropertyValue === 'function')
      mirror.style.setProperty(property, style.getPropertyValue(property));
  const rows = lines.map((line) => {
    const row = document.createElement('div');
    row.textContent = line || '\u200b';
    mirror.append(row);
    return row;
  });
  try {
    document.body.append(mirror);
    return rows.map((row) => row.getBoundingClientRect().height || lineHeight);
  } finally {
    mirror.remove();
  }
}
/** Shared editor-owned layout: cache hits never rebuild or reread mirror rows. */
export function editorGeometry(editor: HTMLTextAreaElement): EditorGeometry {
  const prior = layouts.get(editor);
  if (composingEditors.has(editor) && prior) return prior.geometry;
  const style = getComputedStyle(editor),
    lineHeight = parseFloat(style.lineHeight) || 24,
    paddingTop = parseFloat(style.paddingTop) || 0;
  const cached = layouts.get(editor),
    count =
      cached?.value === editor.value
        ? cached.geometry.lineTops!.length - 1
        : editor.value.split('\n').length;
  const key = JSON.stringify([
    editor.clientWidth,
    style.font,
    ...mirroredProperties.map((property) =>
      typeof style.getPropertyValue === 'function' ? style.getPropertyValue(property) : '',
    ),
    style.letterSpacing,
    style.tabSize,
    lineHeight,
    paddingTop,
    style.paddingLeft,
    style.paddingRight,
    editor.wrap,
    count,
  ]);
  if (cached?.value === editor.value && cached.key === key) return cached.geometry;
  const heights =
    editor.wrap === 'off'
      ? Array.from({length: count}, () => lineHeight)
      : wrappedHeights(editor, style, editor.value.split('\n'), lineHeight);
  // A new generation may restore an equivalent layout by its lossless logical anchor.
  const geometry = {...sourceLayout(heights, paddingTop, key + '#' + ++layoutVersion), lineHeight};
  layouts.set(editor, {value: editor.value, key, geometry});
  return geometry;
}
export function editorLineAt(top: number, geometry: EditorGeometry): number {
  return sourceLineAt(top, geometry);
}
export function editorTopAt(line: number, geometry: EditorGeometry): number {
  return sourceTopAt(line, geometry);
}
/** Coordinates must be ordered on both axes; flat sections resolve to their first edge. */
export function interpolate(
  points: readonly SourcePoint[],
  value: number,
  from: 'line' | 'top',
): number {
  const to = from === 'line' ? 'top' : 'line',
    first = points[0],
    last = points.at(-1);
  if (!first || !last) return from === 'line' ? 0 : 1;
  if (value <= first[from]) return first[to];
  for (let i = 1; i < points.length; i++) {
    const next = points[i],
      previous = points[i - 1];
    if (next && previous && value <= next[from]) {
      const span = next[from] - previous[from];
      return span > 0
        ? previous[to] + ((value - previous[from]) / span) * (next[to] - previous[to])
        : previous[to];
    }
  }
  return last[to];
}
/**
 * 应用自己造成的一次放置。
 *
 * `top` 是应用设的位置，浏览器会原样报回来 ⇒ 判身份是等值比较，不是猜测。
 * `line` 是这次放置对应哪一行（内容坐标），是同步的落点。
 */
export interface ScrollPlacement {
  top: number;
  line: number | null;
  /** **放下它时，这个面板的用户动作序号** ✓ ⇒ ⇒ ⇒④ */
  userAction?: number;
}

/** Read current geometry instead of caching stale positions across widths, fonts or pagination mounts. */
export function previewSourcePoints(preview: HTMLElement, totalLines: number): SourcePoint[] {
  const selector =
    'h1[data-line],h2[data-line],h3[data-line],h4[data-line],h5[data-line],h6[data-line],p[data-line],pre[data-line],figure[data-line],.mf-math[data-line],tr[data-line],li[data-line],hr[data-line]';
  const groups = new Map<string, {line: number; end: number; top: number; bottom: number}>();
  const origin = preview.getBoundingClientRect().top - preview.scrollTop;
  for (const element of preview.querySelectorAll<HTMLElement>(selector)) {
    // Prefer inner semantic blocks over list/table containers carrying the same source range.
    if (element.querySelector(selector)) continue;
    const rect = element.getBoundingClientRect();
    if (!rect.height) continue;
    const line = Number(element.dataset.line),
      end = Number(element.dataset.sourceEnd ?? line);
    if (
      !Number.isInteger(line) ||
      !Number.isInteger(end) ||
      line < 1 ||
      end < line ||
      line > totalLines
    )
      continue;
    const key = element.tagName + ':' + line + ':' + end,
      old = groups.get(key);
    // Paged.js repeats table headers; repeated headers do not advance the source document.
    if (old && element.closest('thead')) continue;
    const top = rect.top - origin,
      bottom = rect.bottom - origin;
    if (old) {
      old.top = Math.min(old.top, top);
      old.bottom = Math.max(old.bottom, bottom);
    } else groups.set(key, {line, end: Math.min(end, totalLines), top, bottom});
  }
  const starts = new Map<number, number>([[1, 0]]),
    ends = new Map<number, number>();
  for (const group of groups.values()) {
    starts.set(group.line, Math.min(starts.get(group.line) ?? Infinity, group.top));
    ends.set(group.end + 1, Math.max(ends.get(group.end + 1) ?? 0, group.bottom));
  }
  const combined = new Map(ends);
  for (const [line, top] of starts) combined.set(line, top);
  combined.set(totalLines + 1, preview.scrollHeight);
  let previousTop = 0;
  return [...combined]
    .sort(([a], [b]) => a - b)
    .map(([line, top]) => ({line, top: (previousTop = Math.max(previousTop, top))}));
}

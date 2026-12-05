import {
  sourceLayout,
  sourceLineAt,
  sourceLineIndexAt,
  sourceTopAt,
  snapToPixel,
} from '../../core/model/sourceLayout';
import type {SourceAnchor, SourceGeometry} from '../../core/model/sourceLayout';
import type {ScrollOrigin} from '../../application/sync/positionTruth';
export {sourceAnchorAt, sourceAnchorTop} from '../../core/model/sourceLayout';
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
  /**
   * **按源行放** ✓ ⇒⇒ 像素由事实给 ⇒⇒ ⇒④
   *
   * **预览忽略 pixel** ⇒⇒ 预览对齐到块边界 ⇒⇒ ⇒④
   * ⇒⇒ 编辑器用 line + pixel ⇒⇒ 落点落在行内的哪一处 ⇒⇒ ⇒④（`INV-SYNC-13` ✓）
   */
  place(line: number, pixel: number): void;
  /**
   * **放到哪个像素** ✓ ⇒⇒ 原样放回 ✓ ⇒⇒ 布局没变时最准 ✓ ⇒⇒ ⇒④
   *
   * **为什么要有这一支** ✓ ⇒⇒ 会话里存的就是像素 ✓ ⇒⇒ 切回页签时布局没变 ✓ ⇒⇒ ⇒④
   */
  placePixel(top: number): void;
  /** **我现在视口顶部对着第几行** ✓ ⇒⇒ 面板自己答 ✓ ⇒⇒ ⇒④ */
  lineAt(): number;
}

export interface ScrollOwner {
  /** **这次滚动是谁的** ✓ ⇒⇒ 自己刚写的那一下是**应用自己的** ✓ ⇒⇒ 别的是用户的 ✓ ⇒⇒ ⇒④ */
  originOf(top: number): ScrollOrigin;
  /** **记下这次放置** ✓ ⇒⇒ ⇒④ */
  notePlacement(top: number): void;
}

/**
 * **造一个滚动位置的主人** ✓ ⇒⇒ ⇒④
 *
 * **它只记一件事** ✓ ⇒⇒ 自己刚写下、还没被浏览器回报的那一次位置 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 别的位置一概不留 ⇒⇒ ⇒④（总体设计 §4.3.4「面板不保留更早的位置」✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 比位置来猜"用户动过没有"就是拿旧位置当新位置 ⇒⇒ ⇒④
 */
export function createScrollOwner(): ScrollOwner {
  let placement: number | null = null;
  return {
    originOf(top: number): ScrollOrigin {
      const mine = placement !== null && Math.abs(placement - top) < 1;
      placement = null;
      return mine ? 'app' : 'user';
    },
    notePlacement(top: number): void {
      placement = top;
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
/**
 * **跨栏共享的行** ⇒ ⇒ 先算像素，后算行 ⇒ ⇒ ⇒④
 *
 * **像素只用来缩小匹配空间** ⇒ ⇒ 视口顶落在哪一行的行盒里 ⇒ ⇒ 就是哪一行 ⇒ ⇒ ⇒④
 * ⇒⇒ 行首与滚动偏移同网格 ⇒⇒ 一个像素只属于一行 ⇒⇒ 不用容差去猜 ⇒⇒ ⇒④
 */
export function editorAlignedLineAt(top: number, geometry: EditorGeometry): number {
  return sourceLineIndexAt(top, geometry);
}
export function editorTopAt(line: number, geometry: EditorGeometry): number {
  return sourceTopAt(line, geometry);
}

/**
 * **预览侧的一块** ⇒ ⇒ 段落、标题、代码块这些 ⇒ ⇒ 每一块有起始行、结束行与顶底像素 ⇒ ⇒
 */
export interface SourceBlock {
  /** 块的起始源行 ⇒ ⇒ */
  readonly line: number;
  /** 块的结束源行（含）⇒ ⇒ */
  readonly end: number;
  /** 块顶像素（该栏内容坐标）⇒ ⇒ */
  readonly top: number;
  /** 块底像素 ⇒ ⇒ */
  readonly bottom: number;
}

/**
 * **含这一行的块** ⇒ ⇒ 找不到就取最近的一块 ⇒ ⇒
 *
 * 跨栏对齐要落在**块边界**上 ⇒ ⇒ 块内没有边界可落 ⇒ ⇒ 落在含它的那一块 ⇒ ⇒
 */
export function previewBlockAtLine(
  blocks: readonly SourceBlock[],
  line: number,
): SourceBlock | undefined {
  let containing: SourceBlock | undefined, before: SourceBlock | undefined;
  for (const block of blocks) {
    if (block.line > line) break;
    before = block;
    if (line <= block.end) {
      containing = block;
      break;
    }
  }
  return containing ?? before ?? blocks[0];
}

/**
 * **预览的落位像素** ⇒ ⇒ 落在块边界上 ⇒ ⇒ ⇒④
 *
 * **第一块落在文档开头** ⇒ ⇒ 它上方的留白是文档的一部分 ⇒ ⇒ 不切掉它 ⇒ ⇒ ⇒④
 * ⇒⇒ 回到开头 ⇒⇒ 预览回到开头 ⇒⇒ 滚动位置是零 ⇒⇒ ⇒④
 */
export function previewPlacementTop(blocks: readonly SourceBlock[], line: number): number {
  const block = previewBlockAtLine(blocks, line);
  if (!block) return 0;
  return block === blocks[0] ? 0 : block.top;
}

/**
 * **视口顶所在的那一块** ⇒ ⇒ 包含关系 ⇒ ⇒ 不用容差 ⇒ ⇒ ⇒④
 *
 * **块顶落在像素网格上** ⇒ ⇒ 滚动偏移也落在那儿 ⇒ ⇒ 一个像素只属于一块 ⇒ ⇒ ⇒④
 * ⇒⇒ 块按行排 ⇒⇒ 这里按像素找 ⇒⇒ 不依赖那个顺序 ⇒⇒ ⇒④
 */
export function previewBlockAtTop(
  blocks: readonly SourceBlock[],
  top: number,
): SourceBlock | undefined {
  let containing: SourceBlock | undefined, earliest: SourceBlock | undefined;
  for (const block of blocks) {
    if (!earliest || block.top < earliest.top) earliest = block;
    if (block.top <= top && (!containing || block.top >= containing.top)) containing = block;
  }
  return containing ?? earliest;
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

/**
 * **预览侧的块** ⇒ ⇒ 按起始行排序 ⇒ ⇒ 同一段源码被分页切开时合成一块 ⇒ ⇒
 *
 * 落位与回报都走它 ⇒ ⇒ 块边界才是两栏都能精确命中的位置 ⇒ ⇒
 *
 * **块顶落在像素网格上** ⇒ ⇒ 浏览器的滚动偏移也落在那儿 ⇒ ⇒ ⇒④
 * ⇒⇒ 落位原样保留 ⇒⇒ 回报的块与落位的块是同一块 ⇒⇒ ⇒④
 */
export function previewSourceBlocks(preview: HTMLElement, totalLines: number): SourceBlock[] {
  const groups = previewGroups(preview, totalLines);
  return [...groups.values()]
    .sort((a, b) => a.line - b.line || a.top - b.top)
    .map((block) => {
      const top = snapToPixel(block.top);
      return {...block, top, bottom: Math.max(top, snapToPixel(block.bottom))};
    });
}

function previewGroups(
  preview: HTMLElement,
  totalLines: number,
): Map<string, {line: number; end: number; top: number; bottom: number}> {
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
  return groups;
}

/** Logical source lines remain independent of visual rows and Markdown source offsets. */
export interface SourceAnchor {
  line: number;
  offset: number;
  /**
   * 这个锚点是在哪份几何下量的 ⇒ ⇒ 几何变了 ⇒ ⇒ 那个偏移失去意义 ⇒ ⇒ 只按行重建 ⇒ ⇒
   */
  layoutKey?: string;
}
export interface SourceGeometry {
  lineHeight: number;
  paddingTop: number;
  lineTops?: readonly number[];
  layoutKey?: string;
}

/**
 * **像素网格** ⇒ ⇒ 浏览器的滚动偏移只落在整像素上 ⇒ ⇒ ⇒④
 *
 * **为什么模型也要落在网格上** ⇒ ⇒ 浏览器把 `scrollTop` 取整 ⇒ ⇒ ⇒④
 * ⇒⇒ 行首带小数 ⇒⇒ 应用写下去的行首放不进去 ⇒⇒ 读回来少一点 ⇒⇒ ⇒④
 * ⇒⇒ **差这一点就换一行** ⇒⇒ 于是得靠容差去猜 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 网格对齐以后 ⇒⇒ 一个像素只属于一行 ⇒⇒ 不用猜 ⇒⇒ ⇒④
 */
export function snapToPixel(value: number): number {
  return Math.round(value);
}
export function sourceLayout(
  heights: readonly number[],
  paddingTop: number,
  layoutKey: string,
): SourceGeometry {
  if (
    !heights.length ||
    !Number.isFinite(paddingTop) ||
    paddingTop < 0 ||
    heights.some((height) => !Number.isFinite(height) || height <= 0)
  )
    throw new Error('Invalid source layout');
  // **行首落在像素网格上** ⇒ ⇒ 浏览器的滚动偏移也落在那儿 ⇒ ⇒ 落位原样保留 ⇒ ⇒ ⇒④
  const base = snapToPixel(paddingTop),
    lineTops = [base];
  for (const height of heights) lineTops.push(snapToPixel(lineTops[lineTops.length - 1]! + height));
  return {lineHeight: heights[0]!, paddingTop: base, lineTops, layoutKey};
}
export function sourceTopAt(line: number, geometry: SourceGeometry): number {
  const tops = geometry.lineTops;
  if (!tops?.length) return Math.max(0, (line - 1) * geometry.lineHeight + geometry.paddingTop);
  const coordinate = Math.max(0, Math.min(line - 1, tops.length - 1)),
    index = Math.floor(coordinate),
    start = tops[index]!;
  return start + (coordinate - index) * ((tops[index + 1] ?? start) - start);
}
export function sourceLineAt(top: number, geometry: SourceGeometry): number {
  const tops = geometry.lineTops;
  if (!tops?.length) return Math.max(1, (top - geometry.paddingTop) / geometry.lineHeight + 1);
  if (top <= tops[0]!) return 1;
  if (top >= tops[tops.length - 1]!) return tops.length;
  let low = 0,
    high = tops.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (tops[middle]! <= top) low = middle;
    else high = middle;
  }
  return low + 1 + (top - tops[low]!) / (tops[high]! - tops[low]!);
}

/**
 * **视口顶在哪一行** ⇒ ⇒ 包含关系 ⇒ ⇒ 不用容差 ⇒ ⇒ ⇒④
 *
 * **行是最终对齐依据** ⇒ ⇒ 像素只用来缩小匹配空间 ⇒ ⇒ ⇒④
 * ⇒⇒ 行首与滚动偏移同网格 ⇒⇒ 一个像素只属于一行 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 落在行首上 ⇒⇒ 那一行自己说了算 ⇒⇒ ⇒④
 */
export function sourceLineIndexAt(top: number, geometry: SourceGeometry): number {
  const tops = geometry.lineTops;
  if (!tops?.length)
    return Math.max(1, Math.floor((top - geometry.paddingTop) / geometry.lineHeight + 1));
  const count = tops.length - 1;
  if (top <= tops[0]!) return 1;
  // **末行的起点之后都算末行** ⇒ ⇒ 没有第 count+1 行 ⇒ ⇒ ⇒④
  if (top >= tops[count - 1]!) return count;
  let low = 0,
    high = tops.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (tops[middle]! <= top) low = middle;
    else high = middle;
  }
  return low + 1;
}
export function sourceAnchorAt(top: number, geometry: SourceGeometry): SourceAnchor {
  const maxLine = geometry.lineTops ? geometry.lineTops.length - 1 : Infinity;
  const line = Math.max(1, Math.min(sourceLineIndexAt(top, geometry), maxLine));
  const start = sourceTopAt(line, geometry);
  const height = geometry.lineTops ? geometry.lineTops[line]! - start : geometry.lineHeight;
  // **偏移落在这行里** ⇒ ⇒ 锚点说的是"这一行的第几像素" ⇒ ⇒ ⇒④
  // ⇒⇒ 视口顶在首行之上时偏移是负的 ⇒⇒ 那是内容还没到行首 ⇒⇒ 保留 ⇒⇒ ⇒④
  const offset = Math.min(top - start, Math.max(0, height - 0.001));
  const anchor: SourceAnchor = {line, offset};
  if (geometry.layoutKey !== undefined) anchor.layoutKey = geometry.layoutKey;
  return anchor;
}
export function sourceAnchorTop(anchor: SourceAnchor, geometry: SourceGeometry): number {
  const count = geometry.lineTops ? geometry.lineTops.length - 1 : Infinity;
  const line = Math.max(1, Math.min(anchor.line, count)),
    start = sourceTopAt(line, geometry);
  /**
   * **几何变了 ⇒ ⇒ 那个像素偏移失去意义 ⇒ ⇒ 只按行重建** ⇒ ⇒ ⇒④
   *
   * **为什么不按像素贴回** ⇒ ⇒ 换宽度后行高变了 ⇒⇒ 旧偏移指的是旧行里的位置 ⇒⇒
   * ⇒⇒ 贴回去就是另一个地方 ⇒⇒ ⇒④
   */
  if (anchor.layoutKey !== undefined && anchor.layoutKey !== geometry.layoutKey)
    return Math.max(0, start);
  const height = geometry.lineTops ? geometry.lineTops[line]! - start : geometry.lineHeight;
  return Math.max(0, start + Math.min(anchor.offset, Math.max(0, height - 0.001)));
}

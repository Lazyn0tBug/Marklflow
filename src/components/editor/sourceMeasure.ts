/**
 * **编辑器几何从浏览器量来**（测量文档 §3.1 第 1–3 处，步骤 M1）⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ textarea 不暴露每一行的几何 ⇒⇒ 所以挨着它放一层**由浏览器排版的替身** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 替身与 textarea **共用样式类**（`.mf-source-text`、`.mf-source-inset`）⇒⇒ 样式由层叠给出 ⇒⇒ JS 不抄任何 CSS 属性 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 替身的盒子按 textarea 量出来的盒子摆放 ⇒⇒ 内容宽度、滚动条、内边距都随之相同 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 每个逻辑行一行 ⇒⇒ 行首就是那一行量出来的位置 ⇒⇒ ⇒④
 *
 * **什么必须成立** ⇒⇒ 这里不出现 `parseFloat`、属性清单、缓存键、按行高估算 ⇒⇒ 量不到就返回 `undefined` ⇒⇒ ⇒④
 * ⇒⇒ 何时重量由调用方的观察器决定（触发只叫醒）⇒⇒ 量没量变由 `sameMeasurement` 回答 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ textarea 自己的断行规则仍然看不见 ⇒⇒ 替身与真身的差异由端到端钉住（`workbench-source-scroll.spec.ts` 的行高对照用例）⇒⇒ ⇒④
 */
import {sourceLayout, snapToPixel, type SourceGeometry} from '../../core/model/sourceLayout';

export interface MeasuredSource {
  readonly geometry: SourceGeometry;
  /** 最后一行之后到内容底的距离 ⇒⇒ 行号列照着它留底 ⇒⇒ 量出来的，不读 CSS ⇒⇒ */
  readonly paddingBottom: number;
}

/** 替身里的元素约定 ⇒⇒ Editor 按这几个属性渲染 ⇒⇒ */
export const SOURCE_ROWS = 'data-source-rows';
export const SOURCE_PROBE = 'data-source-probe';

/**
 * **把替身摆到 textarea 的盒子上** ⇒⇒ 读真身量出来的盒子 ⇒⇒ 不读它的 CSS ⇒⇒ ⇒④
 *
 * **为什么不用 CSS 定位** ⇒⇒ 两者在同一个弹性行里，左边是行号列 ⇒⇒ 行号列宽度按它自己的字号走 ⇒⇒ 用 CSS 复写那个偏移就又是复刻 ⇒⇒ ⇒④
 *
 * **它回答"真身的盒子变了吗"** ⇒⇒ 变了就说明几何可能变了 ⇒⇒ 该重量了 ⇒⇒ ⇒④
 * ⇒⇒ **为什么不用观察器来判断** ⇒⇒ 观察器是"叫醒" ⇒⇒ 它在下一帧才响 ⇒⇒
 * ⇒⇒ 而这一帧里应用可能已经在用旧几何量位置 ⇒⇒ 量的结果会错 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ ��齐本身就是证据 ⇒⇒ 每问一次几何就对一次 ⇒⇒ ⇒④
 */
export function alignLayer(layer: HTMLElement, textarea: HTMLTextAreaElement): boolean {
  // **取小数像素** ⇒⇒ 行号列宽按 ch 算，常落在小数上 ⇒⇒ 取整后的宽度差不到一个像素也会让断行不同 ⇒⇒ ⇒④
  const block = textarea.offsetParent;
  if (!(block instanceof HTMLElement)) return false;
  const area = textarea.getBoundingClientRect(),
    frame = block.getBoundingClientRect();
  const box = {
    left: area.left - frame.left - block.clientLeft + block.scrollLeft + 'px',
    top: area.top - frame.top - block.clientTop + block.scrollTop + 'px',
    width: area.width + 'px',
    height: area.height + 'px',
  };
  let changed = false;
  for (const key of ['left', 'top', 'width', 'height'] as const)
    if (layer.style[key] !== box[key]) {
      layer.style[key] = box[key];
      changed = true;
    }
  return changed;
}

/**
 * **量一次** ⇒⇒ 每个逻辑行的行首取自那一行的盒子 ⇒⇒ 行高取自探针（一个零宽字符的那一行）⇒⇒ ⇒④
 *
 * **量不到** ⇒⇒ 替身没有宽度（编辑器不在场）、没有行、或某一行没有高度 ⇒⇒ 返回 `undefined` ⇒⇒ ⇒④
 * ⇒⇒ 与总体设计"编辑器量不到时事实不变"同一条 ⇒⇒ ⇒④
 */
export function measureSourceLayer(layer: HTMLElement): MeasuredSource | undefined {
  const rows = layer.querySelector<HTMLElement>('[' + SOURCE_ROWS + ']'),
    probe = layer.querySelector<HTMLElement>('[' + SOURCE_PROBE + ']');
  if (!rows || !probe || !(layer.clientWidth > 0)) return undefined;
  const lines = Array.from(rows.children) as HTMLElement[];
  if (!lines.length) return undefined;
  const origin = layer.getBoundingClientRect().top - layer.scrollTop + layer.clientTop;
  const tops: number[] = [],
    heights: number[] = [];
  for (const line of lines) {
    const box = line.getBoundingClientRect();
    if (!(box.height > 0)) return undefined;
    tops.push(box.top - origin);
    heights.push(box.height);
  }
  const lineHeight = probe.getBoundingClientRect().height;
  if (!(lineHeight > 0)) return undefined;
  const geometry = {...sourceLayout(heights, tops[0]!), lineHeight: snapToPixel(lineHeight)};
  const bottom = geometry.lineTops[geometry.lineTops.length - 1]!;
  return {geometry, paddingBottom: Math.max(0, layer.scrollHeight - bottom)};
}

/**
 * **量出来的数一样吗** ⇒⇒ 一样就沿用旧对象 ⇒⇒ 调用方以对象是否相同判断"几何变了" ⇒⇒ ⇒④
 *
 * **为什么按数比较** ⇒⇒ 叫醒只说"可能变了" ⇒⇒ 变没变由测量回答 ⇒⇒ 不由触发的来源回答 ⇒⇒ ⇒④
 */
export function sameMeasurement(a: MeasuredSource | undefined, b: MeasuredSource): boolean {
  if (!a) return false;
  const x = a.geometry,
    y = b.geometry;
  return (
    a.paddingBottom === b.paddingBottom &&
    x.lineHeight === y.lineHeight &&
    x.paddingTop === y.paddingTop &&
    x.lineTops.length === y.lineTops.length &&
    x.lineTops.every((top, index) => top === y.lineTops[index])
  );
}

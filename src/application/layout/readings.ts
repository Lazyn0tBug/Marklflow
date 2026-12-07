/**
 * **测量层的上半：版面读数的端口与"谁在定"** ⇒⇒ 纯的 ⇒⇒ ⇒④（测量层 §2、§5，步骤 L1）
 *
 * **模型** ⇒⇒ 应用需要的版面读数归一处 ⇒⇒ 上层只经这里的端口拿读数 ⇒⇒ 看不见探针、替身、观察器 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 端口按读数组织、按领域分组 ⇒⇒ 是函数，调用时现量 ⇒⇒ 不是状态对象 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 下半（浏览器的实现）在平台层或拥有替身的组件里 ⇒⇒ 这里只有类型与登记 ⇒⇒ ⇒④
 *
 * **什么必须成立** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 版面读数不存 ⇒⇒ 只有观察器负责失效的那一次测量可以缓存 ⇒⇒ 缓存与失效同处 ⇒⇒ ⇒④（`INV-WB-9`）
 * ⇒⇒ ⇒⇒ 上层只经本层端口拿版面读数 ⇒⇒ 不自己量 ⇒⇒ ⇒④（`INV-WB-10`，门禁在 L4）
 * ⇒⇒ ⇒⇒ 这里的端口类型是唯一出处 ⇒⇒ `viewSync` 从这里引用，不另写平行类型 ⇒⇒ ⇒④
 *
 * **用词** ⇒⇒ 叫"版面读数"，不叫"事实" ⇒⇒ "事实"是位置同步的专名（存下来的主人）⇒⇒ 读数正相反 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 位置怎么同步（`viewSync`）⇒⇒ 读数怎么量（各实现）⇒⇒ 换不换来源（M3 的结论，写回契约 `docs/contracts/layout-readings.json`）⇒⇒ ⇒④
 *
 * **标准依据**（按读数）⇒⇒ CSSOM View（盒子、滚动偏移、尺寸观察）⇒⇒ CSSOM（计算值）⇒⇒ CSS Paged Media（打印分页）⇒⇒
 * CSS Inline Layout 4（`text-box`）⇒⇒ ⇒④
 */
import type {PaneGeometry} from '../../core/model/paneSplit';
import contract from '../../../docs/contracts/layout-readings.json';

/**
 * **编辑器的一次读数**（第 1 条）⇒⇒ 视口顶所落的源行、在该行行盒内的偏移、视口中心所落的源行 ⇒⇒ ⇒④
 *
 * **中心行不是章节** ⇒⇒ 章节由大纲派生（`viewSync` 的事，总体设计 §4.3.8）⇒⇒ 这里只给版面上的行 ⇒⇒ ⇒④
 */
export interface EditorReading {
  readonly line: number;
  readonly pixel: number;
  readonly center: number;
}

/**
 * **编辑器读数**（第 1 条）⇒⇒ 行 ↔ 像素 ⇒⇒ ⇒④
 *
 * **今天由谁定** ⇒⇒ 浏览器排版的替身（`src/components/editor/sourceMeasure.ts`）⇒⇒ 替身要由 React 渲染 ⇒⇒
 * 所以实现住在编辑器组件里，不在平台层 ⇒⇒ ⇒④
 */
export interface EditorReadings {
  /**
   * **按事实放编辑器** ⇒⇒ 第 line 行的行首加上 pixel ⇒⇒ 量不到不放 ⇒⇒ ⇒④（`INV-SYNC-13`）
   */
  place(line: number, pixel: number): void;
  /**
   * **量编辑器** ⇒⇒ 位置取自实际排布 ⇒⇒ 不用几何模型推算 ⇒⇒ ⇒④（`INV-SYNC-4`）
   * ⇒⇒ **量不到返回 null** ⇒⇒ 编辑器不在场或替身没有宽度 ⇒⇒ 事实因此不变 ⇒⇒ ⇒④
   */
  measure(): EditorReading | null;
  /**
   * **横向滚动的读数与放回** ⇒⇒ 只供会话快照（选区与横向滚动）⇒⇒ 量不到返回 null、放不了就不放 ⇒⇒ ⇒④（L4）
   *
   * **为什么进端口** ⇒⇒ 原来 App 直接读写 textarea 的 `scrollLeft` ⇒⇒ 那是上层自己量 ⇒⇒ 门禁不许 ⇒⇒ ⇒④（`INV-WB-10`）
   */
  scrollLeft(): number | null;
  placeScrollLeft(left: number): void;
}

/**
 * **预览里的一块**（第 2 条）⇒⇒ 起始与结束源行 ⇒⇒ ⇒④
 *
 * **含义是我们的，量法是标准的** ⇒⇒ 块 = 带源码行号的元素 ⇒⇒ 用 CSSOM View 读盒子 ⇒⇒ ⇒④（测量层 §3）
 */
export interface PreviewBlock {
  readonly start: number;
  readonly end: number;
}

/**
 * **预览读数**（第 2 条）⇒⇒ 视口顶在哪一块、把某行放到视口顶、预览自己的滚动位置 ⇒⇒ ⇒④
 *
 * **实现** ⇒⇒ 流式与分页两种预览共用一份（`components/preview/usePreviewPlacement.ts`，块的读数在
 * `core/platform/web/layout/previewBlocks.ts`）⇒⇒ 预览组件把它挂到把手上 ⇒⇒ ⇒④（L3）
 */
export interface PreviewReadings {
  /** 视口顶所在的块 ⇒⇒ 量不到（预览不在场、没有块）返回 null ⇒⇒ */
  blockAtTop(): PreviewBlock | null;
  /**
   * **把第 line 行所在的块放到视口顶** ⇒⇒ 对齐到块边界 ⇒⇒ ⇒④
   * ⇒⇒ **对齐了没有** ⇒⇒ 量不出块就放不了 ⇒⇒ 报否 ⇒⇒ 欠着 ⇒⇒ 下一次再试 ⇒⇒ ⇒④（`INV-SYNC-17`）
   */
  align(line: number): boolean;
  /** 预览自己的滚动位置 ⇒⇒ 只供"同步关着时"的快照写入点读 ⇒⇒ 量不到返回 null ⇒⇒ */
  scrollTop(): number | null;
  /**
   * **原样放回一个像素位置** ⇒⇒ 只供"同步关着时"的快照还原 ⇒⇒ 布局没变时最准 ⇒⇒ ⇒④
   */
  placePixel(top: number): void;
}

/**
 * **面板读数**（第 3 条）⇒⇒ 下限、分隔条、窄不窄 ⇒⇒ ⇒④
 *
 * **L1 只定形状** ⇒⇒ 实现今天在 `paneGeometry.ts` 与 `App.tsx` ⇒⇒ L2 收成一个探针原语后实现这个端口 ⇒⇒ ⇒④
 */
export interface PaneReadings {
  geometry(): PaneGeometry | null;
  narrow(): boolean | null;
}

/**
 * **来源的取值**（每条读数今天由谁定）⇒⇒ ⇒④
 *
 * - `browser-box` ⇒⇒ 读浏览器排好的盒子（CSSOM View）⇒⇒
 * - `browser-stand-in` ⇒⇒ 浏览器排版的替身（真身不暴露几何时）⇒⇒
 * - `browser-probe` ⇒⇒ 探针元素，表达式交给浏览器解析 ⇒⇒
 * - `browser-print` ⇒⇒ 打印引擎（CSS Paged Media 的 `@page`）定纸张，屏幕上的打印框写 CSS 毫米、由浏览器换算 ⇒⇒
 * - `canvas` ⇒⇒ canvas 的字形度量 ⇒⇒
 * - `library` ⇒⇒ 第三方库（如 paged.js）⇒⇒
 * - `own-rerender` ⇒⇒ **我们自己再渲染一遍**（生成而非感知）⇒⇒ 待评估 ⇒⇒
 *
 * **只收有读数在用的取值** ⇒⇒ 打印引擎在 L2 收回打印框时加入，同一步撤掉"自己换算"（再无读数用它）⇒⇒ 平台接口（M3 若选平台截图时加）等到有读数用它的那一步 ⇒⇒ ⇒④
 * ⇒⇒ 单测核"每个取值至少一条读数在用" ⇒⇒ ⇒④
 */
export const READING_SOURCE_KINDS = [
  'browser-box',
  'browser-stand-in',
  'browser-probe',
  'browser-print',
  'canvas',
  'library',
  'own-rerender',
] as const;
export type ReadingSource = (typeof READING_SOURCE_KINDS)[number];

/**
 * **契约里的一条读数** ⇒⇒ 唯一出处是 `docs/contracts/layout-readings.json` ⇒⇒ ⇒④
 */
export interface ReadingEntry {
  readonly id: string;
  /** 测量层 §3 的编号（`1`、`4a`……）⇒⇒ */
  readonly item: string;
  readonly reading: string;
  readonly source: ReadingSource;
  /** 量法依据的标准 ⇒⇒ 没有就是 null ⇒⇒ */
  readonly standard: string | null;
  readonly implementation: readonly string[];
}

const isSource = (value: string): value is ReadingSource =>
  (READING_SOURCE_KINDS as readonly string[]).includes(value);

/**
 * **读契约** ⇒⇒ 来源不是已知取值就当场报错 ⇒⇒ 不让一条读数带着未登记的来源进来 ⇒⇒ ⇒④
 */
function entriesOf(raw: typeof contract): readonly ReadingEntry[] {
  return raw.readings.map((entry) => {
    if (!isSource(entry.source))
      throw new Error('layout-readings.json: unknown source ' + entry.source + ' for ' + entry.id);
    return {...entry, source: entry.source};
  });
}

/**
 * **读数清单** ⇒⇒ 由契约派生 ⇒⇒ L2、L3、M3 改了来源就改契约 ⇒⇒ 换来源时上层不动 ⇒⇒ ⇒④
 *
 * **为什么是契约数据而不是代码里的表** ⇒⇒ 设计 §3、代码、测试读同一份 ⇒⇒ 单测三方对账 ⇒⇒ 同一件事只写一处 ⇒⇒ ⇒④
 */
export const READINGS: readonly ReadingEntry[] = entriesOf(contract);

/** **按 id 查来源** ⇒⇒ 不在清单里返回 undefined ⇒⇒ */
export const READING_SOURCES: ReadonlyMap<string, ReadingSource> = new Map(
  READINGS.map((entry) => [entry.id, entry.source]),
);

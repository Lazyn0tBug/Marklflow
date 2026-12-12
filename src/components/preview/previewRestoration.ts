/**
 * **预览自己放回自己** ✓ ⇒⇒ 排版变了按事实放回 ⇒⇒ ⇒④
 *
 * **为什么编辑器有、预览没有是不对的** ⇒⇒ 两栏都会重排 ⇒⇒ 两边都得自己放回 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 编辑器按事实的 line + pixel 放回（`Editor.tsx`）⇒⇒ 预览按事实的 line 放回 ⇒⇒ ⇒④
 *
 * **为什么不由应用来放** ⇒⇒ 应用放在输入视图上 ⇒⇒ 输入视图被清掉 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 读者刚点进预览、刚滚了一下，那一下就没了 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 自己放自己 ⇒⇒ 应用不碰 ⇒⇒ 读者的输入不丢 ⇒⇒ ⇒④
 *
 * **同步关着时不由事实管** ⇒⇒ 事实给不出那一行 ⇒⇒ 预览待在自己的地方 ⇒⇒ ⇒④
 *
 * **光看内容的高度不够** ⇒⇒ [预览的放置：一次像素快照与它后来的失效](../../docs/design/preview-placement-race-2026-12-06.md) ⇒⇒ ⇒④
 * ⇒⇒ 有些位移**不让内容的高度变** ⇒⇒ 只看内容的 `ResizeObserver` 永远不报 ⇒⇒ ⇒④
 * ⇒⇒ 最常见的一类：滚动容器自己的内边距跳一档（`.mf-view` 的 `--mf-view-padding`
 * ⇒⇒ 按 `mf-pane` 容器查询取 12 / 18 / 24px ⇒⇒ 每档 6px）⇒⇒ 内容整体挪 6px 而高度一个像素不变 ⇒⇒ ⇒④
 * ⇒⇒ 浏览器锚定也不兜底（探针里默认与 `none` 读数完全相同）⇒⇒ 于是偏移永久保持 ⇒⇒ ⇒④
 * ⇒⇒ 所以还要**核对位置** ⇒⇒ 见 `createPreviewVerifier` ⇒⇒ ⇒④
 */

/** **事实给预览的那一行** ⇒⇒ ⇒④ */
export interface PreviewFact {
  /** 视口顶部所落的源行 ⇒⇒ ⇒④ */
  readonly line: number;
}

/**
 * **预览的还原器** ⇒⇒ 记住内容身份 ⇒⇒ 排版变了按事实放回 ⇒⇒ ⇒④
 *
 * **它不记位置** ⇒⇒ 位置由事实给 ⇒⇒ 它只决定"要不要放回去" ⇒⇒ ⇒④
 */
export interface PreviewRestoration {
  /**
   * **排版变了 ⇒⇒ 按事实放回** ⇒⇒ 放不回就报否 ⇒⇒ ⇒④
   *
   * **内容变了不放** ⇒⇒ 那一行已经不是那一行 ⇒⇒ 由事实重新对齐 ⇒⇒ ⇒④
   */
  restore(
    content: string,
    fact: (() => PreviewFact | undefined) | undefined,
    place: (line: number) => boolean,
  ): boolean;
}

/**
 * **造一个还原器** ⇒⇒ 纯函数 ⇒⇒ 可单测 ⇒⇒ ⇒④
 *
 * **内容身份** ⇒⇒ 产物依据的那份 md ⇒⇒ 变了就是另一份内容 ⇒⇒ ⇒④
 *
 * **为什么空的不算变** ⇒⇒ 产物还没到 ⇒⇒ 预览还空着 ⇒⇒ 那不是内容变了 ⇒⇒ ⇒④
 */
export function createPreviewRestoration(): PreviewRestoration {
  /** **上一次看见的那份内容** ⇒⇒ ⇒④ */
  let content: string | null = null;
  return {
    restore(next, fact, place): boolean {
      const changed = content !== null && content !== '' && next !== '' && content !== next;
      content = next;
      /**
       * **内容变了 ⇒⇒ 不放** ⇒⇒ 那一行已经不是那一行 ⇒⇒ ⇒④
       *
       * **为什么** ⇒⇒ 内容一变，预览那份产物整个换掉 ⇒⇒ 位置由事实重新对齐 ⇒⇒ ⇒④
       */
      if (changed) return false;
      const position = fact?.();
      /**
       * **事实给不出那一行 ⇒⇒ 不放** ⇒⇒ 同步关着时预览待在自己的地方 ⇒⇒ ⇒④
       */
      if (!position) return false;
      return place(position.line);
    },
  };
}

/** **我们放下的位置** ⇒⇒ 写入的 scrollTop ＋ 落在的那一块 ⇒⇒ ⇒④ */
export interface PreviewPlacement {
  /** **我们写下的 scrollTop** ⇒⇒ 它变了就是别人动了视口 ⇒⇒ ⇒④ */
  readonly scrollTop: number;
  /** **落在的那一块的起始行** ⇒⇒ 核对时按它找元素 ⇒⇒ ⇒④ */
  readonly blockLine: number;
  /** **那一块当时的顶**（滚动坐标）⇒⇒ 它变了就是内容动了 ⇒⇒ ⇒④ */
  readonly blockTop: number;
}

/**
 * **核对的结论** ⇒⇒ ⇒④
 *
 * - `hold` ⇒⇒ 没动 ⇒⇒ 继续看
 * - `replace` ⇒⇒ **内容动了而那一块没跟着到位** ⇒⇒ 再放一次
 * - `stop` ⇒⇒ **别人动了视口**（读者滚了、应用放了）或没有记录 ⇒⇒ 收手
 */
export type PreviewVerdict = 'hold' | 'replace' | 'stop';

/**
 * **位置的核对器** ⇒⇒ 补"内容高度没变"的那一类位移 ⇒⇒ ⇒④
 *
 * **为什么需要它** ⇒⇒ 位移不让内容的高度变 ⇒⇒ 只看内容的观察器不报 ⇒⇒ 没人放回 ⇒⇒ ⇒④
 * ⇒⇒ 探针证据：容器内边距跳一档（+6px）时偏移变成 6.3281 并永久保持 ⇒⇒
 * ⇒⇒ 而锚定默认与 `none` 读数完全相同 ⇒⇒ 那一类只能自己核对 ⇒⇒ ⇒④
 *
 * **为什么读者动了就收手** ⇒⇒ 那是读者的输入 ⇒⇒ 不跟他抢 ⇒⇒ ⇒④
 */
export interface PreviewVerifier {
  /** **记下我们放下的位置** ⇒⇒ ⇒④ */
  record(placement: PreviewPlacement): void;
  /** **我们放下的位置** ⇒⇒ 没有就是没放过 ⇒⇒ ⇒④ */
  placed(): PreviewPlacement | undefined;
  /** **核对** ⇒⇒ ⇒④ */
  verify(current: {scrollTop: number; blockTop: number}): PreviewVerdict;
  /** **收手** ⇒⇒ 不再核对 ⇒⇒ ⇒④ */
  clear(): void;
}

/** **差多少算动了** ⇒⇒ 半像素 ⇒⇒ 分数像素的抖动不算 ⇒⇒ ⇒④ */
const TOLERANCE = 0.5;

/**
 * **视口的移动是不是内容移动带来的补偿** ⇒⇒ ⇒④
 *
 * **为什么问这个** ⇒⇒ 浏览器自己的滚动锚定会替内容移位挪视口 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 而挪视口这件事本身不该让核对器收手** ⇒⇒ 收手了那个差值就永久停着 ⇒⇒ ⇒④
 *
 * **补偿长什么样** ⇒⇒ 与内容移位**同向** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 而且不超过它** ⇒⇒ 浏览器只能补它能补的那部分 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ ⇒⇒ 读者滚的那一下没有这两条** ⇒⇒ 方向与幅度都与内容无关 ⇒⇒ ⇒④
 *
 * **为什么方向要与内容一致** ⇒⇒ 锚定是"内容被推下去了 ⇒⇒ 把视口也推下去" ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ ⇒⇒ 反向的那一下不是补偿** ⇒⇒ ⇒④
 */
function isCompensation(scrollDelta: number, blockDelta: number): boolean {
  if (scrollDelta === 0 || blockDelta === 0) return true;
  if (Math.sign(scrollDelta) !== Math.sign(blockDelta)) return false;
  return Math.abs(scrollDelta) <= Math.abs(blockDelta);
}

/** **造一个核对器** ⇒⇒ 纯函数 ⇒⇒ 可单测 ⇒⇒ ⇒④ */
export function createPreviewVerifier(): PreviewVerifier {
  let placed: PreviewPlacement | undefined;
  return {
    record(next) {
      placed = next;
    },
    placed() {
      return placed;
    },
    clear() {
      placed = undefined;
    },
    verify(current): PreviewVerdict {
      if (!placed) return 'stop';
      const scrollDelta = current.scrollTop - placed.scrollTop,
        blockDelta = current.blockTop - placed.blockTop;
      /**
       * **都没动** ⇒⇒ 继续看 ⇒⇒ ⇒④
       *
       * **为什么这里要重记基线** ⇒⇒ 基线是"上一次对上的位置" ⇒⇒ ⇒④
       * ⇒⇒ ⇒⇒ **⇒⇒ 内容挪过而视口补满了 ⇒⇒ 差是零 ⇒⇒ 但基线还停在旧处** ⇒⇒ ⇒④
       * ⇒⇒ ⇒⇒ **⇒⇒ ⇒⇒ 不挪它 ⇒⇒ 下一次量的是从旧基线算的 ⇒⇒ ⇒④
       */
      if (Math.abs(scrollDelta) <= TOLERANCE && Math.abs(blockDelta) <= TOLERANCE) {
        placed = {...placed, scrollTop: current.scrollTop, blockTop: current.blockTop};
        return 'hold';
      }
      /**
       * **只有视口动了** ⇒⇒ 内容没动 ⇒⇒ 那是读者滚的 ⇒⇒ 收手 ⇒⇒ ⇒④
       *
       * **为什么这条要在前面** ⇒⇒ `blockTop` 量的是内容坐标 ⇒⇒ ⇒④
       * ⇒⇒ ⇒⇒ **⇒⇒ 读者滚视口时内容没挪 ⇒⇒ 它不动** ⇒⇒ ⇒④
       * ⇒⇒ ⇒⇒ **⇒⇒ 而浏览器的补偿一定带着内容一起挪** ⇒⇒ ⇒④
       */
      if (Math.abs(blockDelta) <= TOLERANCE) return 'stop';
      /**
       * **视口的移动不是内容带来的补偿** ⇒⇒ 那是读者自己滚的 ⇒⇒ 收手 ⇒⇒ ⇒④
       *
       * **为什么** ⇒⇒ 读者滚的那一下与内容移位没有方向与幅度上的关系 ⇒⇒ ⇒④
       */
      if (!isCompensation(scrollDelta, blockDelta)) return 'stop';
      /**
       * **漂了多少** ⇒⇒ 内容挪了多少减去视口补了多少 ⇒⇒ ⇒④
       *
       * **为什么这样算是漂** ⇒⇒ 那一块在视口里的位置 = 内容位置 − 视口位置 ⇒⇒ ⇒④
       * ⇒⇒ ⇒⇒ **⇒⇒ 补偿补满了 ⇒⇒ 差是零 ⇒⇒ 不用再放** ⇒⇒ ⇒④
       */
      const drift = blockDelta - scrollDelta;
      if (Math.abs(drift) <= TOLERANCE) {
        placed = {...placed, scrollTop: current.scrollTop, blockTop: current.blockTop};
        return 'hold';
      }
      return 'replace';
    },
  };
}

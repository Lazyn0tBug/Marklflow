/**
 * **位置同步的唯一事实** ✓ ⇒⇒ 纯模块 ✓ ⇒⇒ 不碰 DOM ✓ ⇒⇒ ⇒④
 *
 * **它是什么** ✓ ⇒⇒ 读者在文档里的位置 ✓ ⇒⇒ 编辑器与预览只跟它对齐 ✓ ⇒⇒ ⇒④
 *
 * **谁写它** ✓ ⇒⇒ 谁也不写 ✓ ⇒⇒ 视图只通知"我变了" ✓ ⇒⇒ 事实自己测量 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 视图不写事实 ⇒⇒ 没有作者 ⇒⇒ 没有自我触发 ⇒⇒ ⇒④
 *
 * **它怎么派落位** ✓ ⇒⇒ 测量值与事实不同才派 ✓ ⇒⇒ 派完记下目标 ⇒⇒ ⇒④
 * ⇒⇒ 下一轮测回同一个值 ⇒⇒ 那不是新的动作 ⇒⇒ 不再派 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 于是程序自己的落位不会变成新的意图 ⇒⇒ ⇒④
 *
 * **它不管什么** ✓ ⇒⇒ 内容的基线不归它 ✓ ⇒⇒ 那是生产过程的事 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 大纲不归它 ✓ ⇒⇒ 大纲读编辑器视口、导航是命令 ✓ ⇒⇒ ⇒④
 *
 * **依据** ✓ ⇒⇒ 总体设计 §4.3.2（共享坐标）、§4.3.3（两个触发）、§4.3.4（帧末结算）✓ ⇒⇒ ⇒④
 */

/** **滚动是谁的** ✓ ⇒⇒ 用户动的，还是程序自己写的 ✓ ⇒⇒ ⇒④ */
export type ScrollOrigin = 'user' | 'app';

/** **哪一侧** ✓ ⇒⇒ 编辑器与预览 ⇒⇒ ⇒④ */
export type TruthSide = 'editor' | 'preview';

/** **编辑器那一级** ✓ ⇒⇒ 源行 + 行内偏移 ⇒⇒ ⇒④ */
export interface EditorPosition {
  /** 视口顶所落的源行 ✓ ⇒⇒ */
  readonly line: number;
  /** 行内偏移（编辑器的尺度）✓ ⇒⇒ */
  readonly pixel: number;
  /** 视口中心所落的源行 ✓ ⇒⇒ 大纲按它判当前章节 ✓ ⇒⇒ ⇒④ */
  readonly center: number;
}

/** **预览那一级** ✓ ⇒⇒ 块 + 块内偏移 ⇒⇒ ⇒④ */
export interface PreviewPosition {
  /** 视口顶所落块的起始行 ✓ ⇒⇒ */
  readonly line: number;
  /** 该块的结束行 ✓ ⇒⇒ */
  readonly end: number;
  /** 块内偏移（预览的尺度）✓ ⇒⇒ */
  readonly pixel: number;
}

/**
 * **事实** ✓ ⇒⇒ 读者在文档里的位置 ✓ ⇒⇒ ⇒④
 *
 * **规范坐标是行** ✓ ⇒⇒ 两栏都能命中的那一级 ⇒⇒ ⇒④
 * ⇒⇒ 像素是事实的精度 ✓ ⇒⇒ 落位只用行与块 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 预览落在含它的那一块 ⇒⇒ 那是块级近似 ⇒⇒ ⇒④
 */
export interface TruthState {
  /** 视口顶所落的源行 ✓ ⇒⇒ */
  readonly line: number;
  /** 行内偏移 ✓ ⇒⇒ */
  readonly pixel: number;
  /** 视口中心所落的源行 ✓ ⇒⇒ 大纲读它判当前章节 ✓ ⇒⇒ ⇒④ */
  readonly center: number;
  /** 预览那一级：视口顶所落的块 ✓ ⇒⇒ */
  readonly block: {readonly line: number; readonly end: number};
}

/**
 * **视图的测量与落位** ✓ ⇒⇒ 由外面注入 ✓ ⇒⇒ 事实因此不碰 DOM ✓ ⇒⇒ ⇒④
 */
export interface PositionTruthPorts {
  /** 量一量编辑器现在在哪 ✓ ⇒⇒ */
  readonly measureEditor: () => EditorPosition;
  /** 量一量预览现在在哪 ✓ ⇒⇒ */
  readonly measurePreview: () => PreviewPosition;
  /** 请编辑器显示第几行 ✓ ⇒⇒ */
  readonly placeEditor: (line: number) => void;
  /** 请预览显示第几行 ✓ ⇒⇒ */
  readonly placePreview: (line: number) => void;
}

/** **一次结算落了哪一栏** ✓ ⇒⇒ 没有就说明什么都没做 ✓ ⇒⇒ ⇒④ */
export type TruthPlacement = 'editor' | 'preview' | null;

export interface PositionTruth {
  /**
   * **读者动了这一侧** ✓ ⇒⇒ 这一侧说了算 ⇒⇒ 事实取它的测量值 ⇒⇒ ⇒④
   *
   * **滚动与跳转是同一类** ✓ ⇒⇒ 都是读者动 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 怎么动的不分路 ⇒⇒ ⇒④
   *
   * **为什么不由视图把位置报上来** ✓ ⇒⇒ 报上来就是视图在写事实 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 谁也不写 ⇒⇒ 没有作者 ⇒⇒ 没有自我触发 ⇒⇒ ⇒④
   */
  report(side: TruthSide): void;
  /**
   * **映射变了**（内容或布局）✓ ⇒⇒ 位置不变 ⇒⇒ 用新映射重新表达 ⇒⇒ ⇒④
   *
   * **这不是一次用户动作** ✓ ⇒⇒ 读者没动 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 编辑器是行号的权威 ⇒⇒ 重新量它 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 另一栏按新映射重新落位 ⇒⇒ 它的块表可能已经变了 ⇒⇒ ⇒④
   */
  realign(): void;
  /**
   * **帧末结算** ✓ ⇒⇒ 测量、比对、派落位 ⇒⇒ ⇒④
   *
   * **为什么在帧末** ✓ ⇒⇒ 同一拍里两栏都动过时 ⇒⇒ 后到的那次接管 ⇒⇒ ⇒④
   */
  flush(): TruthPlacement;
  /** **读事实** ✓ ⇒⇒ */
  read(): TruthState;
}

/**
 * **造一个事实** ✓ ⇒⇒ 纯函数 ⇒⇒ 可单测 ⇒⇒ ⇒④
 */
export function createPositionTruth(ports: PositionTruthPorts): PositionTruth {
  /**
   * **两个槽，各管一件事** ✓ ⇒⇒ ⇒④
   *
   * **读者动的** ⇒⇒ 哪一侧说了算 ⇒⇒ 事实取它的测量值 ⇒⇒ ⇒④
   * **映射变了** ⇒⇒ 位置不变，用新映射重新表达 ⇒⇒ ⇒④
   *
   * **为什么不能共用一个** ⇒⇒ 共用时"映射变了"会盖掉读者刚动的那一下 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 读者的意图是**位置**，映射的变化只是**表达** ⇒⇒ 两者不互相覆盖 ⇒⇒ ⇒④
   */
  let pending: TruthSide | null = null,
    remapped = false,
    editor = ports.measureEditor(),
    preview = ports.measurePreview();
  return {
    report(side: TruthSide): void {
      // **后到的接管** ✓ ⇒⇒ 只留最后一次 ⇒⇒ ⇒④
      pending = side;
    },
    realign(): void {
      // **映射变了 ⇒⇒ 读者没动 ⇒⇒ 位置不变 ⇒⇒ ⇒④
      // ⇒⇒ ⇒⇒ 另一栏按新映射重新落位 ⇒⇒ 那一栏的块表可能已经变了 ⇒⇒ ⇒④
      remapped = true;
    },
    flush(): TruthPlacement {
      const side = pending,
        remap = remapped;
      pending = null;
      remapped = false;
      if (side === 'preview') {
        // **读者动了预览 ⇒⇒ 编辑器跟到那一块的起始行 ⇒⇒ ⇒④
        const measured = ports.measurePreview();
        if (measured.line === preview.line && measured.end === preview.end) return null;
        preview = measured;
        ports.placeEditor(measured.line);
        editor = ports.measureEditor();
        return 'editor';
      }
      /**
       * **编辑器是行号的权威** ⇒⇒ 由它定位置 ⇒⇒ ⇒④
       *
       * **读者动过编辑器 ⇒⇒ 它说了算** ⇒⇒ ⇒④
       * **只有映射变了 ⇒⇒ 位置不变，但仍要重新表达** ⇒⇒ ⇒④
       */
      const force = remap && side !== 'editor';
      if (!side && !force) return null;
      const measured = ports.measureEditor();
      if (!force && measured.line === editor.line) return null;
      editor = measured;
      // **编辑器动了 ⇒⇒ 预览跟到含那一行的块 ⇒⇒ ⇒④
      ports.placePreview(measured.line);
      preview = ports.measurePreview();
      return 'preview';
    },
    read(): TruthState {
      return {
        line: editor.line,
        pixel: editor.pixel,
        center: editor.center,
        block: {line: preview.line, end: preview.end},
      };
    },
  };
}

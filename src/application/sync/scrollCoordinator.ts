/**
 * **滚动同步的协调器** ✓ ⇒⇒ 纯模块 ✓ ⇒⇒ 只管规则 ✓ ⇒⇒ 不碰 DOM ✓ ⇒⇒ ⇒④
 *
 * **它管三件事** ✓ ⇒⇒ ① 这次滚动是谁的（origin ✓）⇒⇒ ② 用户的最新一次动作是哪一号（意图序号 ✓）
 * ⇒⇒ ③ 一次放置还作不作数 ✓ ⇒⇒ ⇒④
 *
 * **为什么要有它** ✓ ⇒⇒ 这些规则原先散在应用里，靠**比对滚动位置**来猜 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 位置对不上时只能猜 ✓ ⇒⇒ 猜错就是用户的滚动被吞掉 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 规则收在这里 ⇒⇒ 一处 ✓ ⇒⇒ 是纯函数 ⇒⇒ 可单测 ✓ ⇒⇒ ⇒④
 * ⇒⇒ 依据：总体设计 V0.2.10 §4.3.2「同步协调器记录……**origin**……**用户意图序号**……新的真实用户操作接管」✓ ⇒⇒ ⇒④
 */

/** 两个面板 ✓ ⇒⇒ 编辑器与阅读面 ✓ ⇒⇒ ⇒④ */
export type ScrollPane = 'editor' | 'preview';

/**
 * **一次滚动的来源** ✓ ⇒⇒ 用户动的，还是应用自己写的 ✓ ⇒⇒ ⇒④
 *
 * **为什么要有它** ✓ ⇒⇒ 程序写的滚动**不得成为反向同步源** ✓ ⇒⇒ ⇒④
 * ⇒⇒ 有了它就不用**比对位置**来认自己的滚动 ✓ ⇒⇒ ⇒④
 */
export type ScrollOrigin = 'user' | 'app';

/** **一次放置** ✓ ⇒⇒ 放在哪个面板 ✓ ⇒⇒ 第几行 ✓ ⇒⇒ 派生它时的意图序号 ✓ ⇒⇒ ⇒④ */
export interface ScrollRequest {
  readonly pane: ScrollPane;
  readonly line: number;
  /** 派生这次请求时的**用户意图序号** ✓ ⇒⇒ ⇒④ */
  readonly intent: number;
}

/** 协调器对外的样子 ✓ ⇒⇒ 规则只有这些 ✓ ⇒⇒ ⇒④ */
export interface ScrollCoordinator {
  /**
   * **用户动了一次** ✓ ⇒⇒ 意图序号加一 ✓ ⇒⇒ 返回新的序号 ✓ ⇒⇒ ⇒④
   *
   * **应用自己的放置不算** ✓ ⇒⇒ 它不是"用户又动了一次" ✓ ⇒⇒ ⇒④
   */
  noteUserAction(pane: ScrollPane): number;
  /**
   * **这次放置还作数吗** ✓ ⇒⇒ ⇒④
   *
   * **作废的情形** ✓ ⇒⇒ 目标面板有**更新的用户动作**（用户那一下更新 ✓ ⇒⇒ 用户优先 ✓ ⇒⇒）⇒⇒ ⇒④
   * **目标有没有被挪过，是面板自己的事** ✓ ⇒⇒ 面板答"我被挪过吗" ✓ ⇒⇒ ⇒④
   *
   * @param pane 放在哪个面板 ✓
   * @param action 派生这次放置的那次用户动作 ✓
   */
  accepts(pane: ScrollPane, action: number): boolean;
  /** **当前的意图序号** ✓ ⇒⇒ ⇒④ */
  readonly intent: number;
  /** **清空** ✓ ⇒⇒ 换文档 ⇒⇒ 上一份的放置与动作都不算数 ✓ ⇒⇒ ⇒④ */
  reset(): void;
}

/** 造一个协调器 ✓ ⇒⇒ 序号从零起 ✓ ⇒⇒ ⇒④ */
export function createScrollCoordinator(): ScrollCoordinator {
  let intent = 0;
  const userAction: Record<ScrollPane, number> = {editor: 0, preview: 0};
  return {
    noteUserAction(pane: ScrollPane): number {
      intent += 1;
      userAction[pane] = intent;
      return intent;
    },
    accepts(pane: ScrollPane, action: number): boolean {
      // **目标面板有更新的用户动作** ✓ ⇒⇒ 用户那一下更新 ⇒⇒ 这次放置作废 ✓ ⇒⇒ ⇒④
      return userAction[pane] <= action;
    },
    reset(): void {
      intent = 0;
      userAction.editor = 0;
      userAction.preview = 0;
    },
    get intent() {
      return intent;
    },
  };
}

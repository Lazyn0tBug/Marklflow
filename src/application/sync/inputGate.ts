/**
 * **输入冲突的闸门** ✓ ⇒⇒ 纯模块 ✓ ⇒⇒ 只管规则 ✓ ⇒⇒ 不碰 DOM ✓ ⇒⇒ ⇒④
 *
 * **它管一件事** ✓ ⇒⇒ **输入与滚动撞上了怎么办** ✓ ⇒⇒ ⇒④
 *
 * **为什么判定放在应用侧** ✓ ⇒⇒ 三个视图都可能滚动 ⇒⇒ 谁撞上了只有应用知道 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 同步层因此不必考虑合成期 ⇒⇒ 事实里没有"正在输入"这一项 ⇒⇒ ⇒④
 *
 * **依据** ✓ ⇒⇒ 滚动同步的落地计划 §6「输入冲突的隔离」✓ ⇒⇒ ⇒④
 */

/** **撞上了什么** ✓ ⇒⇒ 目前只有合成期的滚动这一种 ⇒⇒ ⇒④ */
export type InputConflictKind = 'scroll-while-composing';

/** **闸门看到的事实** ✓ ⇒⇒ ⇒④ */
export interface InputGateFacts {
  /** **输入还在合成中吗** ✓ ⇒⇒ ⇒④ */
  readonly composing: boolean;
  /** **面板还在被拖动吗** ✓ ⇒⇒ ⇒④ */
  readonly dragging: boolean;
}

/**
 * **这次位置同步放不放行** ✓ ⇒⇒ ⇒④
 *
 * **合成期间不放行** ✓ ⇒⇒ 输入的那一下更重要 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 期间滚动的结果不追认 ⇒⇒ 就绪后按当前状态重新对齐 ⇒⇒ ⇒④
 *
 * **拖动期间也不放行** ✓ ⇒⇒ **拖动是一件正在进行的事** ✓ ⇒⇒ 应用知道 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 期间视口在变 ⇒⇒ 那不是读者的滚动 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 与其逐事件地认领"这一下是我的" ⇒⇒ 不如整段不做 ⇒⇒ ⇒④
 */
export function positionSyncAllowedByInput(facts: InputGateFacts): boolean {
  return !facts.composing && !facts.dragging;
}

/** **冲突看到的事实** ✓ ⇒⇒ ⇒④ */
export interface InputConflictFacts extends InputGateFacts {
  /** **这一下是滚动吗** ✓ ⇒⇒ ⇒④ */
  readonly scrolled: boolean;
}

/**
 * **撞上了要不要说一声** ✓ ⇒⇒ ⇒④
 *
 * **为什么要说** ✓ ⇒⇒ 滚动被丢掉了 ⇒⇒ 用户看得见位置没动 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 不说就是让用户猜 ⇒⇒ ⇒④
 */
export function inputConflictNotice(facts: InputConflictFacts): InputConflictKind | undefined {
  // **拖动看得见 ⇒ ⇒ 不用说** ✓ ⇒⇒ 合成看不见 ⇒ ⇒ 要说 ✓ ⇒⇒ ⇒④
  return facts.composing && facts.scrolled ? 'scroll-while-composing' : undefined;
}

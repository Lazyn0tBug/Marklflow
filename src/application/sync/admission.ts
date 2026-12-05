/**
 * **这里不引任何一层** ⇒⇒ 同步层与输入层互不引用 ⇒⇒ ⇒④（总体设计 §4.3.1 ✓）
 *
 * **为什么写成结构类型** ⇒⇒ 准入横跨门限与同步 ⇒⇒ 引哪一边都是跨层 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 形状写在这里 ⇒⇒ 调用方（应用）那侧由编译器兜住漂移 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 门限多一栏视图 ⇒⇒ 传不进来 ⇒⇒ 编译就红 ⇒⇒ ⇒④
 */

/**
 * **准入** ⇒⇒ 这一下视口变化算不算位置同步的输入 ⇒⇒ ⇒④
 *
 * **判据只有一处** ⇒⇒ 散在调用点上的 if ⇒⇒ 逐行看才看得全 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 表达式整体可判 ⇒⇒ 单测按真值表判 ⇒⇒ ⇒④（`INV-SYNC-7`、`INV-SYNC-11`、`INV-SYNC-17` ✓）
 *
 * **为否时带着理由** ⇒⇒ 只给真假 ⇒⇒ 说得清是哪一条不成立 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 日志与错误处理按理由分 ⇒⇒ ⇒④
 */

/** **为什么这一下不算数** ⇒⇒ 理由跟着"否"走 ⇒⇒ ⇒④ */
export type SyncRejection =
  /**
   * **不是输入视图** ⇒⇒ 位置同步只认输入视图上的视口变化 ⇒⇒ ⇒④
   *
   * **程序写的滚动也落在这里** ⇒⇒ 它不是读者的输入 ⇒⇒ ⇒④（`INV-SYNC-7` ✓）
   */
  | 'not-the-input-view'
  /**
   * **内容基线不成立** ⇒⇒ 预览显示的不是当前内容 ⇒⇒ 它的位置不可信 ⇒⇒ ⇒④
   *
   * **不追认也不补偿** ⇒⇒ 预览回到事实的位置 ⇒⇒ ⇒④（`INV-SYNC-11`、`INV-SYNC-17` ✓）
   */
  | 'content-not-synced';

/** **准入的输入** ⇒⇒ 三项（哪一栏、输入视图、基线）⇒⇒ ⇒④ */
export interface SyncAdmissionInput {
  /** **视口变化发生在哪一栏** ⇒⇒ 会移动视口的那两栏 ⇒⇒ ⇒④ */
  readonly view: 'editor' | 'preview';
  /** **门限记下的输入视图** ⇒⇒ 没有就是没有输入 ⇒⇒ ⇒④ */
  readonly inputView: 'editor' | 'preview' | 'outline' | null;
  /** **内容基线成立吗** ⇒⇒ ⇒④ */
  readonly contentSynced: boolean;
}

/** **准入的结果** ⇒⇒ 进去是"算数" ⇒⇒ 出来带着理由 ⇒⇒ ⇒④ */
export type SyncAdmission =
  | {readonly admitted: true}
  | {readonly admitted: false; readonly reason: SyncRejection};

/**
 * **这一下视口变化算不算位置同步的输入** ⇒⇒ 一条表达式 ⇒⇒ ⇒④
 *
 * **输入视图是唯一的闸** ⇒⇒ 别的栏的视口变化不算数 ⇒⇒ ⇒④（`INV-SYNC-7` ✓）
 *
 * **预览还要看基线** ⇒⇒ 它的位置只有在内容对得上时才可信 ⇒⇒ ⇒④（`INV-SYNC-11` ✓）
 * ⇒⇒ **编辑器不看基线** ⇒⇒ 编辑器上的输入任何时候都记进事实 ⇒⇒ ⇒④（`INV-SYNC-17` ✓）
 */
export function admitSync(input: SyncAdmissionInput): SyncAdmission {
  if (input.inputView !== input.view) return {admitted: false, reason: 'not-the-input-view'};
  if (input.view === 'preview' && !input.contentSynced)
    return {admitted: false, reason: 'content-not-synced'};
  return {admitted: true};
}

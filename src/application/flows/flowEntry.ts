import type {FlowOutcome, FlowRunner} from './flowRunner';

/**
 * **入口那条规矩** ✓ ⇒⇒ 丢弃要告警、等太久要问用户 ⇒⇒ ⇒④
 *
 * **它是什么** ⇒⇒ **入口与步骤之间的那一层** ⇒⇒ 步骤是普通函数、入口进盒子 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **这一层只管"结果怎么说"** ⇒⇒ 不管界面长什么样 ⇒⇒ ⇒④（§13.3 ✓）
 *
 * **为什么抽出来** ⇒⇒ 它原来住在 App 的一个 `useCallback` 里 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **那就只能靠端到端碰** ⇒⇒ 而"等太久"那条在网页端碰不到（时限 10 秒 ✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 抽出来 ⇒⇒ 它能被直接调 ⇒⇒ **阈值可以取 0.5 秒** ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../../../docs/design/workbench-model-2026-12-06.md) §11.2、§13.3 ⇒⇒ ⇒④
 */

/**
 * **一次告警要说什么** ✓ ⇒⇒ 界面层照着它渲染 ⇒⇒ ⇒④
 *
 * **为什么在应用层** ⇒⇒ 规矩在应用层 ⇒⇒ 文案跟着规矩走 ⇒⇒ ⇒④
 */
export interface FlowAlertRequest {
  /** **说的是哪一条命令** ✓ ⇒⇒ ⇒④ */
  readonly title: string;
  /** **为什么没做** ✓ ⇒⇒ ⇒④ */
  readonly description: string;
  /** **说的是哪一份** ✓ ⇒⇒ ⇒④ */
  readonly subject: string | undefined;
  /** **继续的那一个按钮** ✓ ⇒⇒ ⇒④ */
  readonly confirmLabel: string;
  /**
   * **算了的那一个按钮** ✓ ⇒⇒ **没有就是纯告知** ✓ ⇒⇒ ⇒④
   *
   * **两种告警** ⇒⇒ 盒子满了 ⇒⇒ 纯告知 ✓；等太久 ⇒⇒ 让用户决定要不要再等 ✓ ⇒⇒ ⇒④
   */
  readonly cancelLabel: string | undefined;
}

/** **告警那个端口** ✓ ⇒⇒ 界面层把它接上 ⇒⇒ ⇒④ */
export interface FlowAlertPort {
  /**
   * **告警一次** ✓ ⇒⇒ 答"要不要继续" ⇒⇒ ⇒④
   *
   * **纯告知时也答** ✓ ⇒⇒ 答的是"知道了" ⇒⇒ ⇒④
   */
  readonly alert: (request: FlowAlertRequest) => Promise<boolean>;
}

/** **一个入口** ✓ ⇒⇒ 跑一条流程、把它这一次的结果说出来 ⇒⇒ ⇒④ */
export type FlowEntry<Q, A> = (name: string, body: () => Promise<void>) => Promise<FlowOutcome>;

/**
 * **装一个入口** ✓ ⇒⇒ 运行器与告警端口是给定的 ⇒⇒ ⇒④
 *
 * **为什么两个都是端口** ⇒⇒ 运行器不解释文案、告警不解释流程 ⇒⇒ ⇒④
 */
export function createFlowEntry<Q, A>(
  runner: FlowRunner<Q, A>,
  alert: FlowAlertPort,
): FlowEntry<Q, A> {
  return async (name, body) => {
    for (;;) {
      const outcome = await runner.run({name, run: body});
      /**
       * **盒子满了 ⇒⇒ 那一条被丢弃** ⇒⇒ **弹窗告诉用户** ⇒⇒ ⇒④
       *
       * **为什么是弹窗不是通知** ⇒⇒ 它是用户下的一个命令 ⇒⇒ 它没做 ⇒⇒ ⇒④
       */
      if (outcome.status === 'dropped') {
        await alert.alert({
          title: name + '没有执行',
          description: '正在进行的操作还没结束。',
          subject: undefined,
          confirmLabel: '知道了',
          cancelLabel: undefined,
        });
        return outcome;
      }
      /**
       * **在盒子里等超时 ⇒⇒ 它被丢弃** ⇒⇒ **让用户决定要不要再等** ⇒⇒ ⇒④
       */
      if (outcome.status === 'timeout') {
        const again = await alert.alert({
          title: name + '没有执行',
          description: '前面的操作还没结束。要不要再等一次？',
          subject: undefined,
          confirmLabel: '再等一次',
          cancelLabel: '算了',
        });
        // **再等一次 ⇒⇒ 重新入盒** ⇒⇒ 重新计时 ⇒⇒ ⇒④
        if (again) continue;
        return outcome;
      }
      return outcome;
    }
  };
}

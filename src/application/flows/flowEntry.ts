import type {FlowOutcome, FlowPorts, FlowRunner} from './flowRunner';

/**
 * **入口那条规矩** ✓ ⇒⇒ 丢弃要告警、等太久要问用户 ⇒⇒⇒④
 *
 * **它是什么** ⇒⇒ **入口与步骤之间的那一层** ⇒⇒ 步骤是普通函数、入口进盒子 ⇒⇒⇒④
 * ⇒⇒ **这一层只管"结果怎么说"** ⇒⇒ 不管界面长什么样 ⇒⇒⇒④（§13.3 ✓）
 *
 * **为什么抽出来** ⇒⇒ 它原来住在 App 的一个 `useCallback` 里 ⇒⇒⇒④
 * ⇒⇒ **那就只能靠端到端碰** ⇒⇒ 而"等太久"那条在网页端碰不到（时限 10 秒 ✓）⇒⇒⇒④
 * ⇒⇒ 抽出来 ⇒⇒ 它能被直接调 ⇒⇒ **阈值可以取 0.5 秒** ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../../../docs/design/workbench-and-document-2026-12-20.md) §11.2、§13.3 ⇒⇒⇒④
 */

/**
 * **一个对话框要说的话** ✓ ⇒⇒ 界面层照着它渲染 ⇒⇒⇒④
 *
 * **告警与提问用同一份形状** ✓ ⇒⇒ 两处一份 ⇒⇒ 副本自己会烂 ⇒⇒⇒④
 *
 * **为什么在应用层** ⇒⇒ 规矩在应用层 ⇒⇒ 文案跟着规矩走 ⇒⇒⇒④
 */
export interface FlowDialogRequest {
  /** **说的是哪一条命令** ✓ ⇒⇒⇒④ */
  readonly title: string;
  /** **为什么没做** ✓ ⇒⇒⇒④ */
  readonly description: string;
  /** **说的是哪一份** ✓ ⇒⇒⇒④ */
  readonly subject: string | undefined;
  /** **继续的那一个按钮** ✓ ⇒⇒⇒④ */
  readonly confirmLabel: string;
  /**
   * **算了的那一个按钮** ✓ ⇒⇒ **没有就是纯告知** ✓ ⇒⇒⇒④
   *
   * **两种告警** ⇒⇒ 盒子满了 ⇒⇒ 纯告知 ✓；等太久 ⇒⇒ 让用户决定要不要再等 ✓ ⇒⇒⇒④
   */
  readonly cancelLabel: string | undefined;
  /**
   * **一道可选的勾选** ✓：删除时的"移入回收站" ✓ ⇒⇒ **没有就是这道题没有选择** ✓。
   *
   * **勾不了的也要给** ✓：灰掉并把原因说在旁边 ✓ ⇒⇒ UI 语义不缺失 ✓
   * （藏起来会让两端长两个样 ⇒⇒ 用户不知道自己在别处能做什么 ✓）。
   */
  readonly checkbox?: ConfirmCheckboxChoice | undefined;
}

/**
 * **一次提问里的一个选择** ✓：问的一方给文案、收答案 ✓ ⇒⇒ 对话框只渲染、不解释 ✓。
 */
export interface ConfirmCheckboxChoice {
  /** **选项说什么** ✓。 */
  readonly label: string;
  /** **为什么勾不了** ✓：给了 ⇒⇒ 灰掉并把原因说在选项旁边 ✓。 */
  readonly disabledReason?: string | undefined;
  /** **勾了还是没勾** ✓：问的那一方收着 ✓ ⇒⇒ 对话框不持有决定 ✓（勾不了就不会被调 ✓）。 */
  readonly onChange?: ((checked: boolean) => void) | undefined;
}

/** **告警那个端口** ✓ ⇒⇒ 界面层把它接上 ⇒⇒⇒④ */
export interface FlowAlertPort {
  /**
   * **告警一次** ✓ ⇒⇒ 答"要不要继续" ⇒⇒⇒④
   *
   * **纯告知时也答** ✓ ⇒⇒ 答的是"知道了" ⇒⇒⇒④
   */
  readonly alert: (request: FlowDialogRequest) => Promise<boolean>;
}

/** **一个入口** ✓ ⇒⇒ 跑一条流程、把它这一次的结果说出来 ⇒⇒⇒④ */
export type FlowEntry<Q, A> = (
  name: string,
  /** **步骤** ✓ ⇒⇒ 要问就问端口 ⇒⇒⇒④ */
  body: (ports: FlowPorts<Q, A>) => Promise<void>,
  /**
   * **它动的是哪一样东西** ✓ ⇒⇒ 同名同目标的两条是同一件事 ⇒⇒⇒④
   *
   * **为什么要有** ⇒⇒ 关两个标签页是同一件事吗 ⇒⇒ 不是 ⇒⇒⇒④
   */
  target?: string | undefined,
) => Promise<FlowOutcome>;

/**
 * **装一个入口** ✓ ⇒⇒ 运行器与告警端口是给定的 ⇒⇒⇒④
 *
 * **为什么两个都是端口** ⇒⇒ 运行器不解释文案、告警不解释流程 ⇒⇒⇒④
 */
export function createFlowEntry<Q, A>(
  runner: FlowRunner<Q, A>,
  alert: FlowAlertPort,
): FlowEntry<Q, A> {
  return async (name, body, target) => {
    for (;;) {
      const outcome = await runner.run({name, target, run: body});
      /**
       * **盒子满了 ⇒⇒ 那一条被丢弃** ⇒⇒ **弹窗告诉用户** ⇒⇒⇒④
       *
       * **为什么是弹窗不是通知** ⇒⇒ 它是用户下的一个命令 ⇒⇒ 它没做 ⇒⇒⇒④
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
       * **在盒子里等超时 ⇒⇒ 它被丢弃** ⇒⇒ **让用户决定要不要再等** ⇒⇒⇒④
       */
      if (outcome.status === 'timeout') {
        const again = await alert.alert({
          title: name + '没有执行',
          description: '前面的操作还没结束。要不要再等一次？',
          subject: undefined,
          confirmLabel: '再等一次',
          cancelLabel: '算了',
        });
        // **再等一次 ⇒⇒ 重新入盒** ⇒⇒ 重新计时 ⇒⇒⇒④
        if (again) continue;
        return outcome;
      }
      return outcome;
    }
  };
}

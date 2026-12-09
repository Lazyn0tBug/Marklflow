/**
 * **流程运行器** ✓ ⇒⇒ 单一命令盒 ⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 流程是**多步操作** ⇒⇒ 只发操作、等端口 ⇒⇒ 不直接改 React 状态 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **命令盒长度为一** ⇒⇒ 用户一次只下一个命令 ⇒⇒ 多余的丢掉 ⇒⇒ ⇒④
 *
 * **什么必须成立** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 同一时刻一条在执行 ⇒⇒ 走完才走下一条 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 所有流程进同一个盒子 ⇒⇒ 盒子里至多一条 ⇒⇒ 其余的**丢弃** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 盒子里那一条有时限 ⇒⇒ 到点还没轮到 ⇒⇒ 丢弃并告警 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 执行中不因超时打断 ⇒⇒ 只记一条诊断 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 流程里不再进盒子 ⇒⇒ 重入即抛错 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §11.2、§13.2 ⇒⇒ ⇒④
 */

/**
 * **时钟** ✓ ⇒⇒ 与 `application/tasks/contracts.ts` 的 `TaskClock` 同形 ⇒⇒ ⇒④
 *
 * **为什么同形** ⇒⇒ 时限的词汇只有一处 ⇒⇒ ⇒④
 */
export interface FlowClock {
  now(): number;
  schedule(delayMs: number, callback: () => void): () => void;
}

/**
 * **流程用的端口** ✓ ⇒⇒ 对话框是其中之一 ⇒⇒ ⇒④
 *
 * **为什么是泛型** ⇒⇒ 运行器不解释对话框的内容 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 问什么、答什么由流程与工作台共同定 ⇒⇒ ⇒④
 */
export interface FlowPorts<Q, A> {
  /** **问一句** ✓ ⇒⇒ 等答案 ⇒⇒ 答案就是端口的返回值 ⇒⇒ ⇒④ */
  readonly ask: (request: Q) => Promise<A>;
}

/**
 * **一条流程** ✓ ⇒⇒ ⇒④
 */
export interface FlowDefinition<Q, A> {
  /** **这条流程是什么** ✓ ⇒⇒ 界面要说得出来 ⇒⇒ ⇒④ */
  readonly name: string;
  /**
   * **它动的是哪一样东西** ✓ ⇒⇒ 同名同目标的两条是同一件事 ⇒⇒ ⇒④
   *
   * **为什么要有** ⇒⇒ 重复按同一个命令 ⇒⇒ 做一次就够 ⇒⇒ ⇒④
   */
  readonly target?: string | undefined;
  /** **跑它** ✓ ⇒⇒ 流程只发操作、等端口 ⇒⇒ ⇒④ */
  readonly run: (ports: FlowPorts<Q, A>) => Promise<void>;
}

/**
 * **一次运行的结果** ✓ ⇒⇒ ⇒④
 *
 * **失败是结果，不是异常** ✓ ⇒⇒ 调用方拿它 ⇒⇒ 不用 try/catch 兜 ⇒⇒ ⇒④
 */
export type FlowOutcome =
  /** 走完了 ✓ ⇒⇒ ⇒④ */
  | {readonly status: 'done'}
  /**
   * **盒子满了被丢弃** ✓ ⇒⇒ 它没有进盒子 ⇒⇒ ⇒④
   *
   * **要告警** ⇒⇒ 界面弹窗告诉用户 ⇒⇒ ⇒④
   */
  | {readonly status: 'dropped'; readonly reason: 'busy'}
  /**
   * **在盒子里等超时被丢弃** ✓ ⇒⇒ 它没有执行 ⇒⇒ ⇒④
   *
   * **要告警** ⇒⇒ 界面弹窗、让用户决定要不要再等 ⇒⇒ ⇒④
   */
  | {readonly status: 'timeout'; readonly reason: 'wait'}
  /**
   * **与正在跑或盒子里的那一条同名同目标** ⇒⇒ 它没有入盒 ⇒⇒ ⇒④
   */
  | {readonly status: 'merged'}
  /** **失败了** ✓ ⇒⇒ 状态仍然一致 ⇒⇒ 盒子继续 ⇒⇒ ⇒④ */
  | {readonly status: 'failed'; readonly error: unknown};

/**
 * **一条诊断** ✓ ⇒⇒ 执行超上限只记它、不中止 ⇒⇒ ⇒④
 */
export interface FlowDiagnostic {
  /** **是哪一条** ✓ ⇒⇒ ⇒④ */
  readonly name: string;
  /** **为什么记它** ✓ ⇒⇒ ⇒④ */
  readonly reason: 'executionLimit';
  /** **超了多久** ✓ ⇒⇒ ⇒④ */
  readonly elapsedMs: number;
}

/**
 * **运行器的状态** ✓ ⇒⇒ ⇒④
 */
export interface FlowState {
  /** **当前在跑的那一条** ✓ ⇒⇒ 没有就是 undefined ⇒⇒ ⇒④ */
  readonly current: string | undefined;
  /**
   * **盒子里那一条** ✓ ⇒⇒ **至多一条** ⇒⇒ ⇒④
   *
   * **为什么不是一组** ⇒⇒ 盒子长度为一 ⇒⇒ ⇒④
   */
  readonly waiting: string | undefined;
}

/**
 * **运行器的出口** ✓ ⇒⇒ ⇒④
 */
export interface FlowRunner<Q, A> {
  /**
   * **跑一条** ✓ ⇒⇒ 返回这次的结果 ⇒⇒ ⇒④
   *
   * **在盒子里的那条** ⇒⇒ 它的结果在**轮到它跑完**之后才回来 ⇒⇒ ⇒④
   */
  run(flow: FlowDefinition<Q, A>): Promise<FlowOutcome>;
  /** **当下的状态** ✓ ⇒⇒ 没变就是同一个对象 ⇒⇒ ⇒④ */
  state(): FlowState;
  /** **订阅变动** ⇒⇒ 返回退订 ⇒⇒ ⇒④ */
  subscribe(listener: () => void): () => void;
}

/**
 * **跑一条时抛的错** ✓ ⇒⇒ 流程里再进盒子 ⇒⇒ 抛这个 ⇒⇒ ⇒④
 *
 * **为什么是抛错而不是结果** ⇒⇒ 那是**用错了**，不是"这次没成" ⇒⇒ ⇒④
 */
export class FlowReentryError extends Error {
  constructor(name: string) {
    super('流程里不能再进命令盒：' + name);
    this.name = 'FlowReentryError';
  }
}

/** **盒子里的时限** ✓ ⇒⇒ 十秒 ⇒⇒ ⇒④ */
export const FLOW_WAIT_LIMIT_MS = 10000;
/** **执行上限** ✓ ⇒⇒ 执行超了只记诊断、不中止 ⇒⇒ ⇒④ */
export const FLOW_EXECUTION_LIMIT_MS = 300000;

interface BoxedFlow<Q, A> {
  readonly flow: FlowDefinition<Q, A>;
  readonly settle: (outcome: FlowOutcome) => void;
  /** **在盒子里那段的计时** ✓ ⇒⇒ 到点还没轮到就丢弃 ⇒⇒ ⇒④ */
  readonly cancelTimer: () => void;
}

export interface FlowRunnerOptions {
  readonly clock?: FlowClock;
  readonly waitLimitMs?: number;
  readonly executionLimitMs?: number;
  readonly onDiagnostic?: (diagnostic: FlowDiagnostic) => void;
}

/** **默认时钟** ✓ ⇒⇒ 真时钟 ⇒⇒ ⇒④ */
const realClock: FlowClock = {
  now: () => Date.now(),
  schedule: (delayMs, callback) => {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

/**
 * **造一个运行器** ✓ ⇒⇒ 同一时刻只有一条在跑 ⇒⇒ ⇒④
 *
 * **端口是给定的** ✓ ⇒⇒ 同一时刻只有一条在跑 ⇒⇒ ⇒④
 */
export function createFlowRunner<Q, A>(
  ports: FlowPorts<Q, A>,
  options: FlowRunnerOptions = {},
): FlowRunner<Q, A> {
  const clock = options.clock ?? realClock;
  const waitLimitMs = options.waitLimitMs ?? FLOW_WAIT_LIMIT_MS;
  const executionLimitMs = options.executionLimitMs ?? FLOW_EXECUTION_LIMIT_MS;
  const onDiagnostic = options.onDiagnostic;

  const listeners = new Set<() => void>();
  /** **盒子里那一条** ✓ ⇒⇒ 至多一条 ⇒⇒ ⇒④ */
  let boxed: BoxedFlow<Q, A> | undefined;
  /** **正在跑的那一条** ✓ ⇒⇒ ⇒④ */
  let running: BoxedFlow<Q, A> | undefined;
  let snapshot: FlowState = {current: undefined, waiting: undefined};
  /**
   * **正在跑的那一条的同步调用栈** ✓ ⇒⇒ 重入检测靠它 ⇒⇒ ⇒④
   *
   * **为什么只看同步那一段** ⇒⇒ 外面点按钮时也会"有流程在跑" ⇒⇒
   * ⇒⇒ 那一条要**进盒子**（`INV-WB-14` ✓）⇒⇒ 只有流程自己调通道才是重入 ⇒⇒ ⇒④
   */
  let insideFlowCall = false;

  /** **变了才说** ✓ ⇒⇒ 订阅者按快照判断要不要重画 ⇒⇒ ⇒④ */
  const publish = () => {
    const next: FlowState = {
      current: running?.flow.name,
      waiting: boxed?.flow.name,
    };
    if (next.current === snapshot.current && next.waiting === snapshot.waiting) return;
    snapshot = next;
    for (const listener of [...listeners]) listener();
  };

  /**
   * **同一条的键** ✓ ⇒⇒ 同名同目标就是同一件事 ⇒⇒ ⇒④
   *
   * **没给目标就只比名字** ⇒⇒ ⇒④
   */
  const keyOf = (flow: FlowDefinition<Q, A>) => flow.name + '' + (flow.target ?? '');

  /** **执行中的一条** ✓ ⇒⇒ ⇒④ */
  const execute = (entry: BoxedFlow<Q, A>) => {
    const startedAt = clock.now();
    /** **等对话框的那些时间不算在执行上限里** ⇒⇒ ⇒④ */
    let dialogMs = 0;
    const wrapped: FlowPorts<Q, A> = {
      ask: async (request) => {
        const before = clock.now();
        try {
          return await ports.ask(request);
        } finally {
          dialogMs += clock.now() - before;
        }
      },
    };
    /**
     * **同步那一段跑在"流程里"这个标记下** ⇒⇒ ⇒④
     *
     * **流程里调通道 ⇒⇒ 抛错** ⇒⇒ 不会排在自己后面等自己 ⇒⇒ ⇒④
     */
    let promise: Promise<void>;
    insideFlowCall = true;
    try {
      promise = entry.flow.run(wrapped);
    } finally {
      insideFlowCall = false;
    }
    void promise.then(
      () => {
        const elapsed = clock.now() - startedAt - dialogMs;
        if (elapsed > executionLimitMs)
          onDiagnostic?.({name: entry.flow.name, reason: 'executionLimit', elapsedMs: elapsed});
        finish(entry, {status: 'done'});
      },
      (error: unknown) => {
        finish(entry, {status: 'failed', error});
      },
    );
  };

  /**
   * **一条走完了** ✓ ⇒⇒ 状态先落定、结果再回去 ⇒⇒ ⇒④
   *
   * **为什么先落定** ⇒⇒ 调用方拿到结果时看到的已经是"没有在跑的" ⇒⇒ ⇒④
   */
  const finish = (entry: BoxedFlow<Q, A>, outcome: FlowOutcome) => {
    running = undefined;
    const next = boxed;
    boxed = undefined;
    if (next) running = next;
    publish();
    entry.settle(outcome);
    if (next) execute(next);
  };

  return {
    run(flow) {
      /**
       * **流程里再进通道** ⇒⇒ 抛错 ⇒⇒ ⇒④（`INV-WB-15` ✓）
       *
       * **为什么不能进盒子** ⇒⇒ 它会排在自己后面等自己 ⇒⇒ 死锁 ⇒⇒ ⇒④
       *
       * **外面点按钮撞上了正在跑的 ⇒⇒ 那要进盒子** ⇒⇒ 不是重入 ⇒⇒ ⇒④
       */
      if (insideFlowCall) throw new FlowReentryError(flow.name);

      const key = keyOf(flow);
      /**
       * **同一件事不做两遍** ⇒⇒ 正在跑的或盒子里的那一条同名同目标 ⇒⇒ 这一条不入盒 ⇒⇒ ⇒④
       */
      if (running && keyOf(running.flow) === key)
        return Promise.resolve<FlowOutcome>({status: 'merged'});
      if (boxed && keyOf(boxed.flow) === key)
        return Promise.resolve<FlowOutcome>({status: 'merged'});

      /**
       * **没人在跑 ⇒⇒ 立刻开跑** ⇒⇒ ⇒④
       */
      if (!running)
        return new Promise<FlowOutcome>((resolve) => {
          const entry: BoxedFlow<Q, A> = {flow, settle: resolve, cancelTimer: () => {}};
          running = entry;
          publish();
          execute(entry);
        });

      /**
       * **盒子里已经有了一条 ⇒⇒ 这一条丢掉** ⇒⇒ ⇒④
       *
       * **要告警** ⇒⇒ 界面弹窗告诉用户 ⇒⇒ ⇒④
       */
      if (boxed) return Promise.resolve<FlowOutcome>({status: 'dropped', reason: 'busy'});

      /**
       * **进盒子** ⇒⇒ 盒子里的那一条有时限 ⇒⇒ ⇒④
       */
      return new Promise<FlowOutcome>((resolve) => {
        const cancelTimer = clock.schedule(waitLimitMs, () => {
          if (boxed?.settle !== resolve) return;
          boxed = undefined;
          publish();
          resolve({status: 'timeout', reason: 'wait'});
        });
        boxed = {flow, settle: resolve, cancelTimer};
        publish();
      });
    },
    state: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

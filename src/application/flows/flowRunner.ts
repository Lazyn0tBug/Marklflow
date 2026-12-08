/**
 * **流程运行器** ✓ ⇒⇒ 同一时刻一条流程 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §11 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 那是设计点 B 的后半（前半是布局，§10）⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 流程是**多步操作** ⇒⇒ 只发操作、等端口 ⇒⇒ 不直接改 React 状态 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 运行器只管**编排** ⇒⇒ 它不持有业务状态 ⇒⇒ ⇒④
 *
 * **什么必须成立** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 同一时刻一条在跑 ⇒⇒ 走完才走下一条 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 用户发起的被拒、程序发起的排队 ⇒⇒ ⇒④（D2）
 * ⇒⇒ ⇒⇒ 走完（成或败）之后状态一致 ⇒⇒ 没有在跑的、队列继续 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 对话框的词表 ⇒⇒ 运行器不解释 ⇒⇒ 只把"问"递出去、把"答案"递回来 ⇒⇒ ⇒④
 */

/** **谁发起的** ✓ ⇒⇒ ⇒④ */
export type FlowOrigin = 'user' | 'program';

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

/** **一条流程** ✓ ⇒⇒ ⇒④ */
export interface FlowDefinition<Q, A> {
  /** **这条流程是什么** ✓ ⇒⇒ 界面要说得出来 ⇒⇒ ⇒④ */
  readonly name: string;
  /** **谁发起的** ✓ ⇒⇒ ⇒④ */
  readonly origin: FlowOrigin;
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
   * **被拒** ✓ ⇒⇒ 用户发起的撞上了正在跑的那条 ⇒⇒ ⇒④
   *
   * **不进队列** ✓ ⇒⇒ 队列里只有程序发起的 ⇒⇒ ⇒④
   */
  | {readonly status: 'rejected'; readonly reason: 'busy'}
  /** **失败了** ✓ ⇒⇒ 状态仍然一致 ⇒⇒ 队列继续 ⇒⇒ ⇒④ */
  | {readonly status: 'failed'; readonly error: unknown};

/** **运行器的状态** ✓ ⇒⇒ ⇒④ */
export interface FlowState {
  /** **当前在跑的那一条** ✓ ⇒⇒ 没有就是 undefined ⇒⇒ ⇒④ */
  readonly current: string | undefined;
  /** **排队的那些** ✓ ⇒⇒ 按到达顺序 ⇒⇒ ⇒④ */
  readonly queued: readonly string[];
}

/** **运行器的出口** ✓ ⇒⇒ ⇒④ */
export interface FlowRunner<Q, A> {
  /**
   * **跑一条** ✓ ⇒⇒ 返回这次的结果 ⇒⇒ ⇒④
   *
   * **排队的那条** ⇒⇒ 它的结果在**轮到它跑完**之后才回来 ⇒⇒ ⇒④
   */
  run(flow: FlowDefinition<Q, A>): Promise<FlowOutcome>;
  /** **当下的状态** ✓ ⇒⇒ 没变就是同一个对象 ⇒⇒ ⇒④ */
  state(): FlowState;
  /** **订阅变动** ⇒⇒ 返回退订 ⇒⇒ ⇒④ */
  subscribe(listener: () => void): () => void;
}

interface QueuedFlow<Q, A> {
  readonly flow: FlowDefinition<Q, A>;
  readonly settle: (outcome: FlowOutcome) => void;
}

/**
 * **造一个运行器** ✓ ⇒⇒ ⇒④
 *
 * **端口是给定的** ✓ ⇒⇒ 同一时刻只有一条在跑 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **对话框词表变了就是另一个运行器** ⇒⇒ 那一层的封闭由工作台保证 ⇒⇒ ⇒④
 */
export function createFlowRunner<Q, A>(ports: FlowPorts<Q, A>): FlowRunner<Q, A> {
  const listeners = new Set<() => void>();
  const queue: QueuedFlow<Q, A>[] = [];
  let running: string | undefined;
  let snapshot: FlowState = {current: undefined, queued: []};

  /**
   * **状态变了才说** ✓ ⇒⇒ 快照没变就是同一个对象 ⇒⇒ ⇒④
   *
   * **为什么比对** ⇒⇒ 订阅者按快照判断要不要重画 ⇒⇒ ⇒④
   */
  const publish = () => {
    const next: FlowState = {
      current: running,
      queued: queue.map((entry) => entry.flow.name),
    };
    if (
      next.current === snapshot.current &&
      next.queued.length === snapshot.queued.length &&
      next.queued.every((name, index) => name === snapshot.queued[index])
    )
      return;
    snapshot = next;
    for (const listener of [...listeners]) listener();
  };

  /** **跑一条排队的** ✓ ⇒⇒ ⇒④ */
  const execute = (entry: QueuedFlow<Q, A>) => {
    void entry.flow.run(ports).then(
      () => {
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
  const finish = (entry: QueuedFlow<Q, A>, outcome: FlowOutcome) => {
    running = undefined;
    const next = queue.shift();
    if (next) running = next.flow.name;
    publish();
    entry.settle(outcome);
    if (next) execute(next);
  };

  return {
    run(flow) {
      /**
       * **用户发起的撞上了正在跑的那条 ⇒⇒ 拒绝** ⇒⇒ ⇒④（D2）
       *
       * **为什么拒而不是排队** ⇒⇒ 用户正在操作 ⇒⇒ 不该被悄悄插队 ⇒⇒ ⇒④
       * ⇒⇒ ⇒⇒ 队列里只有程序发起的 ⇒⇒ ⇒④
       */
      if (running !== undefined && flow.origin === 'user')
        return Promise.resolve<FlowOutcome>({status: 'rejected', reason: 'busy'});
      return new Promise<FlowOutcome>((resolve) => {
        queue.push({flow, settle: resolve});
        publish();
        /**
         * **没人在跑就立刻开跑** ⇒⇒ ⇒④
         *
         * **有在跑的 ⇒⇒ 排队** ⇒⇒ 前面那条走完它接着走 ⇒⇒ ⇒④
         */
        if (running === undefined) {
          const next = queue.shift();
          if (next) {
            running = next.flow.name;
            publish();
            execute(next);
          }
        }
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

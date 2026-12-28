// @vitest-environment node
import {it, expect} from 'vitest';
import {
  createFlowRunner,
  FlowReentryError,
  type FlowClock,
  type FlowDefinition,
  type FlowDiagnostic,
  type FlowPorts,
} from '../../src/application/flows/flowRunner';

/**
 * **流程运行器** ✓ ⇒⇒ 单一命令盒（长度为一）⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-and-document-2026-12-20.md) §11.2、§13.2 ⇒⇒⇒④
 *
 * **判别力** ⇒⇒ 每条规则都有一条例外 ⇒⇒ 改回去就红 ⇒⇒⇒④
 */

/** **一个可控的时钟** ✓ ⇒⇒ "到点"由用例说 ⇒⇒⇒④ */
function fakeClock() {
  let now = 0;
  const timers = new Map<number, {at: number; callback: () => void}>();
  let next = 1;
  const clock: FlowClock = {
    now: () => now,
    schedule: (delayMs, callback) => {
      const id = next++;
      timers.set(id, {at: now + delayMs, callback});
      return () => timers.delete(id);
    },
  };
  return {
    clock,
    advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.at > now) continue;
        timers.delete(id);
        timer.callback();
      }
    },
    /** **还挂着几个定时器** ✓ ⇒⇒ 用例据此核"计时器清了没有" ⇒⇒⇒④ */
    pending: () => timers.size,
  };
}

interface Question {
  readonly text: string;
}
type Answer = 'ok' | 'cancelled';

/** **一个可控的对话框端口** ✓ ⇒⇒ 什么时候答由用例说 ⇒⇒⇒④ */
function fakeDialog() {
  const asked: Question[] = [];
  let answer: ((value: Answer) => void) | undefined;
  const ports: FlowPorts<Question, Answer> = {
    ask: (request) =>
      new Promise<Answer>((resolve) => {
        asked.push(request);
        answer = resolve;
      }),
  };
  return {
    ports,
    asked,
    answer: (value: Answer) => {
      const settle = answer;
      answer = undefined;
      settle?.(value);
    },
  };
}

/** **一条流程** ✓ ⇒⇒ 跑它做什么由用例说 ⇒⇒⇒④ */
function flow(
  name: string,
  body: (ports: FlowPorts<Question, Answer>) => Promise<void>,
  target?: string,
): FlowDefinition<Question, Answer> {
  return {name, target, run: body};
}

it('INV-BOX-1 同一时刻一条：盒子里的那条等第一条走完才跑', async () => {
  const dialog = fakeDialog();
  const {clock} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock});
  const order: string[] = [];
  const first = runner.run(
    flow('导入', async (ports) => {
      order.push('import:start');
      await ports.ask({text: '导入？'});
      order.push('import:end');
    }),
  );
  const second = runner.run(
    flow('写回', async () => {
      order.push('write:start');
      order.push('write:end');
    }),
  );
  expect(order).toEqual(['import:start']);
  expect(runner.state().current).toBe('导入');
  // **盒子里至多一条** ⇒⇒⇒④
  expect(runner.state().waiting).toBe('写回');
  dialog.answer('ok');
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(order).toEqual(['import:start', 'import:end', 'write:start', 'write:end']);
  await expect(first).resolves.toEqual({status: 'done'});
  await expect(second).resolves.toEqual({status: 'done'});
  expect(runner.state()).toEqual({current: undefined, waiting: undefined});
});

it('INV-BOX-2 盒子满了：新来的那一条被丢弃，盒子里的那条不动', async () => {
  const dialog = fakeDialog();
  const {clock} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock});
  const started: string[] = [];
  const running = runner.run(
    flow('导入', async (ports) => {
      started.push('导入');
      await ports.ask({text: '导入？'});
    }),
  );
  const boxed = runner.run(
    flow('另存为', async () => {
      started.push('另存为');
    }),
  );
  // **再来一条 ⇒⇒ 盒子满了 ⇒⇒ 它被丢弃** ⇒⇒⇒④
  const dropped = runner.run(
    flow('保存', async () => {
      started.push('保存');
    }),
  );
  await expect(dropped).resolves.toEqual({status: 'dropped', reason: 'busy'});
  // **盒子里还是那一条** ⇒⇒⇒④
  expect(runner.state().waiting).toBe('另存为');
  dialog.answer('ok');
  await running;
  await boxed;
  expect(started).toEqual(['导入', '另存为']);
});

it('INV-BOX-4 盒子里等超时的：丢弃', async () => {
  const dialog = fakeDialog();
  const {clock, advance} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock, waitLimitMs: 10000});
  const started: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  /**
   * **它自己在跑、没问任何人** ⇒⇒ 那就是用户干等 ⇒⇒ 时限该走 ⇒⇒⇒④
   */
  const running = runner.run(
    flow('导入', async () => {
      started.push('导入');
      await gate;
    }),
  );
  const waiting = runner.run(
    flow('另存为', async () => {
      started.push('另存为');
    }),
  );
  // **到点还没轮到 ⇒⇒ 丢弃** ⇒⇒⇒④
  advance(10000);
  await expect(waiting).resolves.toEqual({status: 'timeout', reason: 'wait'});
  expect(started).toEqual(['导入']);
  expect(runner.state().waiting).toBeUndefined();
  release();
  await running;
});

/**
 * **盒子里那一条的时限** ✓ ⇒⇒ 量的是"用户干等"的那段 ⇒⇒⇒④
 *
 * **为什么问用户的时间不算** ⇒⇒ 用户在想答案时不是干等 ⇒⇒ 那段时间不该算进他的等待 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 与执行上限的口径一致** ⇒⇒ 等对话框的时间在那里已经不算了 ⇒⇒⇒④
 */
it('前面那条在问用户 ⇒⇒ 盒子里那一条的等待暂停 ⇒⇒ 问完了续上', async () => {
  const dialog = fakeDialog();
  const {clock, advance} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock, waitLimitMs: 10000});
  const started: string[] = [];
  // **第一条开始问用户** ⇒⇒⇒④
  const running = runner.run(
    flow('导入', async (ports) => {
      started.push('导入');
      await ports.ask({text: '导入？'});
    }),
  );
  await Promise.resolve();
  expect(dialog.asked).toHaveLength(1);
  // **这时用户才按下第二条** ⇒⇒ 它进盒子 ⇒⇒⇒④
  const waiting = runner.run(
    flow('另存为', async () => {
      started.push('另存为');
    }),
  );
  // **问用户期间走了 30 秒** ⇒⇒ 那不是用户干等 ⇒⇒⇒④
  advance(30000);
  // **还没超时** ⇒⇒ 计时暂停了 ⇒⇒⇒④
  expect(runner.state().waiting).toBe('另存为');
  // **用户答了 ⇒⇒ 前面那条走完 ⇒⇒ 轮到后面那条** ⇒⇒⇒④
  dialog.answer('ok');
  await running;
  await waiting;
  expect(started).toEqual(['导入', '另存为']);
});

it('INV-BOX-5 一条流程问两次 ⇒⇒ 用户还在想第二问 ⇒⇒ 后面那一条的等待不该续上', async () => {
  const {clock, advance} = fakeClock();
  /** **能问两次的对话框** ⇒⇒ 两次各一次 ⇒⇒⇒④ */
  const asked: string[] = [];
  let answerFirst: ((value: Answer) => void) | undefined;
  let answerSecond: ((value: Answer) => void) | undefined;
  const runner = createFlowRunner<Question, Answer>(
    {
      ask: (request) =>
        new Promise<Answer>((resolve) => {
          asked.push(request.text);
          if (asked.length === 1) answerFirst = resolve;
          else answerSecond = resolve;
        }),
    },
    {clock, waitLimitMs: 10000},
  );
  const started: string[] = [];
  /** **第一条流程问两次** ⇒⇒⇒④ */
  const running = runner.run(
    flow('导入', async (ports) => {
      started.push('导入');
      await ports.ask({text: '第一问'});
      await ports.ask({text: '第二问'});
    }),
  );
  await Promise.resolve();
  expect(asked).toEqual(['第一问']);
  // **这时用户按下第二条** ⇒⇒ 它进盒子 ⇒⇒ 那时前面正在问 ⇒⇒⇒④
  const waiting = runner.run(
    flow('另存为', async () => {
      started.push('另存为');
    }),
  );
  await Promise.resolve();
  expect(runner.state().waiting).toBe('另存为');
  // **第一问答了 ⇒⇒ 流程进了第二问 ⇒⇒ 用户还在想答案 ⇒⇒⇒④
  answerFirst?.('ok');
  await Promise.resolve();
  await Promise.resolve();
  expect(asked).toEqual(['第一问', '第二问']);
  // **⇒⇒ 计时不该在这里续上** ⇒⇒ 用户还在第二问里 ⇒⇒⇒④
  advance(30000);
  expect(runner.state().waiting).toBe('另存为');
  // **第二问答了 ⇒⇒ 前面那条走完 ⇒⇒ 轮到后面那条** ⇒⇒⇒④
  answerSecond?.('ok');
  await running;
  await waiting;
  expect(started).toEqual(['导入', '另存为']);
});

it('INV-BOX-4/INV-BOX-5 问完了、前面那条还在跑 ⇒⇒ 后面那一条的等待续上 ⇒⇒ 到点仍会超时', async () => {
  const dialog = fakeDialog();
  const {clock, advance} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock, waitLimitMs: 10000});
  const started: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  /** **第一条问完用户之后还要再跑一会儿** ⇒⇒⇒④ */
  const running = runner.run(
    flow('导入', async (ports) => {
      started.push('导入');
      await ports.ask({text: '导入？'});
      await gate;
    }),
  );
  await Promise.resolve();
  const waiting = runner.run(
    flow('另存为', async () => {
      started.push('另存为');
    }),
  );
  // **问用户期间走了 30 秒** ⇒⇒ 那是他在想答案、不算干等 ⇒⇒⇒④
  advance(30000);
  expect(runner.state().waiting).toBe('另存为');
  // **用户答了 ⇒⇒ 前面那条还在跑 ⇒⇒ 计时从刚才剩下的那段继续走** ⇒⇒⇒④
  dialog.answer('ok');
  await Promise.resolve();
  // **再走满 10 秒 ⇒⇒ 这次是真的干等 ⇒⇒ 超时** ⇒⇒⇒④
  advance(10000);
  await expect(waiting).resolves.toEqual({status: 'timeout', reason: 'wait'});
  expect(started).toEqual(['导入']);
  release();
  await running;
});

it('轮到它的时候计时器已清 ⇒⇒ 假时钟里不留挂着的定时器', async () => {
  const dialog = fakeDialog();
  const {clock, advance, pending} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock, waitLimitMs: 10000});
  const running = runner.run(flow('导入', async () => {}));
  const waiting = runner.run(flow('另存为', async () => {}));
  await running;
  await waiting;
  // **它已经在跑 ⇒⇒ 那个到点的回调不该还挂着** ⇒⇒⇒④
  expect(pending()).toBe(0);
  // **再走 10 秒 ⇒⇒ 什么也不该发生** ⇒⇒⇒④
  advance(10000);
  expect(runner.state().current).toBeUndefined();
});

it('INV-BOX-7 流程里再进通道：抛错', async () => {
  const dialog = fakeDialog();
  const {clock} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock});
  let thrown: unknown;
  await runner.run(
    flow('关闭', async () => {
      try {
        await runner.run(flow('写回', async () => {}));
      } catch (error) {
        thrown = error;
      }
    }),
  );
  expect(thrown).toBeInstanceOf(FlowReentryError);
});

it('INV-BOX-3 同名同目标：合并成一条，不入盒', async () => {
  const dialog = fakeDialog();
  const {clock} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock});
  const started: string[] = [];
  const running = runner.run(
    flow(
      '关闭',
      async (ports) => {
        started.push('关闭:1');
        await ports.ask({text: '关闭？'});
      },
      'doc-1',
    ),
  );
  const same = runner.run(
    flow(
      '关闭',
      async () => {
        started.push('关闭:2');
      },
      'doc-1',
    ),
  );
  await expect(same).resolves.toEqual({status: 'merged'});
  // **不同的目标不算同一件事** ⇒⇒⇒④
  const other = runner.run(
    flow(
      '关闭',
      async () => {
        started.push('关闭:3');
      },
      'doc-2',
    ),
  );
  expect(runner.state().waiting).toBe('关闭');
  dialog.answer('ok');
  await running;
  await other;
  expect(started).toEqual(['关闭:1', '关闭:3']);
});

it('INV-BOX-3 盒子里那一条同名同目标：合并，不占位', async () => {
  const dialog = fakeDialog();
  const {clock} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock});
  const started: string[] = [];
  const running = runner.run(
    flow('导入', async (ports) => {
      started.push('导入');
      await ports.ask({text: '导入？'});
    }),
  );
  runner.run(
    flow(
      '关闭',
      async () => {
        started.push('关闭:1');
      },
      'doc-1',
    ),
  );
  const same = runner.run(
    flow(
      '关闭',
      async () => {
        started.push('关闭:2');
      },
      'doc-1',
    ),
  );
  await expect(same).resolves.toEqual({status: 'merged'});
  dialog.answer('ok');
  await running;
});

it('INV-BOX-6 执行超上限：只记诊断，不中止', async () => {
  const dialog = fakeDialog();
  const {clock, advance} = fakeClock();
  const diagnostics: FlowDiagnostic[] = [];
  const runner = createFlowRunner(dialog.ports, {
    clock,
    executionLimitMs: 1000,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
  });
  const running = runner.run(
    flow('写回', async () => {
      advance(2000);
    }),
  );
  await expect(running).resolves.toEqual({status: 'done'});
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0]?.reason).toBe('executionLimit');
});

it('INV-BOX-5/INV-BOX-6 等对话框的时间不算在执行上限里', async () => {
  const dialog = fakeDialog();
  const {clock, advance} = fakeClock();
  const diagnostics: FlowDiagnostic[] = [];
  const runner = createFlowRunner(dialog.ports, {
    clock,
    executionLimitMs: 1000,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
  });
  const running = runner.run(
    flow('另存为', async (ports) => {
      await ports.ask({text: '选目标'});
      // **真正干活只用了 500ms** ⇒⇒ 对话框开着的那 5000ms 不算 ⇒⇒⇒④
      advance(500);
    }),
  );
  // **对话框开着的那段时间不算** ⇒⇒ 没有诊断 ⇒⇒⇒④
  advance(5000);
  dialog.answer('ok');
  await running;
  expect(diagnostics).toEqual([]);
});

it('流程失败：失败是结果，状态照样一致，盒子继续', async () => {
  const dialog = fakeDialog();
  const {clock} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock});
  const order: string[] = [];
  const failing = runner.run(
    flow('导入', async () => {
      order.push('import');
      throw new Error('读不了文件');
    }),
  );
  const boxed = runner.run(
    flow('写回', async () => {
      order.push('write');
    }),
  );
  const outcome = await failing;
  expect(outcome.status).toBe('failed');
  expect(outcome.status === 'failed' && (outcome.error as Error).message).toBe('读不了文件');
  await boxed;
  expect(order).toEqual(['import', 'write']);
  expect(runner.state()).toEqual({current: undefined, waiting: undefined});
});

it('订阅：状态变了才说，快照没变就是同一个对象', async () => {
  const dialog = fakeDialog();
  const {clock} = fakeClock();
  const runner = createFlowRunner(dialog.ports, {clock});
  const seen: number[] = [];
  runner.subscribe(() => seen.push(seen.length));
  const before = runner.state();
  expect(runner.state()).toBe(before);
  const running = runner.run(
    flow('导入', async (ports) => {
      await ports.ask({text: '导入？'});
    }),
  );
  expect(runner.state().current).toBe('导入');
  expect(seen.length).toBeGreaterThan(0);
  dialog.answer('ok');
  await running;
  expect(runner.state().current).toBeUndefined();
});

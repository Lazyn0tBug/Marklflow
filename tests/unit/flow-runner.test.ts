// @vitest-environment node
import {it, expect, vi} from 'vitest';
import {
  createFlowRunner,
  type FlowDefinition,
  type FlowPorts,
} from '../../src/application/flows/flowRunner';

/**
 * **流程运行器** ✓ ⇒⇒ 纯模块 ⇒⇒ 直接调 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §11 ⇒⇒ ⇒④
 *
 * **判别力** ⇒⇒ 每条规则都有一条例外 ⇒⇒ 改回去就红 ⇒⇒ ⇒④
 */

/** **一次提问与它的答案** ✓ ⇒⇒ 假端口自己定形状 ⇒⇒ ⇒④ */
interface Question {
  readonly text: string;
}
type Answer = 'ok' | 'cancelled';

/** **一个可控的对话框端口** ✓ ⇒⇒ 什么时候答由用例说 ⇒⇒ ⇒④ */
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

/** **一条流程** ✓ ⇒⇒ 跑它做什么由用例说 ⇒⇒ ⇒④ */
function flow(
  name: string,
  origin: 'user' | 'program',
  body: (ports: FlowPorts<Question, Answer>) => Promise<void>,
): FlowDefinition<Question, Answer> {
  return {name, origin, run: body};
}

it('同一时刻一条：第二条等第一条走完才跑', async () => {
  const dialog = fakeDialog();
  const runner = createFlowRunner(dialog.ports);
  const order: string[] = [];
  const first = runner.run(
    flow('导入', 'user', async () => {
      order.push('import:start');
      await dialog.ports.ask({text: '导入？'});
      order.push('import:end');
    }),
  );
  const second = runner.run(
    flow('写回', 'program', async () => {
      order.push('write:start');
      order.push('write:end');
    }),
  );
  expect(order).toEqual(['import:start']);
  // **在跑的是第一条** ⇒⇒ 排队的是第二条 ⇒⇒ ⇒④
  expect(runner.state().current).toBe('导入');
  expect(runner.state().queued).toEqual(['写回']);
  dialog.answer('ok');
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(order).toEqual(['import:start', 'import:end', 'write:start', 'write:end']);
  await expect(first).resolves.toEqual({status: 'done'});
  await expect(second).resolves.toEqual({status: 'done'});
  // **都走完了 ⇒⇒ 没有在跑的、队列空** ⇒⇒ ⇒④
  expect(runner.state()).toEqual({current: undefined, queued: []});
});

it('用户发起的撞上了正在跑的：拒绝，不排队', async () => {
  const dialog = fakeDialog();
  const runner = createFlowRunner(dialog.ports);
  const started: string[] = [];
  const running = runner.run(
    flow('导入', 'user', async () => {
      started.push('导入');
      await dialog.ports.ask({text: '导入？'});
    }),
  );
  const rejected = runner.run(
    flow('再导入', 'user', async () => {
      started.push('再导入');
    }),
  );
  await expect(rejected).resolves.toEqual({status: 'rejected', reason: 'busy'});
  // **被拒的那条没跑** ⇒⇒ ⇒④
  expect(started).toEqual(['导入']);
  // **队列里只有程序发起的** ⇒⇒ 被拒的不进 ⇒⇒ ⇒④
  expect(runner.state().queued).toEqual([]);
  dialog.answer('ok');
  await running;
});

it('程序发起的撞上了正在跑的：排队，前一条走完它接着跑', async () => {
  const dialog = fakeDialog();
  const runner = createFlowRunner(dialog.ports);
  const order: string[] = [];
  const running = runner.run(
    flow('导入', 'user', async () => {
      order.push('import:start');
      await dialog.ports.ask({text: '导入？'});
      order.push('import:end');
    }),
  );
  const queued = runner.run(
    flow('自动存草稿', 'program', async () => {
      order.push('draft');
    }),
  );
  expect(runner.state().queued).toEqual(['自动存草稿']);
  // **排队的那条还没跑** ⇒⇒ ⇒④
  expect(order).toEqual(['import:start']);
  dialog.answer('ok');
  await running;
  await queued;
  expect(order).toEqual(['import:start', 'import:end', 'draft']);
  expect(runner.state()).toEqual({current: undefined, queued: []});
});

it('对话框中途取消：流程拿到"取消"这个答案，状态照样一致', async () => {
  const dialog = fakeDialog();
  const runner = createFlowRunner(dialog.ports);
  const seen: Answer[] = [];
  const running = runner.run(
    flow('写回', 'user', async (ports) => {
      seen.push(await ports.ask({text: '覆盖？'}));
    }),
  );
  dialog.answer('cancelled');
  await running;
  // **取消是答案，不是异常** ⇒⇒ ⇒④
  expect(seen).toEqual(['cancelled']);
  await expect(running).resolves.toEqual({status: 'done'});
  // **状态一致** ⇒⇒ ⇒④
  expect(runner.state()).toEqual({current: undefined, queued: []});
});

it('流程失败：失败是结果，状态照样一致，队列继续', async () => {
  const dialog = fakeDialog();
  const runner = createFlowRunner(dialog.ports);
  const order: string[] = [];
  const failing = runner.run(
    flow('导入', 'user', async () => {
      order.push('import');
      throw new Error('读不了文件');
    }),
  );
  const queued = runner.run(
    flow('自动存草稿', 'program', async () => {
      order.push('draft');
    }),
  );
  const outcome = await failing;
  // **失败是结果，不是异常** ⇒⇒ ⇒④
  expect(outcome.status).toBe('failed');
  expect(outcome.status === 'failed' && (outcome.error as Error).message).toBe('读不了文件');
  await queued;
  // **队列继续** ⇒⇒ ⇒④
  expect(order).toEqual(['import', 'draft']);
  expect(runner.state()).toEqual({current: undefined, queued: []});
});

it('订阅：状态变了才说，快照没变就是同一个对象', async () => {
  const dialog = fakeDialog();
  const runner = createFlowRunner(dialog.ports);
  const seen: number[] = [];
  runner.subscribe(() => seen.push(seen.length));
  const before = runner.state();
  expect(runner.state()).toBe(before);
  const running = runner.run(
    flow('导入', 'user', async () => {
      await dialog.ports.ask({text: '导入？'});
    }),
  );
  expect(runner.state().current).toBe('导入');
  expect(seen.length).toBeGreaterThan(0);
  dialog.answer('ok');
  await running;
  expect(runner.state().current).toBeUndefined();
});

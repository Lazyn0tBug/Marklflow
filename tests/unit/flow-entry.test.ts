// @vitest-environment node
import {it, expect, vi} from 'vitest';
import {createFlowRunner, type FlowPorts} from '../../src/application/flows/flowRunner';
import {createFlowEntry, type FlowDialogRequest} from '../../src/application/flows/flowEntry';

/**
 * **入口那条规矩** ✓ ⇒⇒ 丢弃要告警、等太久要问用户 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §11.2、§13.3 ⇒⇒ ⇒④
 *
 * **阈值取半秒** ✓ ⇒⇒ 真等、不靠假时钟 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **为什么不是十秒** ⇒⇒ 十秒是给用户的那一份 ⇒⇒ 测试不必跟着它慢 ⇒⇒ ⇒④
 */

/** **盒子里那一条的时限** ✓ ⇒⇒ 半秒 ⇒⇒ ⇒④ */
const WAIT_LIMIT_MS = 500;

/** **不提问的端口** ✓ ⇒⇒ 这一组流程不提问 ⇒⇒ ⇒④ */
const ports: FlowPorts<unknown, unknown> = {
  ask: async () => {
    throw new Error('这条流程不提问');
  },
};

/** **一个会记账的告警端口** ✓ ⇒⇒ 问了几次、说了什么 ⇒⇒ ⇒④ */
function fakeAlert(answer: boolean) {
  const asked: FlowDialogRequest[] = [];
  return {
    asked,
    port: {
      alert: async (request: FlowDialogRequest) => {
        asked.push(request);
        return answer;
      },
    },
  };
}

/** **一条占着盒子的流程** ✓ ⇒⇒ 什么时候放它走由用例说 ⇒⇒ ⇒④ */
function gate() {
  let release = () => {};
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {opened, release: () => release()};
}

it('等太久：问一次「再等一次」，选了它就回盒子重新计时', async () => {
  const runner = createFlowRunner(ports, {waitLimitMs: WAIT_LIMIT_MS});
  const alert = fakeAlert(true);
  const entry = createFlowEntry(runner, alert.port);
  const hold = gate();
  const ran: string[] = [];
  const first = entry('导入', async () => {
    await hold.opened;
  });
  const second = entry('另存为', async () => {
    ran.push('另存为');
  });
  // **半秒到了 ⇒⇒ 问一次** ⇒⇒ ⇒④
  await vi.waitFor(() => expect(alert.asked).toHaveLength(1), {timeout: 5000, interval: 10});
  const asked = alert.asked[0];
  expect(asked?.title).toBe('另存为没有执行');
  expect(asked?.confirmLabel).toBe('再等一次');
  expect(asked?.cancelLabel).toBe('算了');
  // **还没轮到 ⇒⇒ 那一条没有跑** ⇒⇒ ⇒④
  expect(ran).toEqual([]);
  // **放行第一条 ⇒⇒ 盒子里那一条接着跑** ⇒⇒ ⇒④
  hold.release();
  await expect(second).resolves.toEqual({status: 'done'});
  await expect(first).resolves.toEqual({status: 'done'});
  expect(ran).toEqual(['另存为']);
  // **只问了一次** ⇒⇒ 再等一次不是"再问一次" ⇒⇒ ⇒④
  expect(alert.asked).toHaveLength(1);
});

it('等太久：选「算了」就不等了，那一条没有跑', async () => {
  const runner = createFlowRunner(ports, {waitLimitMs: WAIT_LIMIT_MS});
  const alert = fakeAlert(false);
  const entry = createFlowEntry(runner, alert.port);
  const hold = gate();
  const ran: string[] = [];
  const first = entry('导入', async () => {
    await hold.opened;
  });
  const second = entry('另存为', async () => {
    ran.push('另存为');
  });
  await vi.waitFor(() => expect(alert.asked).toHaveLength(1), {timeout: 5000, interval: 10});
  // **用户说算了 ⇒⇒ 那一条不执行** ⇒⇒ ⇒④
  await expect(second).resolves.toEqual({status: 'timeout', reason: 'wait'});
  expect(ran).toEqual([]);
  hold.release();
  await expect(first).resolves.toEqual({status: 'done'});
  // **不再问第二次** ⇒⇒ ⇒④
  expect(alert.asked).toHaveLength(1);
});

it('盒子满了：纯告知一次就收走，那一条没有跑', async () => {
  const runner = createFlowRunner(ports, {waitLimitMs: WAIT_LIMIT_MS});
  const alert = fakeAlert(true);
  const entry = createFlowEntry(runner, alert.port);
  const hold = gate();
  const ran: string[] = [];
  const first = entry('导入', async () => {
    await hold.opened;
  });
  const boxed = entry('另存为', async () => {
    ran.push('另存为');
  });
  // **再来一条 ⇒⇒ 盒子满了 ⇒⇒ 它被丢弃** ⇒⇒ ⇒④
  const dropped = entry('保存', async () => {
    ran.push('保存');
  });
  await expect(dropped).resolves.toEqual({status: 'dropped', reason: 'busy'});
  // **纯告知 ⇒⇒ 一个按钮** ⇒⇒ ⇒④
  expect(alert.asked).toHaveLength(1);
  const asked = alert.asked[0];
  expect(asked?.title).toBe('保存没有执行');
  expect(asked?.confirmLabel).toBe('知道了');
  expect(asked?.cancelLabel).toBeUndefined();
  expect(ran).toEqual([]);
  hold.release();
  await expect(first).resolves.toEqual({status: 'done'});
  await expect(boxed).resolves.toEqual({status: 'done'});
  expect(ran).toEqual(['另存为']);
});

it('步骤能问端口：问来的答案就是那一步的答案', async () => {
  const runner = createFlowRunner<{readonly text: string}, string>({
    ask: async (request) => '答了：' + request.text,
  });
  const alert = fakeAlert(true);
  const entry = createFlowEntry(runner, alert.port);
  const asked: string[] = [];
  await entry(
    '导入',
    async (ports) => {
      asked.push(await ports.ask({text: '导入？'}));
    },
    'doc-1',
  );
  expect(asked).toEqual(['答了：导入？']);
  expect(alert.asked).toEqual([]);
});

it('同名同目标：合并成一条；同名不同目标：两条都走', async () => {
  const runner = createFlowRunner(ports, {waitLimitMs: WAIT_LIMIT_MS});
  const alert = fakeAlert(true);
  const entry = createFlowEntry(runner, alert.port);
  const ran: string[] = [];
  // **同一份 ⇒⇒ 合并** ⇒⇒ ⇒④
  const first = entry(
    '关闭',
    async () => {
      ran.push('关闭');
    },
    'doc-1',
  );
  const merged = entry(
    '关闭',
    async () => {
      ran.push('关闭（不该跑）');
    },
    'doc-1',
  );
  await expect(merged).resolves.toEqual({status: 'merged'});
  await expect(first).resolves.toEqual({status: 'done'});
  // **不同一份 ⇒⇒ 不是同一件事** ⇒⇒ ⇒④
  const other = entry(
    '关闭',
    async () => {
      ran.push('关闭另一份');
    },
    'doc-2',
  );
  await expect(other).resolves.toEqual({status: 'done'});
  expect(ran).toEqual(['关闭', '关闭另一份']);
});

it('走完了：不问', async () => {
  const runner = createFlowRunner(ports, {waitLimitMs: WAIT_LIMIT_MS});
  const alert = fakeAlert(true);
  const entry = createFlowEntry(runner, alert.port);
  await expect(entry('新建', async () => {})).resolves.toEqual({status: 'done'});
  expect(alert.asked).toEqual([]);
});

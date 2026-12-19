import {describe, expect, it} from 'vitest';
import {
  openLogDirectory,
  type LogDirectoryPort,
} from '../../src/application/workspace/logDirectoryEntry';

/**
 * **点那个日志入口会发生什么** ✓ ⇒⇒
 * **这一层是什么** ⇒⇒ 入口的结果分三种 ⇒⇒ 打开、没有、打不开 ⇒⇒⇒④
 * ⇒⇒ 这一层是**纯规则** ⇒⇒ 端口是替身 ⇒⇒ 跑的就是真实现 ✓ ⇒⇒⇒④
 * **为什么重要** ⇒⇒ 那个入口此前**根本没有接线** ⇒⇒ 点了没反应也没人知道 ⇒⇒⇒④
 * **出处**：`docs/design/contracts/log-directory.json` ✓ ⇒⇒⇒④
 */

/** **一个答目录的端口** ✓ ⇒⇒ 替身只在这一层换掉 ⇒⇒ 其余都是真的 ✓ ⇒⇒⇒④ */
const port = (answer: () => Promise<string | undefined>): LogDirectoryPort => ({
  open: answer,
});

describe('那个日志入口', () => {
  it('INV-LOGDIR-2 打开了就把路径答出来', async () => {
    const outcome = await openLogDirectory(port(() => Promise.resolve('/tmp/app/log')));
    expect(outcome).toEqual({kind: 'opened', directory: '/tmp/app/log'});
  });

  it('INV-LOGDIR-3 这个壳没有就说没有，不算打不开', async () => {
    const outcome = await openLogDirectory(port(() => Promise.resolve(undefined)));
    // **"没有"与"坏了"不是一回事** ⇒⇒ 分成两种结果 ⇒⇒ 界面才说得清 ⇒⇒⇒④
    expect(outcome).toEqual({kind: 'unavailable'});
  });

  it('INV-LOGDIR-4 打不开就说打不开，不假装打开', async () => {
    const cause = new Error('日志目录不在了');
    const outcome = await openLogDirectory(port(() => Promise.reject(cause)));
    expect(outcome.kind).toBe('failed');
    expect(outcome.kind === 'failed' ? outcome.cause : undefined).toBe(cause);
  });

  it('INV-LOGDIR-5 失败那一条不带目录，路径只露在界面上', async () => {
    const outcome = await openLogDirectory(port(() => Promise.reject(new Error('日志目录不在了'))));
    // **失败只带原因** ⇒⇒ 目录不进失败那一条 ⇒⇒ 进日志的也就没有它 ⇒⇒⇒④
    expect('directory' in outcome).toBe(false);
    expect(Object.keys(outcome).sort()).toEqual(['cause', 'kind']);
  });
});

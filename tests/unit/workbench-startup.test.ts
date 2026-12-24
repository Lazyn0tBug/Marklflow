import {describe, expect, it} from 'vitest';
import type {DocumentRecord} from '@marklflow/engine/model';

import {startWorkbench, type StartupPorts} from '../../src/application/workbench/startup';

/**
 * 启动流程的七个分支（工作台模型 §15.9、`INV-WB-21`）。
 * 每条比对端口的调用序列：进库、打开、结算、上报的先后与参数。
 */

const doc = (id: string) => ({id}) as unknown as DocumentRecord;

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {promise, resolve, reject};
}

function harness(options: {
  load?: () => ReturnType<StartupPorts['load']>;
  recoveries?: () => Promise<number>;
  session?: StartupPorts['session'];
}) {
  const calls: unknown[] = [];
  const ports: StartupPorts = {
    load: options.load ?? (async () => ({documents: [], warnings: []})),
    recoveries: options.recoveries ?? (async () => 0),
    ...(options.session ? {session: options.session} : {}),
    dispatch: (operation) =>
      calls.push(
        operation.type === 'library.loaded'
          ? ['loaded', operation.documents.map((d) => d.id)]
          : operation.type === 'mode.set'
            ? ['mode', operation.id, operation.mode]
            : ['settled', {...operation, type: undefined}],
      ),
    open: (record) => calls.push(['open', record.id]),
    activate: (id) => calls.push(['activate', id]),
    report: (failure) => calls.push(['report', failure.category, failure.detail]),
    warn: (warning) => calls.push(['warn', warning]),
  };
  return {calls, ports};
}

const settled = (status: 'ready' | 'failed', more: object = {}) => [
  'settled',
  {type: undefined, status, error: undefined, warnings: [], recoveryCount: 0, ...more},
];

describe('startWorkbench', () => {
  it('加载成功、有文档：进库 → 打开第一份 → 结算 ready', async () => {
    const t = harness({
      load: async () => ({documents: [doc('a'), doc('b')], warnings: ['w']}),
      recoveries: async () => 2,
    });
    await startWorkbench(t.ports).settled;
    expect(t.calls).toEqual([
      ['loaded', ['a', 'b']],
      ['open', 'a'],
      ['warn', 'w'],
      settled('ready', {warnings: ['w'], recoveryCount: 2}),
    ]);
  });

  it('带工作区会话快照：按序恢复多标签、切回上次激活文档并恢复各篇预览档位', async () => {
    const t = harness({
      load: async () => ({documents: [doc('a'), doc('b'), doc('c')], warnings: []}),
      session: {
        version: 1,
        openDocumentIds: ['deleted', 'c', 'a'],
        activeDocumentId: 'c',
        previewModes: {c: 'a4', a: 'flow', deleted: 'a4'},
        sidebarOpen: false,
      },
    });
    await startWorkbench(t.ports).settled;
    expect(t.calls).toEqual([
      ['loaded', ['a', 'b', 'c']],
      ['open', 'c'],
      ['open', 'a'],
      ['activate', 'c'],
      ['mode', 'c', 'a4'],
      ['mode', 'a', 'flow'],
      settled('ready'),
    ]);
  });

  it('会话记录的标签均已从文档库删除时，平滑回退打开第一份文档', async () => {
    const t = harness({
      load: async () => ({documents: [doc('a'), doc('b')], warnings: []}),
      session: {
        version: 1,
        openDocumentIds: ['gone-1', 'gone-2'],
        activeDocumentId: 'gone-1',
        previewModes: {'gone-1': 'a4'},
        sidebarOpen: true,
      },
    });
    await startWorkbench(t.ports).settled;
    expect(t.calls).toEqual([['loaded', ['a', 'b']], ['open', 'a'], settled('ready')]);
  });

  // 2026-12-16 审计 ✓：降级警告只在横幅上 ⇒⇒ 每条补一次上报 ⇒⇒ 日志里有对应条目 ✓。
  it('每条降级警告各补一次上报，先于结算', async () => {
    const t = harness({
      load: async () => ({documents: [], warnings: ['旧版草稿位置不可读取：x', '保留原后端']}),
    });
    await startWorkbench(t.ports).settled;
    expect(t.calls).toEqual([
      ['loaded', []],
      ['warn', '旧版草稿位置不可读取：x'],
      ['warn', '保留原后端'],
      settled('ready', {warnings: ['旧版草稿位置不可读取：x', '保留原后端']}),
    ]);
  });

  it('加载成功、没有文档：不打开', async () => {
    const t = harness({});
    await startWorkbench(t.ports).settled;
    expect(t.calls).toEqual([['loaded', []], settled('ready')]);
  });

  it('加载失败：先报，仍然查备份，结算 failed', async () => {
    let asked = 0;
    const t = harness({
      load: async () => {
        throw new Error('boom');
      },
      recoveries: async () => {
        asked += 1;
        return 3;
      },
    });
    await startWorkbench(t.ports).settled;
    expect(asked).toBe(1);
    expect(t.calls).toEqual([
      ['report', 'storage-unreadable', 'Error: boom'],
      settled('failed', {error: 'Error: boom', recoveryCount: 3}),
    ]);
  });

  it('查备份失败：报，份数记 0，结算 failed', async () => {
    const t = harness({
      recoveries: async () => {
        throw new Error('idb');
      },
    });
    await startWorkbench(t.ports).settled;
    expect(t.calls).toEqual([
      ['loaded', []],
      ['report', 'storage-unreadable', 'Error: idb'],
      settled('failed', {error: 'Error: idb'}),
    ]);
  });

  it('两者都失败：两次都报，错误取加载那一句', async () => {
    const t = harness({
      load: async () => {
        throw new Error('first');
      },
      recoveries: async () => {
        throw new Error('second');
      },
    });
    await startWorkbench(t.ports).settled;
    expect(t.calls).toEqual([
      ['report', 'storage-unreadable', 'Error: first'],
      ['report', 'storage-unreadable', 'Error: second'],
      settled('failed', {error: 'Error: first'}),
    ]);
  });

  it('加载完成前取消：不进库、不打开、不结算', async () => {
    const load = deferred<{documents: DocumentRecord[]; warnings: string[]}>();
    const t = harness({load: () => load.promise});
    const run = startWorkbench(t.ports);
    run.cancel();
    load.resolve({documents: [doc('a')], warnings: []});
    await run.settled;
    expect(t.calls).toEqual([]);
  });

  it('加载完成后、查备份前取消：已进库，不结算；上报照发', async () => {
    const recoveries = deferred<number>();
    const reached = deferred<void>();
    const t = harness({
      load: async () => ({documents: [doc('a')], warnings: []}),
      recoveries: () => {
        reached.resolve();
        return recoveries.promise;
      },
    });
    const run = startWorkbench(t.ports);
    await reached.promise;
    expect(t.calls).toEqual([
      ['loaded', ['a']],
      ['open', 'a'],
    ]);
    run.cancel();
    recoveries.reject(new Error('late'));
    await run.settled;
    expect(t.calls).toEqual([
      ['loaded', ['a']],
      ['open', 'a'],
      ['report', 'storage-unreadable', 'Error: late'],
    ]);
  });
});

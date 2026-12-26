import {beforeEach, expect, it, vi} from 'vitest';
import type {DocumentLoadResult} from '@marklflow/engine/model';

/**
 * **启动时提早读库** ✓（《启动与加载》§4）⇒⇒ 启动那次读只给第一次 ⇒⇒ 之后照常读 ⇒⇒ 导入槽本身不读库 ✓。
 */
const load = vi.fn<() => Promise<DocumentLoadResult>>();
vi.mock('@/src/platform/web/documentRepository', () => ({
  webDocumentRepository: {load: () => load()},
  recoveryJson: () => '',
}));

const result = (title: string): DocumentLoadResult =>
  ({documents: [{title}], canInitialize: false, warnings: []}) as unknown as DocumentLoadResult;

beforeEach(() => {
  vi.resetModules();
  load.mockReset();
});

it('导入槽本身不读库：只有主入口那一行才开始', async () => {
  const {takeStartupRead} = await import('@/src/platform/web/startupRead');
  expect(load).not.toHaveBeenCalled();
  expect(takeStartupRead()).toBeUndefined();
});

it('启动那次读只开始一次、只给第一次', async () => {
  load.mockResolvedValue(result('启动'));
  const {beginStartupRead, takeStartupRead} = await import('@/src/platform/web/startupRead');
  beginStartupRead();
  beginStartupRead();
  expect(load).toHaveBeenCalledTimes(1);
  await expect(takeStartupRead()).resolves.toEqual(result('启动'));
  expect(takeStartupRead()).toBeUndefined();
});

it('loadDocuments 第一次用提早那次读，之后照常读', async () => {
  load.mockResolvedValueOnce(result('启动')).mockResolvedValueOnce(result('之后'));
  await import('@/src/platform/beginStartupRead');
  const {loadDocuments} = await import('@/src/platform/web/documentStore');
  expect(load).toHaveBeenCalledTimes(1);
  expect((await loadDocuments()).documents).toEqual([{title: '启动'}]);
  expect(load).toHaveBeenCalledTimes(1);
  expect((await loadDocuments()).documents).toEqual([{title: '之后'}]);
  expect(load).toHaveBeenCalledTimes(2);
});

it('原生首帧引导快照在位时，beginStartupRead 不预开浏览器 IndexedDB', async () => {
  const host = window as Window & {__MARKFLOW_WORKSPACE_BOOTSTRAP__?: unknown};
  const previous = host.__MARKFLOW_WORKSPACE_BOOTSTRAP__;
  host.__MARKFLOW_WORKSPACE_BOOTSTRAP__ = {preferences: null, session: null};
  try {
    await import('@/src/platform/beginStartupRead');
    expect(load).not.toHaveBeenCalled();
  } finally {
    if (previous === undefined) delete host.__MARKFLOW_WORKSPACE_BOOTSTRAP__;
    else host.__MARKFLOW_WORKSPACE_BOOTSTRAP__ = previous;
  }
});

it('提早那次读失败：拒绝交给取走它的人，没人取之前不算未处理', async () => {
  const unhandled = vi.fn();
  process.on('unhandledRejection', unhandled);
  try {
    load.mockRejectedValue(new Error('开库失败'));
    const {beginStartupRead, takeStartupRead} = await import('@/src/platform/web/startupRead');
    beginStartupRead();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(unhandled).not.toHaveBeenCalled();
    await expect(takeStartupRead()).rejects.toThrow('开库失败');
  } finally {
    process.off('unhandledRejection', unhandled);
  }
});

it('load() 在第一个 await 之前就发出开库：提早读才真的和模块求值重叠', async () => {
  vi.doUnmock('@/src/platform/web/documentRepository');
  const open = vi.fn(() => ({}) as IDBOpenDBRequest);
  vi.stubGlobal('indexedDB', {open});
  try {
    const {WebDocumentRepository} = await import('@/src/platform/web/documentRepository');
    const repo = new WebDocumentRepository();
    void repo.load().catch(() => undefined);
    // 同步检查 ✓ ⇒⇒ 还没让出过一次 ⇒⇒ 开库请求已经发出去了。
    expect(open).toHaveBeenCalledWith('markflow_db', 1);
  } finally {
    vi.unstubAllGlobals();
  }
});

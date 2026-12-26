import {it, expect, vi, afterEach} from 'vitest';
import {PreviewWorkerRuntime} from '@/src/application/rendering';
import {MarkdownWorkerAdapter} from '@/src/platform/web/markdownWorkerAdapter';
import {DocumentSessions} from '../../src/application/sessions/documentSessions';
import {MemoryPreviewCache} from '../../src/application/previewCache/memoryPreviewCache';
import {runMarkdownWorkerTask} from '../../src/application/tasks/markdownWorkerTask';
import {request, FakeClock} from './task-fixtures';
class FakeWorker {
  static instances: FakeWorker[] = [];
  static failNext = false;
  readonly listeners = new Map<string, ((event: MessageEvent<unknown>) => void)[]>();
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    if (FakeWorker.failNext) {
      FakeWorker.failNext = false;
      throw new Error('Worker construction failed');
    }
    FakeWorker.instances.push(this);
  }
  addEventListener(name: string, listener: (event: MessageEvent<unknown>) => void) {
    const list = this.listeners.get(name) ?? [];
    list.push(listener);
    this.listeners.set(name, list);
  }
  emit(name: string, data: unknown) {
    for (const listener of this.listeners.get(name) ?? []) listener(new MessageEvent(name, {data}));
  }
  complete() {
    const command: unknown = this.postMessage.mock.calls.at(-1)?.[0];
    runMarkdownWorkerTask(command, (message) => this.emit('message', message));
  }
}
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
  FakeWorker.failNext = false;
});
function setup() {
  vi.stubGlobal('Worker', FakeWorker);
  const sessions = new DocumentSessions();
  for (const id of ['A', 'B', 'C']) sessions.open(request('fixture', id).document);
  const cache = new MemoryPreviewCache(),
    runtime = new PreviewWorkerRuntime(
      sessions,
      new FakeClock(),
      () => 1,
      cache,
      (generation) => new MarkdownWorkerAdapter(generation),
    );
  return {runtime, sessions, cache, scheduler: runtime.coordinator.scheduler};
}
it('installs exactly two independent roles and rebuilds a stopped foreground after release', async () => {
  const s = setup();
  expect(FakeWorker.instances).toHaveLength(2);
  const old = s.runtime.activate('A').foreground!;
  s.runtime.activate('B');
  expect(FakeWorker.instances).toHaveLength(2);
  expect(s.runtime.snapshot().roles[0]?.generation).toBe(1);
  await flush();
  expect(FakeWorker.instances).toHaveLength(3);
  expect(FakeWorker.instances[0]?.terminate).toHaveBeenCalled();
  expect(s.runtime.snapshot().roles[0]?.generation).toBe(2);
  expect(s.runtime.snapshot().roles[1]?.generation).toBe(1);
  expect(s.scheduler.status(old.status === 'accepted' ? old.taskId : '')?.state).toBe('cancelled');
  expect(FakeWorker.instances[2]?.postMessage).toHaveBeenCalledTimes(1);
  FakeWorker.instances[2]!.complete();
  await flush();
  expect(s.runtime.coordinator.currentPreviewReference()?.key.documentId).toBe('B');
  s.runtime.dispose();
});
it('rebuilds after host failure without retrying the failed task and accepts a new user request', async () => {
  const s = setup(),
    first = s.runtime.activate('A').foreground!;
  FakeWorker.instances[0]!.emit('messageerror', null);
  await flush();
  expect(s.scheduler.status(first.status === 'accepted' ? first.taskId : '')?.state).toBe('failed');
  expect(s.runtime.snapshot().roles[0]?.generation).toBe(2);
  expect(FakeWorker.instances[2]?.postMessage).not.toHaveBeenCalled();
  const next = s.runtime.activate('A').foreground!;
  expect(next.status).toBe('accepted');
  expect(FakeWorker.instances[2]?.postMessage).toHaveBeenCalledTimes(1);
  s.runtime.dispose();
});
it('keeps failed replacement blocked and only attempts another construction on a new request', async () => {
  const s = setup();
  s.runtime.activate('A');
  FakeWorker.failNext = true;
  s.runtime.activate('B');
  await flush();
  expect(FakeWorker.instances).toHaveLength(2);
  expect(s.runtime.snapshot().roles[0]?.error).toContain('construction failed');
  expect(s.scheduler.snapshot().executors.foreground?.blocked).toBe(true);
  await flush();
  expect(FakeWorker.instances).toHaveLength(2);
  s.runtime.activate('B');
  expect(FakeWorker.instances).toHaveLength(3);
  expect(s.runtime.snapshot().roles[0]?.error).toBeUndefined();
  expect(FakeWorker.instances[2]?.postMessage).toHaveBeenCalledTimes(1);
  s.runtime.dispose();
});
it('preflights a worker that failed while idle without a rebuild loop', async () => {
  const s = setup();
  FakeWorker.instances[0]!.emit('messageerror', null);
  await flush();
  expect(FakeWorker.instances).toHaveLength(2);
  s.runtime.activate('A');
  expect(FakeWorker.instances).toHaveLength(3);
  expect(s.runtime.snapshot().roles[0]?.generation).toBe(2);
  s.runtime.dispose();
});
it('disposes both workers, active and pending work without creating replacements', async () => {
  const s = setup();
  s.runtime.activate('A');
  s.runtime.activate('B');
  s.runtime.dispose();
  s.runtime.dispose();
  await flush();
  expect(FakeWorker.instances).toHaveLength(2);
  expect(FakeWorker.instances.every((w) => w.terminate.mock.calls.length > 0)).toBe(true);
  expect(s.scheduler.snapshot().queue.active).toEqual([]);
  expect(s.scheduler.snapshot().queue.pending).toEqual({foreground: [], background: []});
  expect(s.scheduler.snapshot().resources).toEqual([]);
  expect(() => s.runtime.activate('A')).toThrow('disposed');
});

it('releases the display pin on shutdown without deleting session drafts or cached products', async () => {
  const s = setup();
  s.runtime.activate('A');
  FakeWorker.instances[0]!.complete();
  await flush();
  expect(s.cache.stats().activeReferenceId).toBeDefined();
  s.runtime.dispose();
  expect(s.cache.stats().activeReferenceId).toBeUndefined();
  expect(s.runtime.coordinator.currentPreviewReference()).toBeUndefined();
  expect(s.cache.stats().entries).toBe(1);
  expect(s.sessions.read('A').document.markdown).toBe('# Test');
});

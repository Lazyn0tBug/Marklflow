/**
 * **引擎的 DOM 调度** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) R3 ✓）。
 *
 * **模型**：一个共享的 DOM 属主 ✓——一步占住直到结算并清理 ✓；优先级 `export > foreground > background` ✓；
 * 期限来自**冻结的 A0 契约**（`docs/contracts/architecture-runtime-budget.json` ✓，两侧同一份 ✓）。
 * **时钟注入** ✓：`TaskClock` 与应用侧 `application/tasks/contracts.ts` 的同名形状**同形**
 * ⇒⇒ 装配（`platform/web/sharedDom`）用宿主的计时器构造 ✓ ⇒⇒ 引擎不知道宿主 ✓。
 * **依赖方向**：本模块不依赖 application ✓、不依赖平台层 ✓。
 */

import budget from '../../../docs/contracts/architecture-runtime-budget.json' with {type: 'json'};

export type DomPriority = 'export' | 'foreground' | 'background';
export type DomStepKind = 'resources' | 'engine' | 'pagination';
/** **与 `application/tasks/contracts.ts` 的 `ExecutionResources` 同形** ✓（结构缝 ✓，flowRunner 时钟同款先例 ✓）。 */
export interface ExecutionResources {
  register(
    id: string,
    kind: 'bytes' | 'buffer' | 'host' | 'url' | 'listener' | 'timer' | 'port',
    bytes: number,
    cleanup: () => void | Promise<void>,
  ): void;
}
/** **与 `application/tasks/contracts.ts` 的 `TaskClock` 同形** ✓（宿主装配注入 ✓）。 */
export interface TaskClock {
  now(): number;
  schedule(durationMs: number, run: () => void): () => void;
}
export interface DomStepContext {
  signal: AbortSignal;
  resources: ExecutionResources;
}
/** **调度参数** ✓：引擎各处收它 ✓（原 `platform/web/sharedDom` 的那一面 ✓）。 */
export interface DomScheduling {
  priority?: DomPriority;
  signal?: AbortSignal;
}
interface Entry {
  id: string;
  kind: Parameters<ExecutionResources['register']>[1];
  bytes: number;
  cleanup: () => void | Promise<void>;
  error: string | undefined;
}
/** Owned by one running task. No groups, owners, transfers or shared leases. */
export class CleanupList implements ExecutionResources {
  private entries: Entry[] = [];
  private closed = false;
  private disposing: Promise<string[]> | undefined;
  register(
    id: string,
    kind: Entry['kind'],
    bytes: number,
    cleanup: () => void | Promise<void>,
  ): void {
    if (this.closed) throw new Error('Cleanup list already closed');
    if (!id || this.entries.some((entry) => entry.id === id))
      throw new Error('Duplicate or missing cleanup id');
    if (!Number.isSafeInteger(bytes) || bytes < 0)
      throw new Error('Invalid resource byte estimate');
    this.entries.push({id, kind, bytes, cleanup, error: undefined});
  }
  dispose(): Promise<string[]> {
    if (this.disposing) return this.disposing;
    this.closed = true;
    const entries = this.entries;
    this.disposing = Promise.allSettled(
      entries.map((entry) => Promise.resolve().then(() => entry.cleanup())),
    )
      .then((results) => {
        this.entries = entries.filter((entry, index) => {
          const result = results[index]!;
          if (result.status === 'rejected') {
            entry.error = String(result.reason);
            return true;
          }
          return false;
        });
        return this.entries.map((entry) => entry.id + ': ' + entry.error);
      })
      .finally(() => {
        this.disposing = undefined;
      });
    return this.disposing;
  }
  get totalBytes(): number {
    return this.entries.reduce((sum, entry) => sum + entry.bytes, 0);
  }
  snapshot() {
    return this.entries.map(({id, kind, bytes, error}) => ({id, kind, bytes, error}));
  }
}
interface Waiter {
  priority: DomPriority;
  signal: AbortSignal;
  execute: () => Promise<void>;
  reject: (reason: Error) => void;
  detach: () => void;
}
const priorities: readonly DomPriority[] = ['export', 'foreground', 'background'];
/** One shared DOM owner. Awaiting a step keeps ownership until it settles and cleans up. */
export class SharedDom {
  private waiting: Waiter[] = [];
  private active: Waiter | undefined;
  private scheduled = false;
  private failedCleanup: CleanupList | undefined;
  constructor(private readonly clock: TaskClock) {}
  step<T>(
    priority: DomPriority,
    kind: DomStepKind,
    signal: AbortSignal,
    run: (context: DomStepContext) => T | Promise<T>,
  ): Promise<T> {
    if (!priorities.includes(priority) || !['resources', 'engine', 'pagination'].includes(kind))
      return Promise.reject(new Error('Invalid DOM step'));
    if (signal.aborted) return Promise.reject(new Error('DOM step cancelled'));
    return new Promise<T>((resolve, reject) => {
      const entry: Waiter = {
        priority,
        signal,
        reject,
        detach: () => {},
        execute: async () => {
          const resources = new CleanupList(),
            controller = new AbortController();
          let failure: Error | undefined;
          const cancel = () => {
            failure ??= new Error('DOM step cancelled');
            controller.abort();
          };
          signal.addEventListener('abort', cancel, {once: true});
          const duration =
            kind === 'resources'
              ? budget.deadlinesMs.assetFetch
              : kind === 'pagination'
                ? budget.deadlinesMs.paginationStage
                : budget.deadlinesMs.engineStage;
          const start = this.clock.now();
          const stopTimer = this.clock.schedule(duration, () => {
            failure ??= new Error('DOM step timed out');
            controller.abort();
          });
          let value: T | undefined;
          try {
            value = await run({signal: controller.signal, resources});
          } catch (error) {
            failure ??= error instanceof Error ? error : new Error(String(error));
          } finally {
            stopTimer();
            signal.removeEventListener('abort', cancel);
          }
          // A synchronous call can block timers: reject after return, never claim hard preemption.
          if (this.clock.now() - start >= duration) failure ??= new Error('DOM step timed out');
          const errors = await resources.dispose();
          if (errors.length) {
            this.failedCleanup = resources;
            const cleanupFailure = new Error('DOM cleanup failed: ' + errors.join('; '));
            failure = failure
              ? new AggregateError(
                  [failure, cleanupFailure],
                  'DOM step and cleanup failed: ' + String(failure) + '; ' + String(cleanupFailure),
                )
              : cleanupFailure;
          }
          if (signal.aborted) failure ??= new Error('DOM step cancelled');
          if (failure) reject(failure);
          else resolve(value as T);
        },
      };
      const cancel = () => {
        const index = this.waiting.indexOf(entry);
        if (index < 0) return;
        this.waiting.splice(index, 1);
        entry.detach();
        reject(new Error('DOM step cancelled'));
      };
      entry.detach = () => signal.removeEventListener('abort', cancel);
      signal.addEventListener('abort', cancel, {once: true});
      this.waiting.push(entry);
      this.schedule();
    });
  }
  private schedule(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      void this.next();
    });
  }
  private async next(): Promise<void> {
    if (this.active || this.failedCleanup) return;
    const priority = priorities.find((value) =>
      this.waiting.some((entry) => entry.priority === value),
    );
    const index = this.waiting.findIndex((entry) => entry.priority === priority);
    if (index < 0) return;
    const entry = this.waiting.splice(index, 1)[0];
    if (!entry) return;
    entry.detach();
    this.active = entry;
    try {
      if (entry.signal.aborted) entry.reject(new Error('DOM step cancelled'));
      else await entry.execute();
    } catch (error) {
      // **这一步自己失败了** ✓ ⇒⇒ 交给**等它的那一方** ✓ ⇒⇒
      // 不从这里逃出去 ✓ ⇒⇒ 不会变成一次未处理的拒绝 ✓。
      entry.reject(error instanceof Error ? error : new Error(String(error)));
    } finally {
      this.active = undefined;
      this.schedule();
    }
  }
  async retryCleanup(): Promise<void> {
    const cleanup = this.failedCleanup;
    if (!cleanup) return;
    const errors = await cleanup.dispose();
    if (errors.length) throw new Error('DOM cleanup failed: ' + errors.join('; '));
    if (this.failedCleanup === cleanup) this.failedCleanup = undefined;
    this.schedule();
  }
  snapshot() {
    return {
      active: this.active?.priority,
      waiting: this.waiting.map((entry) => entry.priority),
      blocked: !!this.failedCleanup,
    };
  }
}

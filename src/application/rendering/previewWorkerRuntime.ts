import type {DocumentRecord} from '@marklflow/engine/model';
import type {MemoryPreviewCache} from '../previewCache/memoryPreviewCache';
import type {DocumentSessions} from '../sessions/documentSessions';
import type {TaskClock} from '../tasks/contracts';
import type {WorkerRole} from '../tasks/roleQueue';
import type {RoleSchedulerHooks} from '../tasks/roleScheduler';
import {validateMarkdownWorkerArtifact} from '../workspace/markdownPreviewValidation';
import {PreviewActivation, type PreviewArtifactValidator} from '../workspace/previewActivation';
import type {PreviewKind, PreviewWorkerFactory, PreviewWorkerHandle} from './contracts';

const roles = ['foreground', 'background'] as const;

export interface PreviewWorkerRuntimeOptions {
  prepareDom?: RoleSchedulerHooks['prepareDom'];
  validateArtifact?: PreviewArtifactValidator;
  changed?: () => void;
}

/**
 * **双角色预览计算运行时（平台无关）** ✓：固定前台/后台两个角色（非线程池 ✓），
 * 经 `createWorker` 工厂构造与重建执行器，Web 与原生端共用同一套调度与故障恢复语义 ✓。
 */
export class PreviewWorkerRuntime {
  readonly coordinator: PreviewActivation;
  private adapters: Partial<Record<WorkerRole, PreviewWorkerHandle>> = {};
  private errors: Partial<Record<WorkerRole, string>> = {};
  private disposed = false;

  constructor(
    sessions: DocumentSessions,
    clock: TaskClock,
    configVersion: (doc: DocumentRecord, kind: PreviewKind) => number,
    cache: MemoryPreviewCache,
    private readonly createWorker: PreviewWorkerFactory,
    private readonly options: PreviewWorkerRuntimeOptions = {},
  ) {
    this.coordinator = new PreviewActivation(
      sessions,
      clock,
      configVersion,
      cache,
      options.validateArtifact ?? validateMarkdownWorkerArtifact,
      (role) => {
        this.replaceStopped(role);
        this.options.changed?.();
      },
      options.prepareDom,
    );
    try {
      for (const role of roles) {
        const adapter = this.createWorker(1);
        this.adapters[role] = adapter;
        this.coordinator.scheduler.install(role, adapter);
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private replaceStopped(role: WorkerRole): boolean {
    if (this.disposed) return false;
    const old = this.adapters[role],
      slot = this.coordinator.scheduler.snapshot().executors[role];
    if (!old || slot?.state !== 'idle' || (!old.stopped && !slot.blocked)) return false;
    let next: PreviewWorkerHandle | undefined;
    try {
      old.dispose();
      next = this.createWorker(old.generation + 1);
      this.coordinator.scheduler.install(role, next);
      this.adapters[role] = next;
      delete this.errors[role];
      return true;
    } catch (error) {
      next?.dispose();
      this.errors[role] = String(error);
      return false;
    }
  }

  /** Lifecycle preflight only; all switching policy stays in PreviewActivation.activate. */
  activate(documentId: string, kind: PreviewKind = 'preview.flow') {
    if (this.disposed) throw new Error('Markdown runtime disposed');
    for (const role of roles) this.replaceStopped(role);
    return this.coordinator.activate(documentId, kind);
  }

  snapshot() {
    return {
      disposed: this.disposed,
      roles: roles.map((role) => ({
        role,
        id: this.adapters[role]?.id,
        generation: this.adapters[role]?.generation,
        stopped: this.adapters[role]?.stopped,
        error: this.errors[role],
      })),
      scheduler: this.coordinator.scheduler.snapshot(),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.coordinator.releasePreviewReference();
    this.coordinator.scheduler.cancelAll();
    for (const role of roles) this.adapters[role]?.dispose();
  }
}

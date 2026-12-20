import type {DocumentRecord} from '@marklflow/engine/model';
import type {MemoryPreviewCache} from '../../application/previewCache/memoryPreviewCache';
import {
  PreviewWorkerRuntime,
  type PreviewKind,
  type PreviewWorkerRuntimeOptions,
} from '../../application/rendering';
import type {DocumentSessions} from '../../application/sessions/documentSessions';
import type {TaskClock} from '../../application/tasks/contracts';
import {MarkdownWorkerAdapter} from './markdownWorkerAdapter';

export type RuntimeOptions = PreviewWorkerRuntimeOptions;

/**
 * Fixed two-role Web composition over the shared platform-agnostic `PreviewWorkerRuntime`.
 */
export class MarkdownWorkerRuntime extends PreviewWorkerRuntime {
  constructor(
    sessions: DocumentSessions,
    clock: TaskClock,
    configVersion: (doc: DocumentRecord, kind: PreviewKind) => number,
    cache: MemoryPreviewCache,
    options: RuntimeOptions = {},
  ) {
    super(
      sessions,
      clock,
      configVersion,
      cache,
      (generation) => new MarkdownWorkerAdapter(generation),
      options,
    );
  }
}

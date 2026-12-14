// @vitest-environment node
import {it, expect, vi} from 'vitest';
import {DocumentSessions} from '../../src/application/sessions/documentSessions';
import {MemoryPreviewCache} from '../../src/application/previewCache/memoryPreviewCache';
import {PreviewActivation} from '../../src/application/workspace/previewActivation';
import {createPreviewSubmission} from '../../src/application/tasks/previewIdentity';
import type {
  WorkerAdapter,
  ExecutionIdentity,
  TaskRequest,
} from '../../src/application/tasks/contracts';
import {request, artifact, FakeClock} from './task-fixtures';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
function setup(foregroundCleanup: () => void | Promise<void> = () => {}) {
  const sessions = new DocumentSessions();
  for (const id of ['A', 'B', 'C']) sessions.open(request('fixture', id).document);
  const cache = new MemoryPreviewCache(),
    lookup = vi.spyOn(cache, 'lookup'),
    generated = vi.fn();
  let version = 1;
  const coordinator = new PreviewActivation(
    sessions,
    new FakeClock(),
    () => version,
    cache,
    () => {
      generated();
      return undefined;
    },
  );
  type Run = {input: TaskRequest; identity: ExecutionIdentity; send: (raw: unknown) => void};
  const runs: Record<'foreground' | 'background', Run[]> = {foreground: [], background: []},
    stops: Record<'foreground' | 'background', string[]> = {foreground: [], background: []};
  for (const role of ['foreground', 'background'] as const) {
    const port: WorkerAdapter = {
      id: role,
      generation: 1,
      cancellation: 'cooperative',
      supportedKinds: ['preview.flow', 'preview.a4'],
      start: (input, identity, send, resources) => {
        if (role === 'foreground') resources.register('fixture-host', 'host', 8, foregroundCleanup);
        runs[role].push({input, identity, send});
      },
      stop: (identity) => {
        stops[role].push(identity.task.taskId);
      },
    };
    coordinator.scheduler.install(role, port);
  }
  const send = (
    role: 'foreground' | 'background',
    type: 'result' | 'stop-ack',
    index = runs[role].length - 1,
  ) => {
    const run = runs[role][index]!;
    run.send(
      type === 'result'
        ? {protocolVersion: 1, execution: run.identity, type, artifact: artifact()}
        : {protocolVersion: 1, execution: run.identity, type, proof: 'cooperative'},
    );
  };
  const background = (id: string) =>
    coordinator.scheduler.enqueuePreview(
      createPreviewSubmission({
        taskId: 'fixture',
        document: sessions.read(id).document,
        previewKind: 'preview.flow',
        role: 'background',
        renderConfigVersion: version,
      }),
    );
  return {
    sessions,
    cache,
    lookup,
    generated,
    coordinator,
    runs,
    stops,
    send,
    background,
    setVersion: (next: number) => {
      version = next;
    },
  };
}
it('invalidates the outgoing run, queues the incoming demand and leaves unrelated background C running', async () => {
  const s = setup();
  const first = s.coordinator.activate('A');
  s.background('C');
  s.coordinator.activate('B');
  expect(s.stops.foreground).toEqual([
    first.foreground?.status === 'accepted' ? first.foreground.taskId : '',
  ]);
  expect(s.stops.background).toEqual([]);
  expect(s.runs.foreground).toHaveLength(1);
  expect(s.runs.background[0]?.input.document.id).toBe('C');
  expect(
    s.coordinator.scheduler
      .snapshot()
      .queue.pending.background.map((p) => ('documentId' in p ? p.documentId : '')),
  ).toEqual(['A']);
  s.send('foreground', 'stop-ack');
  await flush();
  expect(s.runs.foreground[1]?.input.document.id).toBe('B');
  s.sessions.update({...s.sessions.read('A').document, revision: 2, markdown: 'new A'});
  s.send('background', 'result');
  await flush();
  expect(s.runs.background[1]?.input.document.markdown).toBe('new A');
  s.send('foreground', 'result', 0);
  await flush();
  expect(s.generated).toHaveBeenCalledTimes(1);
  expect(s.coordinator.scheduler.snapshot().queue.active).toHaveLength(2);
});
it('INV-PCACHE-5 discards an unfinished background task on activation and restarts both affected documents from scratch', async () => {
  const s = setup();
  s.coordinator.activate('A');
  s.coordinator.activate('B');
  s.send('foreground', 'stop-ack');
  await flush();
  expect(s.runs.background[0]?.input.document.id).toBe('A');
  s.coordinator.activate('A');
  expect(s.stops.background).toEqual([s.runs.background[0]!.identity.task.taskId]);
  expect(s.stops.foreground).toHaveLength(2);
  s.send('background', 'result', 0);
  s.send('foreground', 'result', 1);
  await flush();
  expect(s.generated).not.toHaveBeenCalled();
  expect(s.runs.foreground.at(-1)?.input.document.id).toBe('A');
  expect(s.runs.background.at(-1)?.input.document.id).toBe('B');
  expect(s.runs.foreground.at(-1)?.identity.task.taskId).not.toBe(
    s.runs.foreground[0]?.identity.task.taskId,
  );
});
it('INV-PCACHE-4 returns the same completed cache reference without generating A again', async () => {
  const s = setup();
  s.coordinator.activate('A');
  s.send('foreground', 'result');
  await flush();
  const cached = s.coordinator.currentPreviewReference()?.id;
  s.coordinator.activate('B');
  expect(s.runs.background).toHaveLength(0);
  const back = s.coordinator.activate('A');
  expect(back.cacheReference).toBe(cached);
  expect(back.foreground).toBeUndefined();
  expect(s.sessions.activeDocumentId).toBe('A');
  s.send('foreground', 'stop-ack');
  await flush();
  expect(s.runs.foreground).toHaveLength(2);
  expect(s.runs.background.at(-1)?.input.document.id).toBe('B');
});
it('removes an incoming pending background task while C continues and preserves FIFO for other work', async () => {
  const s = setup();
  s.coordinator.activate('A');
  s.background('C');
  s.coordinator.activate('B');
  s.send('foreground', 'stop-ack');
  await flush();
  s.coordinator.activate('A');
  expect(s.stops.background).toEqual([]);
  expect(
    s.coordinator.scheduler
      .snapshot()
      .queue.pending.background.map((p) => ('documentId' in p ? p.documentId : '')),
  ).toEqual(['B']);
  s.send('background', 'result');
  await flush();
  expect(s.runs.background[1]?.input.document.id).toBe('B');
});
it('INV-PCACHE-1/INV-PCACHE-2/INV-PCACHE-3 uses Markdown hash, mode and configuration version for cache lookup', async () => {
  const s = setup();
  s.coordinator.activate('A');
  s.send('foreground', 'result');
  await flush();
  s.coordinator.activate('B');
  s.sessions.update({...s.sessions.read('A').document, revision: 2, markdown: 'changed'});
  const changed = s.coordinator.activate('A');
  expect(changed.cacheReference).toBeUndefined();
  expect(changed.foreground?.status).toBe('accepted');
  s.send('foreground', 'stop-ack');
  await flush();
  s.send('foreground', 'result');
  await flush();
  s.setVersion(2);
  expect(s.coordinator.activate('A').cacheReference).toBeUndefined();
  expect(s.coordinator.activate('A', 'preview.a4').cacheReference).toBeUndefined();
  const keys = s.lookup.mock.calls.map(([k]) => k);
  expect(keys.some((k) => k.renderConfigVersion === 2 && k.previewKind === 'preview.a4')).toBe(
    true,
  );
  expect(new Set(keys.filter((k) => k.documentId === 'A').map((k) => k.mdHash)).size).toBe(2);
});
it('does not cancel or duplicate the same pending or running demand', async () => {
  const s = setup();
  s.coordinator.activate('A');
  expect(s.coordinator.activate('A').unchanged).toBe(true);
  s.coordinator.activate('B');
  expect(s.coordinator.activate('B').unchanged).toBe(true);
  expect(s.stops.foreground).toHaveLength(1);
  s.send('foreground', 'stop-ack');
  await flush();
  expect(s.coordinator.activate('B').unchanged).toBe(true);
  expect(s.runs.foreground).toHaveLength(2);
});
it('leaves activation untouched when source or cache query fails', () => {
  const s = setup();
  s.coordinator.activate('A');
  expect(() => s.coordinator.activate('missing')).toThrow();
  s.lookup.mockImplementationOnce(() => {
    throw new Error('lookup failed');
  });
  expect(() => s.coordinator.activate('B')).toThrow('lookup failed');
  expect(s.sessions.activeDocumentId).toBe('A');
  expect(s.stops.foreground).toEqual([]);
});
it('projects closed sessions without retaining their pending work or touching C', async () => {
  const s = setup();
  s.coordinator.activate('A');
  s.background('C');
  s.coordinator.activate('B');
  s.sessions.close('A', true);
  s.coordinator.activate('B');
  expect(s.coordinator.scheduler.snapshot().queue.pending.background).toEqual([]);
  expect(s.stops.background).toEqual([]);
  s.send('foreground', 'stop-ack');
  await flush();
  expect(s.runs.foreground.at(-1)?.input.kind).toBe('preview.flow');
});
it('keeps workspace composition pure and lower-level modules independent', () => {
  expect(
    checkModuleSource(
      'src/application/workspace/example.ts',
      "import '../sessions/documentSessions'; import '../tasks/roleScheduler'",
    ),
  ).toEqual([]);
  for (const source of [
    "import '../../core/platform/web/exportService'",
    "document.createElement('div')",
    "import React from 'react'",
  ])
    expect(
      checkModuleSource('src/application/workspace/example.ts', source).length,
    ).toBeGreaterThan(0);
  for (const file of ['src/application/sessions/example.ts', 'src/application/tasks/example.ts'])
    expect(
      checkModuleSource(file, "import '../workspace/previewActivation'").length,
    ).toBeGreaterThan(0);
});

it('cancels every pending mode for the incoming document, without stopping C', () => {
  const s = setup();
  s.coordinator.activate('A');
  s.background('C');
  for (const previewKind of ['preview.flow', 'preview.a4'] as const)
    s.coordinator.scheduler.enqueuePreview(
      createPreviewSubmission({
        taskId: 'fixture',
        document: s.sessions.read('B').document,
        previewKind,
        role: 'background',
        renderConfigVersion: 1,
      }),
    );
  s.coordinator.activate('B');
  expect(
    s.coordinator.scheduler
      .snapshot()
      .queue.pending.background.map((p) => ('documentId' in p ? p.documentId : '')),
  ).toEqual(['A']);
  expect(s.stops.background).toEqual([]);
});
it('does not reuse the foreground before cleanup or cache a discarded completion', async () => {
  let release = () => {};
  const cleaning = new Promise<void>((resolve) => {
    release = resolve;
  });
  const s = setup(() => cleaning);
  s.coordinator.activate('A');
  s.send('foreground', 'result');
  s.coordinator.activate('B');
  await flush();
  expect(s.runs.foreground).toHaveLength(1);
  expect(s.generated).not.toHaveBeenCalled();
  release();
  await flush();
  expect(s.runs.foreground[1]?.input.document.id).toBe('B');
  expect(s.generated).not.toHaveBeenCalled();
});
it('can retry a failed current demand and validates low-level projection before mutation', async () => {
  const s = setup();
  s.coordinator.activate('A');
  expect(() => s.coordinator.scheduler.activateDocument('missing', ['A'])).toThrow();
  expect(s.stops.foreground).toEqual([]);
  s.generated.mockImplementationOnce(() => {
    throw new Error('generation rejected');
  });
  s.send('foreground', 'result');
  await flush();
  expect(s.coordinator.activate('A').foreground?.status).toBe('accepted');
  expect(s.runs.foreground).toHaveLength(2);
});

it('regenerates a completed current demand when its cache reference has been evicted', async () => {
  const s = setup();
  s.coordinator.activate('A');
  s.send('foreground', 'result');
  await flush();
  s.cache.invalidate();
  const retry = s.coordinator.activate('A');
  expect(retry.unchanged).toBe(false);
  expect(retry.foreground?.status).toBe('accepted');
  expect(s.runs.foreground).toHaveLength(2);
});

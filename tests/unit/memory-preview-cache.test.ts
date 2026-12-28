// @vitest-environment node
import {it, expect} from 'vitest';
import {Buffer} from 'node:buffer';
import {MemoryPreviewCache} from '../../src/application/previewCache/memoryPreviewCache';
import {DocumentSessions} from '../../src/application/sessions/documentSessions';
import {PreviewActivation} from '../../src/application/workspace/previewActivation';
import {createPreviewSubmission} from '../../src/application/tasks/previewIdentity';
import {taskBudget} from '../../src/application/tasks/budget';
import {request, artifact, FakeClock} from './task-fixtures';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
const key = (
  id = 'A',
  kind: 'preview.flow' | 'preview.a4' = 'preview.flow',
  version = 1,
  markdown = '# Test',
) =>
  createPreviewSubmission({
    taskId: 'fixture',
    document: {...request('fixture', id).document, markdown},
    previewKind: kind,
    role: 'foreground',
    renderConfigVersion: version,
  }).cacheKey;
const put = (cache: MemoryPreviewCache, id: string) => {
  const reference = cache.put(key(id), artifact());
  if (!reference) throw new Error('Unexpected rejection');
  return reference;
};
it('INV-PCACHE-1 matches exact document, mode, Markdown hash and configuration, independent of revisions', () => {
  const c = new MemoryPreviewCache(),
    a = put(c, 'A');
  expect(c.lookup(key())).toBe(a);
  for (const k of [
    key('B'),
    key('A', 'preview.a4'),
    key('A', 'preview.flow', 2),
    key('A', 'preview.flow', 1, '# Test\r\n'),
  ])
    expect(c.lookup(k)).toBeUndefined();
  expect(c.resolve(a)?.artifact.content).toBe('<h1>Test</h1>');
  expect(c.stats().entries).toBe(1);
});
it('owns and freezes complete candidate data and uses shared immutable artifact reads', () => {
  const c = new MemoryPreviewCache(),
    k = key(),
    input = artifact(),
    reference = c.put(k, input)!;
  input.content = 'changed';
  k.documentId = 'external';
  const first = c.resolve(reference)!;
  expect(first.artifact.content).toBe('<h1>Test</h1>');
  expect(c.resolve(reference)?.artifact).toBe(first.artifact);
  expect(Object.isFrozen(first.artifact.sourceMap)).toBe(true);
  expect(Object.isFrozen(reference.key)).toBe(true);
  expect(() => Reflect.set(first.artifact, 'content', 'bad')).not.toThrow();
  expect(first.artifact.content).toBe('<h1>Test</h1>');
});
it('INV-PCACHE-6 evicts least recently used entries and refreshes order on lookup and resolve', () => {
  const c = new MemoryPreviewCache({entries: 2}),
    a = put(c, 'A'),
    b = put(c, 'B');
  c.lookup(key('A'));
  put(c, 'C');
  expect(c.resolve(b)).toBeUndefined();
  c.resolve(a);
  put(c, 'D');
  expect(c.lookup(key('C'))).toBeUndefined();
  expect(c.lookup(key('A'))).toBe(a);
});
it('accounts serialized UTF-8 bytes and evicts to satisfy the total byte limit', () => {
  const sample = new MemoryPreviewCache(),
    input = {...artifact(), content: '中文🌿'},
    r = sample.put(key(), input)!,
    serialized = JSON.stringify({reference: r, artifact: input}),
    bytes = Buffer.byteLength(serialized, 'utf8');
  expect(bytes).toBeGreaterThan(serialized.length);
  expect(sample.stats().estimatedBytes).toBe(bytes);
  const c = new MemoryPreviewCache({totalBytes: bytes * 2 + 50});
  const a = put(c, 'A');
  put(c, 'B');
  put(c, 'C');
  expect(c.resolve(a)).toBeUndefined();
  expect(c.stats().estimatedBytes).toBeLessThanOrEqual(bytes * 2 + 50);
});
it('INV-PCACHE-7 rejects oversized or blocked admissions without destructive partial eviction', () => {
  const c = new MemoryPreviewCache({entries: 1}),
    a = put(c, 'A');
  c.setActive(a);
  expect(c.put(key('B'), artifact())).toBeUndefined();
  expect(c.resolve(a)).toBeDefined();
  expect(c.stats().entries).toBe(1);
  const small = new MemoryPreviewCache({entryBytes: 1});
  expect(small.put(key(), artifact())).toBeUndefined();
  expect(small.stats().estimatedBytes).toBe(0);
  expect(new MemoryPreviewCache({entries: 0}).put(key(), artifact())).toBeUndefined();
  expect(() => new MemoryPreviewCache({entries: NaN})).toThrow();
});
it('protects the active entry from LRU and retains invalid active bytes until release', () => {
  const c = new MemoryPreviewCache({entries: 2}),
    a = put(c, 'A');
  c.setActive(a);
  const b = put(c, 'B');
  put(c, 'C');
  expect(c.resolve(a)).toBeDefined();
  expect(c.resolve(b)).toBeUndefined();
  const bytes = c.stats().estimatedBytes;
  c.invalidate('A');
  expect(c.lookup(key('A'))).toBeUndefined();
  expect(c.resolve(a)).toBeUndefined();
  expect(c.stats().estimatedBytes).toBe(bytes);
  expect(c.evict(a)).toBe(false);
  c.setActive(undefined);
  expect(c.stats().entries).toBe(1);
  expect(c.stats().estimatedBytes).toBeLessThan(bytes);
});
it('INV-PCACHE-2 invalidates by document and mode and never resurrects an expired reference', () => {
  const c = new MemoryPreviewCache(),
    a = put(c, 'A'),
    a4 = c.put(key('A', 'preview.a4'), artifact())!,
    b = put(c, 'B');
  c.invalidate('A', 'preview.flow');
  const next = put(c, 'A');
  expect(next.id).not.toBe(a.id);
  expect(c.resolve(a)).toBeUndefined();
  expect(c.resolve(a4)).toBeDefined();
  expect(c.resolve(b)).toBeDefined();
  expect(c.evict(next)).toBe(true);
  expect(() => c.setActive(next)).toThrow('expired');
  c.invalidate();
  expect(c.stats().estimatedBytes).toBe(0);
});
it('INV-PCACHE-4 reuses an existing valid key and rejects malformed candidates without evicting data', () => {
  const c = new MemoryPreviewCache(),
    a = put(c, 'A');
  expect(c.put(key(), artifact())).toBe(a);
  expect(() => c.put(key('B'), {...artifact(), encoding: 'invalid'} as never)).toThrow();
  expect(c.lookup(key())).toBe(a);
  expect(c.stats().entries).toBe(1);
  expect(new MemoryPreviewCache().stats()).toMatchObject({entries: 0, estimatedBytes: 0});
  expect(taskBudget.memory.cacheEntries).toBe(16);
});
it('stores only expirable references in sessions without altering draft, undo or positions', () => {
  const sessions = new DocumentSessions(),
    doc = request().document;
  sessions.open(doc);
  sessions.update({...doc, revision: 2, markdown: 'draft'});
  sessions.setPosition(doc.id, {
    selectionStart: 1,
    selectionEnd: 2,
    editorScrollLeft: 0,
    previewScrollTop: 50,
  });
  const c = new MemoryPreviewCache({entries: 1}),
    a = put(c, 'A');
  sessions.setPreviewReference('A', 'preview.flow', a);
  put(c, 'B');
  const view = sessions.read('A');
  expect(c.resolve(view.previewReferences['preview.flow']!)).toBeUndefined();
  expect(view).toMatchObject({
    dirty: true,
    canUndo: true,
    position: {previewScrollTop: 50},
    document: {markdown: 'draft'},
  });
  expect('artifact' in view.previewReferences['preview.flow']!).toBe(false);
  sessions.undo('A');
  expect(sessions.read('A').document.markdown).toBe(doc.markdown);
  expect(() => sessions.setPreviewReference('A', 'preview.a4', a)).toThrow();
  sessions.setPreviewReference('A', 'preview.flow', undefined);
  expect(sessions.read('A').previewReferences).toEqual({});
});
it('adapts to the existing synchronous activation lookup without implementing task completion', () => {
  const sessions = new DocumentSessions();
  sessions.open(request().document);
  const c = new MemoryPreviewCache(),
    a = put(c, 'A');
  sessions.setPreviewReference('A', 'preview.flow', a);
  const activation = new PreviewActivation(
    sessions,
    new FakeClock(),
    () => 1,
    c,
    () => undefined,
  );
  expect(activation.activate('A').cacheReference).toBe(a.id);
  c.invalidate('A');
  expect(activation.activate('A').cacheReference).toBeUndefined();
  expect(sessions.read('A').previewReferences['preview.flow']?.id).toBe(a.id);
});
it('constrains cache dependencies and permits sessions to import only reference contracts', () => {
  for (const source of [
    "import '../sessions/documentSessions'",
    "import '../tasks/roleScheduler'",
    "document.createElement('div')",
    "import React from 'react'",
  ])
    expect(
      checkModuleSource('src/application/previewCache/sample.ts', source).length,
    ).toBeGreaterThan(0);
  expect(
    checkModuleSource(
      'src/application/previewCache/sample.ts',
      "import '../tasks/contracts'; import '../tasks/budget'",
    ),
  ).toEqual([]);
  expect(
    checkModuleSource(
      'src/application/sessions/sample.ts',
      "import type {PreviewReference} from '../previewCache/contracts'",
    ),
  ).toEqual([]);
  expect(
    checkModuleSource(
      'src/application/sessions/sample.ts',
      "import '../previewCache/memoryPreviewCache'",
    ).length,
  ).toBeGreaterThan(0);
});

it('keeps eligible LRU entries when an active entry still prevents admission after all possible evictions', () => {
  const c = new MemoryPreviewCache({totalBytes: 3000}),
    large = {...artifact(), content: 'x'.repeat(1500)},
    a = c.put(key('A'), large)!;
  c.setActive(a);
  const b = put(c, 'B'),
    before = c.stats();
  expect(c.put(key('C'), large)).toBeUndefined();
  expect(c.stats()).toEqual(before);
  expect(c.resolve(b)).toBeDefined();
});
it('releases invalid active storage only on pointer replacement and preserves it after invalid pin attempts', () => {
  const c = new MemoryPreviewCache(),
    a = put(c, 'A'),
    b = put(c, 'B');
  c.setActive(a);
  c.invalidate('A');
  expect(() => c.setActive(a)).toThrow();
  expect(c.stats().activeReferenceId).toBe(a.id);
  c.setActive(b);
  expect(c.stats()).toMatchObject({entries: 1, validEntries: 1, activeReferenceId: b.id});
  expect(c.resolve(a)).toBeUndefined();
});

import {readFile} from 'node:fs/promises';
import {afterEach, describe, expect, it, vi} from 'vitest';
import type {DocumentRecord} from '@marklflow/engine/model';

import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {
  DEFAULT_WORKSPACE_SESSION,
  MAX_OPEN_DOCUMENTS,
  WORKSPACE_SESSION_RAW_MAX_LEN,
  createMemoryWorkspaceSessionPort,
  normalizeWorkspaceSession,
  parseWorkspaceSession,
  planStartupSessionRestore,
  serializeWorkspaceSession,
  type WorkspaceSessionSnapshot,
} from '../../src/application/workbench/sessionPort';
import {
  WORKSPACE_SESSION_KEY,
  readWorkspaceSession,
  webWorkspaceSessionPort,
  writeWorkspaceSession,
} from '../../src/platform/web/workspaceSession';

const doc = (id: string) => ({id}) as unknown as DocumentRecord;

describe('workspace session pure port & web adapter', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('keeps sessionPort pure and blocks UI components from importing Web session adapter directly', async () => {
    const pureFile = 'src/application/workbench/sessionPort.ts';
    const source = await readFile(pureFile, 'utf8');
    expect(checkModuleSource(pureFile, source)).toEqual([]);
    expect(checkModuleSource(pureFile, 'const x = localStorage.getItem("k");')).not.toEqual([]);
    expect(checkModuleSource(pureFile, 'const db = indexedDB.open("x");')).not.toEqual([]);

    expect(
      checkModuleSource(
        'src/components/workspace/ResizablePanes.tsx',
        'import {webWorkspaceSessionPort} from "@/src/platform/web/workspaceSession";',
      ),
    ).not.toEqual([]);
  });

  it('falls back to default session on missing, oversized, malformed, or unsupported-version payloads', () => {
    expect(parseWorkspaceSession(null)).toEqual(DEFAULT_WORKSPACE_SESSION);
    expect(parseWorkspaceSession('')).toEqual(DEFAULT_WORKSPACE_SESSION);
    expect(parseWorkspaceSession('{broken json')).toEqual(DEFAULT_WORKSPACE_SESSION);
    expect(parseWorkspaceSession('[]')).toEqual(DEFAULT_WORKSPACE_SESSION);
    expect(parseWorkspaceSession('"text"')).toEqual(DEFAULT_WORKSPACE_SESSION);
    expect(parseWorkspaceSession(JSON.stringify({version: 2, openDocumentIds: ['a']}))).toEqual(
      DEFAULT_WORKSPACE_SESSION,
    );
    expect(parseWorkspaceSession('x'.repeat(WORKSPACE_SESSION_RAW_MAX_LEN + 1))).toEqual(
      DEFAULT_WORKSPACE_SESSION,
    );
  });

  it('round-trips valid snapshots, normalizes orphans/duplicates, and enforces 32-tab cap', () => {
    const snapshot: WorkspaceSessionSnapshot = {
      version: 1,
      openDocumentIds: ['doc-a', 'doc-b', 'doc-c'],
      activeDocumentId: 'doc-b',
      previewModes: {'doc-a': 'a4', 'doc-b': 'flow'},
      sidebarOpen: false,
    };
    const encoded = serializeWorkspaceSession(snapshot);
    expect(parseWorkspaceSession(encoded)).toEqual(snapshot);

    const manyIds = Array.from({length: 40}, (_, index) => `doc-${index}`);
    const normalized = normalizeWorkspaceSession({
      openDocumentIds: ['', 'doc-0', ...manyIds, 'doc-1'],
      activeDocumentId: 'missing-id',
      previewModes: {
        'doc-0': 'a4',
        'doc-39': 'a4',
        orphan: 'flow',
      },
      sidebarOpen: true,
    });
    expect(normalized.openDocumentIds).toHaveLength(MAX_OPEN_DOCUMENTS);
    expect(normalized.openDocumentIds[0]).toBe('doc-0');
    expect(normalized.openDocumentIds[MAX_OPEN_DOCUMENTS - 1]).toBe(
      `doc-${MAX_OPEN_DOCUMENTS - 1}`,
    );
    expect(normalized.activeDocumentId).toBe('doc-0');
    expect(normalized.previewModes).toEqual({'doc-0': 'a4'});
  });

  it('isolates single-field corruption without discarding valid sibling fields', () => {
    const parsed = parseWorkspaceSession(
      JSON.stringify({
        version: 1,
        openDocumentIds: ['doc-1', 42, '', 'doc-2', 'doc-1'],
        activeDocumentId: 'doc-2',
        previewModes: {'doc-1': 'a4', 'doc-2': 'invalid', 'doc-3': 'flow'},
        sidebarOpen: 'not-a-boolean',
      }),
    );
    expect(parsed).toEqual({
      version: 1,
      openDocumentIds: ['doc-1', 'doc-2'],
      activeDocumentId: 'doc-2',
      previewModes: {'doc-1': 'a4'},
      sidebarOpen: DEFAULT_WORKSPACE_SESSION.sidebarOpen,
    });
  });

  it('keeps dock placement out of the session snapshot entirely', () => {
    // **位置不持久化** ✓（用户裁决：刷新即回默认 ✓）：快照没有 dock 字段 ✓；
    // 旧构建写进来的 dock 键被宽容解析丢弃 ✓ 其余现场照常恢复 ✓。
    const legacy = parseWorkspaceSession(
      JSON.stringify({
        version: 1,
        openDocumentIds: ['doc-a'],
        activeDocumentId: 'doc-a',
        previewModes: {},
        sidebarOpen: true,
        dock: {edge: 'right', offset: 200},
      }),
    );
    expect('dock' in legacy).toBe(false);
    expect(legacy.openDocumentIds).toEqual(['doc-a']);

    const snapshot: WorkspaceSessionSnapshot = {
      version: 1,
      openDocumentIds: ['doc-a'],
      activeDocumentId: 'doc-a',
      previewModes: {},
      sidebarOpen: true,
    };
    const encoded = serializeWorkspaceSession(snapshot);
    expect(encoded).not.toContain('dock');
    expect(parseWorkspaceSession(encoded)).toEqual(snapshot);
  });

  it('plans startup restore with live-library filtering, active tab selection, and documents[0] fallback', () => {
    expect(planStartupSessionRestore([])).toEqual({
      documentsToOpen: [],
      activeDocumentId: undefined,
      previewModes: [],
    });

    const docs = [doc('a'), doc('b'), doc('c')];
    expect(planStartupSessionRestore(docs)).toEqual({
      documentsToOpen: [docs[0]],
      activeDocumentId: 'a',
      previewModes: [],
    });

    const restored = planStartupSessionRestore(docs, {
      version: 1,
      openDocumentIds: ['deleted-1', 'c', 'a', 'c'],
      activeDocumentId: 'a',
      previewModes: {a: 'a4', 'deleted-1': 'a4', b: 'a4', c: 'flow'},
      sidebarOpen: false,
    });
    expect(restored.documentsToOpen.map((item) => item.id)).toEqual(['c', 'a']);
    expect(restored.activeDocumentId).toBe('a');
    expect(restored.previewModes).toEqual([
      {id: 'c', mode: 'flow'},
      {id: 'a', mode: 'a4'},
    ]);

    // When activeDocumentId was deleted, fall back to the first surviving restored tab.
    const activeDeleted = planStartupSessionRestore(docs, {
      version: 1,
      openDocumentIds: ['b', 'c'],
      activeDocumentId: 'gone',
      previewModes: {},
      sidebarOpen: true,
    });
    expect(activeDeleted.documentsToOpen.map((item) => item.id)).toEqual(['b', 'c']);
    expect(activeDeleted.activeDocumentId).toBe('b');

    // When all saved tabs are gone from the library, fall back to documents[0].
    const allStale = planStartupSessionRestore(docs, {
      version: 1,
      openDocumentIds: ['gone-1', 'gone-2'],
      activeDocumentId: 'gone-1',
      previewModes: {'gone-1': 'a4'},
      sidebarOpen: false,
    });
    expect(allStale.documentsToOpen.map((item) => item.id)).toEqual(['a']);
    expect(allStale.activeDocumentId).toBe('a');
    expect(allStale.previewModes).toEqual([]);
  });

  it('supports memory WorkspaceSessionPort with normalization and defensive copies', () => {
    const port = createMemoryWorkspaceSessionPort({
      openDocumentIds: ['a', 'b', 'a'],
      activeDocumentId: 'missing',
      previewModes: {a: 'a4', orphan: 'flow'},
      sidebarOpen: false,
    });
    const first = port.read();
    expect(first).toEqual({
      version: 1,
      openDocumentIds: ['a', 'b'],
      activeDocumentId: 'a',
      previewModes: {a: 'a4'},
      sidebarOpen: false,
    });

    port.write({
      version: 1,
      openDocumentIds: ['b'],
      activeDocumentId: 'b',
      previewModes: {a: 'a4', b: 'flow'},
      sidebarOpen: true,
    });
    expect(port.read()).toEqual({
      version: 1,
      openDocumentIds: ['b'],
      activeDocumentId: 'b',
      previewModes: {b: 'flow'},
      sidebarOpen: true,
    });
  });

  it('persists under markflow_session_v1 in Web adapter and tolerates storage errors', () => {
    const sample: WorkspaceSessionSnapshot = {
      version: 1,
      openDocumentIds: ['doc-2', 'doc-1'],
      activeDocumentId: 'doc-1',
      previewModes: {'doc-2': 'a4'},
      sidebarOpen: false,
    };
    writeWorkspaceSession(sample);
    expect(localStorage.getItem(WORKSPACE_SESSION_KEY)).not.toBeNull();
    expect(webWorkspaceSessionPort.read()).toEqual(sample);

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    expect(readWorkspaceSession()).toEqual(DEFAULT_WORKSPACE_SESSION);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(() => webWorkspaceSessionPort.write(sample)).not.toThrow();
  });
});

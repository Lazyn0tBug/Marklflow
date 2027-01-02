import {afterEach, describe, expect, it, vi} from 'vitest';
import {createInitialDocument} from '@marklflow/engine';
import type {DocumentRecord, RecoveryEntry} from '@marklflow/engine/model';
import {createMemoryDocumentRepository} from '@/src/application/workspace/documentStorePort';
import {
  DEFAULT_WORKBENCH_PREFERENCES,
  serializeWorkbenchPreferences,
  type PreferencesPort,
} from '@/src/application/workbench/preferencesPort';
import {
  DEFAULT_WORKSPACE_SESSION,
  serializeWorkspaceSession,
  type WorkspaceSessionPort,
} from '@/src/application/workbench/sessionPort';
import {defaultPreferencesPort} from '@/src/platform/preferences';
import {defaultWorkspaceSessionPort} from '@/src/platform/workspaceSession';
import {
  WORKSPACE_BOOTSTRAP_GLOBAL,
  createDesktopPreferencesPort,
  createDesktopWorkspaceSessionPort,
  createNativeDocumentRepository,
  hasNativeWorkspaceBootstrap,
  readWorkspaceBootstrap,
  type ImportNativeWorkspacePayload,
  type NativeWorkspaceBridge,
  type NativeWorkspaceLoadPayload,
} from '@/src/platform/tauri/workspaceStore';

function makeDoc(id: string, revision: number, markdown: string): DocumentRecord {
  const base = createInitialDocument();
  return {
    ...base,
    id,
    revision,
    markdown,
    meta: {...base.meta, title: `Doc ${id}`},
  };
}

function makeRecovery(key: string): RecoveryEntry {
  return {
    key,
    source: 'native:broken.json',
    capturedAt: '2026-12-24T00:00:00.000Z',
    reason: '损坏 JSON',
    raw: '{broken',
    persistence: 'persisted',
  };
}

function createFakeBridge(initial?: {
  documents?: unknown[];
  recoveries?: unknown[];
  migrated?: boolean;
  warnings?: string[];
}) {
  const docs = new Map<string, unknown>();
  for (const item of initial?.documents ?? []) {
    const id =
      item && typeof item === 'object' && 'id' in item && typeof item.id === 'string'
        ? item.id
        : `unknown-${docs.size}`;
    docs.set(id, item);
  }
  let recoveries = [...(initial?.recoveries ?? [])];
  let migrated = initial?.migrated ?? true;
  const warnings = [...(initial?.warnings ?? [])];
  const kvWrites: Array<{key: 'preferences' | 'session'; valueJson: string}> = [];
  const imports: ImportNativeWorkspacePayload[] = [];
  const deletedIds: string[] = [];

  const bridge: NativeWorkspaceBridge = {
    async loadWorkspace(): Promise<NativeWorkspaceLoadPayload> {
      return {
        documents: [...docs.values()],
        migrated,
        warnings: [...warnings],
      };
    },
    async saveDocument(document: DocumentRecord): Promise<void> {
      docs.set(document.id, document);
    },
    async deleteDocument(documentId: string): Promise<void> {
      deletedIds.push(documentId);
      docs.delete(documentId);
    },
    async listRecoveries(): Promise<unknown[]> {
      return [...recoveries];
    },
    async clearRecoveries(): Promise<void> {
      recoveries = [];
    },
    async importWorkspace(payload: ImportNativeWorkspacePayload): Promise<boolean> {
      imports.push(payload);
      if (migrated) return false;
      for (const doc of payload.documents) {
        if (!docs.has(doc.id)) docs.set(doc.id, doc);
      }
      recoveries.push(...payload.recoveries);
      migrated = true;
      return true;
    },
    async writeKv(key: 'preferences' | 'session', valueJson: string): Promise<void> {
      kvWrites.push({key, valueJson});
    },
  };

  return {bridge, docs, imports, deletedIds, kvWrites};
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, WORKSPACE_BOOTSTRAP_GLOBAL);
});

describe('createNativeDocumentRepository', () => {
  it('loads valid native documents, filters malformed records, and guards revision monotonicity', async () => {
    const valid = makeDoc('doc-a', 2, '# Native');
    const fake = createFakeBridge({
      documents: [valid, {id: 'bad-doc', revision: 'not-a-number'}],
      migrated: true,
    });
    const legacyLoad = vi.fn();
    const repo = createNativeDocumentRepository({
      bridge: fake.bridge,
      legacyRepository: {
        load: legacyLoad,
        save: vi.fn(),
        delete: vi.fn(),
        recoveries: vi.fn(),
        clearRecoveries: vi.fn(),
      },
    });

    const loaded = await repo.load();
    expect(legacyLoad).not.toHaveBeenCalled();
    expect(loaded.documents).toEqual([valid]);
    expect(loaded.canInitialize).toBe(false);
    expect(loaded.warnings.length).toBe(1);

    // Stale revision is rejected locally before IPC.
    await expect(repo.save(makeDoc('doc-a', 1, '# Stale'))).rejects.toThrow('拒绝过期修订保存');
    // Same revision with changed markdown is rejected as conflict.
    await expect(repo.save(makeDoc('doc-a', 2, '# Conflict'))).rejects.toThrow('修订冲突');

    // Newer revision succeeds and persists.
    const next = makeDoc('doc-a', 3, '# Updated');
    await repo.save(next);
    expect(fake.docs.get('doc-a')).toEqual(next);

    // Delete calls native command and clears local revision tracking.
    await repo.delete('doc-a');
    expect(fake.deletedIds).toEqual(['doc-a']);
    await expect(repo.save(makeDoc('doc-a', 1, '# Fresh'))).resolves.toBeUndefined();
  });

  it('runs idempotent first-run migration when migrated is false and skips on subsequent loads', async () => {
    const existingNative = makeDoc('doc-1', 5, '# Native newer');
    const legacyOlder = makeDoc('doc-1', 1, '# Legacy older');
    const legacySecond = makeDoc('doc-2', 2, '# Legacy second');
    const legacyRecovery = makeRecovery('markflow-recovery:legacy:1');

    const fake = createFakeBridge({
      documents: [existingNative],
      migrated: false,
    });
    const legacyRepo = createMemoryDocumentRepository(
      [legacyOlder, legacySecond],
      [legacyRecovery],
    );

    const repo = createNativeDocumentRepository({
      bridge: fake.bridge,
      legacyRepository: legacyRepo,
      readLegacyPreferences: () => '{"version":1,"softWrap":false}',
      readLegacySession: () => '{"version":1,"openDocumentIds":["doc-2"]}',
    });

    const first = await repo.load();
    expect(fake.imports).toHaveLength(1);
    expect(fake.imports[0]?.preferencesJson).toBe('{"version":1,"softWrap":false}');
    expect(fake.imports[0]?.sessionJson).toBe('{"version":1,"openDocumentIds":["doc-2"]}');
    expect(first.documents.map((doc) => doc.id).sort()).toEqual(['doc-1', 'doc-2']);
    expect(first.documents.find((doc) => doc.id === 'doc-1')?.revision).toBe(5);
    expect(await repo.recoveries()).toEqual([legacyRecovery]);

    // Second load sees migrated=true and does not import again.
    await repo.load();
    expect(fake.imports).toHaveLength(1);

    await repo.clearRecoveries();
    expect(await repo.recoveries()).toEqual([]);
  });

  it('allows empty-library initialization when native workspace is empty and warning-free', async () => {
    const fake = createFakeBridge({documents: [], migrated: false});
    const failingLegacy = {
      load: vi.fn().mockRejectedValue(new Error('IndexedDB restricted')),
      save: vi.fn(),
      delete: vi.fn(),
      recoveries: vi.fn().mockRejectedValue(new Error('IndexedDB restricted')),
      clearRecoveries: vi.fn(),
    };
    const repo = createNativeDocumentRepository({
      bridge: fake.bridge,
      legacyRepository: failingLegacy,
      readLegacyPreferences: () => null,
      readLegacySession: () => null,
    });

    const loaded = await repo.load();
    expect(loaded).toEqual({documents: [], canInitialize: true, warnings: []});
    expect(fake.imports).toHaveLength(1);
  });
});

describe('Frame-0 workspace bootstrap and desktop KV ports', () => {
  it('parses frozen bootstrap global and ignores malformed payloads', () => {
    expect(hasNativeWorkspaceBootstrap()).toBe(false);
    expect(readWorkspaceBootstrap()).toBeUndefined();

    Reflect.set(globalThis, WORKSPACE_BOOTSTRAP_GLOBAL, {preferences: 123});
    expect(hasNativeWorkspaceBootstrap()).toBe(false);

    Reflect.set(
      globalThis,
      WORKSPACE_BOOTSTRAP_GLOBAL,
      Object.freeze({preferences: '{"version":1}', session: null}),
    );
    expect(hasNativeWorkspaceBootstrap()).toBe(true);
    expect(readWorkspaceBootstrap()).toEqual({preferences: '{"version":1}', session: null});
  });

  it('desktop preferences port reads native bootstrap first, falls back when null, and writes through', () => {
    const nativeWrites: string[] = [];
    const mirrored: string[] = [];
    const fallbackPort: PreferencesPort = {
      readAll: () => ({...DEFAULT_WORKBENCH_PREFERENCES, softWrap: false}),
      readSoftWrap: () => false,
      writeSoftWrap: vi.fn(),
      readContentMaxWidth: () => DEFAULT_WORKBENCH_PREFERENCES.contentMaxWidth,
      writeContentMaxWidth: vi.fn(),
      readSyncScroll: () => DEFAULT_WORKBENCH_PREFERENCES.syncScroll,
      writeSyncScroll: vi.fn(),
      readFullscreenChrome: () => DEFAULT_WORKBENCH_PREFERENCES.fullscreenChrome,
      writeFullscreenChrome: vi.fn(),
      readSplitRatio: () => DEFAULT_WORKBENCH_PREFERENCES.splitRatio,
      writeSplitRatio: vi.fn(),
      readTheme: () => DEFAULT_WORKBENCH_PREFERENCES.theme,
      writeTheme: vi.fn(),
      readEditorTheme: () => DEFAULT_WORKBENCH_PREFERENCES.editorTheme,
      writeEditorTheme: vi.fn(),
      readTypography: () => DEFAULT_WORKBENCH_PREFERENCES.typography,
      writeTypography: vi.fn(),
    };

    const bootPrefs = serializeWorkbenchPreferences({
      ...DEFAULT_WORKBENCH_PREFERENCES,
      contentMaxWidth: 880,
      syncScroll: false,
      splitRatio: 0.42,
    });

    const desktopFromNative = createDesktopPreferencesPort({
      readBootstrap: () => ({preferences: bootPrefs, session: null}),
      fallbackPort,
      mirrorSerialized: (raw) => mirrored.push(raw),
      writeNativeKv: async (raw) => {
        nativeWrites.push(raw);
      },
    });
    expect(desktopFromNative.readContentMaxWidth()).toBe(880);
    expect(desktopFromNative.readSyncScroll()).toBe(false);
    expect(desktopFromNative.readSplitRatio()).toBe(0.42);

    desktopFromNative.writeSoftWrap(false);
    expect(desktopFromNative.readSoftWrap()).toBe(false);
    expect(mirrored).toHaveLength(1);
    expect(nativeWrites).toHaveLength(1);
    expect(JSON.parse(nativeWrites[0] ?? '{}').softWrap).toBe(false);

    // Null bootstrap slot smoothly falls back to Web/legacy preferences before first write.
    const desktopFallback = createDesktopPreferencesPort({
      readBootstrap: () => ({preferences: null, session: null}),
      fallbackPort,
      mirrorSerialized: vi.fn(),
      writeNativeKv: async () => {},
    });
    expect(desktopFallback.readSoftWrap()).toBe(false);
  });

  it('desktop session port reads native bootstrap synchronously and writes through', () => {
    const nativeWrites: string[] = [];
    const fallbackWrites: unknown[] = [];
    const fallbackPort: WorkspaceSessionPort = {
      read: () => ({...DEFAULT_WORKSPACE_SESSION, sidebarOpen: false}),
      write: (snapshot) => fallbackWrites.push(snapshot),
    };

    const bootSession = serializeWorkspaceSession({
      version: 1,
      openDocumentIds: ['doc-a', 'doc-b'],
      activeDocumentId: 'doc-b',
      previewModes: {'doc-b': 'a4'},
      sidebarOpen: false,
    });

    const port = createDesktopWorkspaceSessionPort({
      readBootstrap: () => ({preferences: null, session: bootSession}),
      fallbackPort,
      writeNativeKv: async (raw) => {
        nativeWrites.push(raw);
      },
    });

    expect(port.read()).toEqual({
      version: 1,
      openDocumentIds: ['doc-a', 'doc-b'],
      activeDocumentId: 'doc-b',
      previewModes: {'doc-b': 'a4'},
      sidebarOpen: false,
    });

    port.write({
      version: 1,
      openDocumentIds: ['doc-a'],
      activeDocumentId: 'doc-a',
      previewModes: {'doc-a': 'flow'},
      sidebarOpen: true,
    });
    expect(port.read().activeDocumentId).toBe('doc-a');
    expect(fallbackWrites).toHaveLength(1);
    expect(nativeWrites).toHaveLength(1);
  });

  it('neutral defaultPreferencesPort and defaultWorkspaceSessionPort switch dynamically with bootstrap global', () => {
    const bootPrefs = serializeWorkbenchPreferences({
      ...DEFAULT_WORKBENCH_PREFERENCES,
      contentMaxWidth: 960,
    });
    const bootSession = serializeWorkspaceSession({
      version: 1,
      openDocumentIds: ['native-tab'],
      activeDocumentId: 'native-tab',
      previewModes: {'native-tab': 'a4'},
      sidebarOpen: false,
    });

    Reflect.set(
      globalThis,
      WORKSPACE_BOOTSTRAP_GLOBAL,
      Object.freeze({preferences: bootPrefs, session: bootSession}),
    );
    expect(defaultPreferencesPort.readContentMaxWidth()).toBe(960);
    expect(defaultWorkspaceSessionPort.read().activeDocumentId).toBe('native-tab');

    Reflect.deleteProperty(globalThis, WORKSPACE_BOOTSTRAP_GLOBAL);
    expect(defaultPreferencesPort.readContentMaxWidth()).toBe(
      DEFAULT_WORKBENCH_PREFERENCES.contentMaxWidth,
    );
    expect(defaultWorkspaceSessionPort.read().activeDocumentId).toBeNull();
  });
});

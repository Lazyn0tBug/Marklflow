import {readFile} from 'node:fs/promises';
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import {createNewDocument} from '@marklflow/engine';
import type {DocumentLoadResult, RecoveryEntry} from '@marklflow/engine/model';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {
  DEFAULT_CONTENT_MAX_WIDTH,
  DEFAULT_EDITOR_THEME_PREFERENCE,
  DEFAULT_SOFT_WRAP,
  DEFAULT_SPLIT_RATIO,
  DEFAULT_SYNC_SCROLL,
  DEFAULT_TYPOGRAPHY_PREFERENCES,
  createMemoryPreferencesPort,
  parseSoftWrapPreference,
  parseSplitPreference,
  parseWorkbenchPreferences,
  serializeSoftWrapPreference,
  serializeSplitPreference,
  serializeThemePreference,
  serializeWorkbenchPreferences,
} from '../../src/application/workbench/preferencesPort';
import {createMemoryDocumentStore} from '../../src/application/workspace/documentStorePort';
import {ResizablePanes} from '../../src/components/workspace/ResizablePanes';

describe('document store & preferences pure ports (S3)', () => {
  it('keeps port modules pure and blocks UI components from importing Web storage/preference adapters', async () => {
    for (const pureFile of [
      'src/application/workspace/documentStorePort.ts',
      'src/application/workbench/preferencesPort.ts',
    ]) {
      const source = await readFile(pureFile, 'utf8');
      expect(checkModuleSource(pureFile, source)).toEqual([]);
      expect(checkModuleSource(pureFile, 'const x = localStorage.getItem("k");')).not.toEqual([]);
      expect(checkModuleSource(pureFile, 'const db = indexedDB.open("x");')).not.toEqual([]);
    }

    const panesSource = await readFile('src/components/workspace/ResizablePanes.tsx', 'utf8');
    expect(checkModuleSource('src/components/workspace/ResizablePanes.tsx', panesSource)).toEqual(
      [],
    );
    for (const forbidden of [
      '@/src/platform/web/workbenchPreferences',
      '@/src/platform/web/documentStore',
      '@/src/platform/web/documentRepository',
    ]) {
      expect(
        checkModuleSource(
          'src/components/workspace/ResizablePanes.tsx',
          `import * as x from ${JSON.stringify(forbidden)}`,
        ),
      ).not.toEqual([]);
    }
  });

  it('supports memory DocumentStorePort lifecycle, startup read once, revision guard, and recoveries', async () => {
    const recovery: RecoveryEntry = {
      key: 'markflow-recovery:test:1',
      source: 'memory:1',
      capturedAt: '2026-12-20T00:00:00.000Z',
      raw: {broken: true},
      reason: 'invalid record',
      persistence: 'session',
    };
    const store = createMemoryDocumentStore([], {
      createInitial: () => createNewDocument('Initial'),
      now: () => '2026-12-20T12:00:00.000Z',
      recoveries: [recovery],
    });

    // Empty store with canInitialize=true seeds an initial document and persists it.
    const first = await store.loadDocuments();
    expect(first.documents).toHaveLength(1);
    const seeded = first.documents[0]!;
    expect(seeded.meta.updatedAt).toBe('2026-12-20T12:00:00.000Z');

    // Subsequent save advances revision and rejects stale revisions.
    await store.saveDocument({...seeded, revision: seeded.revision + 1, markdown: '# Updated'});
    await expect(store.saveDocument({...seeded, revision: 0})).rejects.toThrow('过期修订');

    const listed = await store.getAllDocuments();
    expect(listed[0]?.markdown).toBe('# Updated');

    expect(await store.getStorageRecoveries()).toEqual([recovery]);
    expect(JSON.parse(store.serializeRecoveries({version: 1, entries: [recovery]}))).toEqual({
      version: 1,
      entries: [recovery],
    });
    await store.clearStorageRecoveries();
    expect(await store.getStorageRecoveries()).toEqual([]);

    await store.deleteDocument(seeded.id);
    // Deleting the last doc returns to empty -> re-initializes on next load.
    const afterDelete = await store.loadDocuments();
    expect(afterDelete.documents).toHaveLength(1);
    expect(afterDelete.documents[0]?.id).not.toBe(seeded.id);
  });

  it('consumes takeStartupRead only once when provided to DocumentStorePort', async () => {
    const preloaded = createNewDocument('Preloaded');
    let startup: Promise<DocumentLoadResult> | undefined = Promise.resolve({
      documents: [preloaded],
      canInitialize: false,
      warnings: [],
    });
    const store = createMemoryDocumentStore([createNewDocument('RepoDoc')], {
      createInitial: () => createNewDocument('Fallback'),
      takeStartupRead: () => {
        const current = startup;
        startup = undefined;
        return current;
      },
    });
    expect((await store.loadDocuments()).documents[0]?.meta.title).toBe('Preloaded');
    expect((await store.loadDocuments()).documents[0]?.meta.title).toBe('RepoDoc');
  });

  it('validates and round-trips preferences in pure helpers and memory PreferencesPort', () => {
    expect(parseSoftWrapPreference(null)).toBe(DEFAULT_SOFT_WRAP);
    expect(parseSoftWrapPreference(serializeSoftWrapPreference(false))).toBe(false);
    expect(parseSoftWrapPreference('{broken')).toBe(DEFAULT_SOFT_WRAP);

    expect(parseSplitPreference(null, null)).toBe(DEFAULT_SPLIT_RATIO);
    expect(parseSplitPreference(null, '0.68')).toBe(0.68);
    expect(parseSplitPreference(null, '0.99')).toBe(DEFAULT_SPLIT_RATIO);
    expect(parseSplitPreference(serializeSplitPreference(0.35), '0.68')).toBe(0.35);
    expect(() => serializeSplitPreference(0.95)).toThrow();

    // Unified snapshot round-trip, legacy migration, and per-field fallback.
    expect(
      parseWorkbenchPreferences(null, {
        softWrap: serializeSoftWrapPreference(false),
        legacySplit: '0.66',
        theme: serializeThemePreference({mode: 'light', themeId: 'default'}),
      }),
    ).toEqual({
      version: 1,
      softWrap: false,
      contentMaxWidth: DEFAULT_CONTENT_MAX_WIDTH,
      syncScroll: DEFAULT_SYNC_SCROLL,
      fullscreenChrome: {topBar: false, statusBar: false},
      splitRatio: 0.66,
      theme: {mode: 'light', themeId: 'default'},
      editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
      typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
    });
    const encoded = serializeWorkbenchPreferences({
      version: 1,
      softWrap: false,
      contentMaxWidth: 1440,
      syncScroll: false,
      fullscreenChrome: {topBar: true, statusBar: true},
      splitRatio: 0.42,
      theme: {mode: 'system', themeId: 'default'},
      editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
      typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
    });
    expect(parseWorkbenchPreferences(encoded)).toEqual({
      version: 1,
      softWrap: false,
      contentMaxWidth: 1440,
      syncScroll: false,
      fullscreenChrome: {topBar: true, statusBar: true},
      splitRatio: 0.42,
      theme: {mode: 'system', themeId: 'default'},
      editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
      typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
    });
    // Single corrupted field falls back independently without discarding valid siblings.
    // **缺键与损坏各回落各的** ✓：`fullscreenChrome` 缺键/缺字段都回落默认（只留盘 ✓）。
    expect(
      parseWorkbenchPreferences(
        JSON.stringify({
          version: 1,
          softWrap: false,
          contentMaxWidth: 'invalid',
          syncScroll: false,
          fullscreenChrome: {topBar: true},
          splitRatio: 0.42,
          theme: {mode: 'light', themeId: 'default'},
        }),
      ),
    ).toEqual({
      version: 1,
      softWrap: false,
      contentMaxWidth: DEFAULT_CONTENT_MAX_WIDTH,
      syncScroll: false,
      fullscreenChrome: {topBar: false, statusBar: false},
      splitRatio: 0.42,
      theme: {mode: 'light', themeId: 'default'},
      editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
      typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
    });

    const prefs = createMemoryPreferencesPort({
      softWrap: false,
      contentMaxWidth: 1280,
      syncScroll: false,
      fullscreenChrome: {topBar: false, statusBar: true},
      splitRatio: 0.4,
    });
    expect(prefs.readSoftWrap()).toBe(false);
    expect(prefs.readContentMaxWidth()).toBe(1280);
    expect(prefs.readSyncScroll()).toBe(false);
    expect(prefs.readFullscreenChrome()).toEqual({topBar: false, statusBar: true});
    expect(prefs.readSplitRatio()).toBe(0.4);
    prefs.writeSoftWrap(true);
    prefs.writeContentMaxWidth('full');
    prefs.writeSyncScroll(true);
    prefs.writeFullscreenChrome({topBar: true, statusBar: true});
    prefs.writeSplitRatio(0.62);
    expect(prefs.readAll()).toEqual({
      version: 1,
      softWrap: true,
      contentMaxWidth: 'full',
      syncScroll: true,
      fullscreenChrome: {topBar: true, statusBar: true},
      splitRatio: 0.62,
      theme: {mode: 'dark', themeId: 'default'},
      editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
      typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
    });
    expect(() => prefs.writeSplitRatio(0.05)).toThrow();
    expect(() => prefs.writeContentMaxWidth(0)).toThrow();
  });

  it('lets ResizablePanes read and persist split ratio through an injected memory port without touching localStorage', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 1200,
      height: 800,
      top: 0,
      left: 0,
      bottom: 800,
      right: 1200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const prefs = createMemoryPreferencesPort({splitRatio: 0.6});

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(
          createElement(ResizablePanes, {
            labelledBy: 'tab-doc',
            onBeforeResize: () => {},
            geometry: {minimumPaneWidth: 200, splitHandleWidth: 8, narrowThreshold: 408},
            splitPreferences: prefs,
            editor: createElement('div', null, 'Editor'),
            preview: createElement('div', null, 'Preview'),
          }),
        );
      });
      const separator = host.querySelector<HTMLElement>('[role="separator"]')!;
      expect(separator).not.toBeNull();
      expect(separator.getAttribute('aria-valuenow')).toBe('60');

      // Press Home to reset split ratio to 0.5 through the injected port.
      await act(async () => {
        separator.dispatchEvent(new KeyboardEvent('keydown', {key: 'Home', bubbles: true}));
      });
      expect(prefs.readSplitRatio()).toBe(0.5);
      expect(getItem).not.toHaveBeenCalled();
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});

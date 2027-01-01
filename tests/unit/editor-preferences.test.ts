import {afterEach, expect, it, vi} from 'vitest';
import {
  DEFAULT_EDITOR_THEME_PREFERENCE,
  DEFAULT_TYPOGRAPHY_PREFERENCES,
  WORKBENCH_PREFERENCES_RAW_MAX_LEN,
} from '@/src/application/workbench/preferencesPort';
import {
  LEGACY_EDITOR_PREFERENCES_KEY,
  WORKBENCH_PREFERENCES_KEY,
  readContentMaxWidthPreference,
  readSoftWrapPreference,
  readSyncScrollPreference,
  readWorkbenchPreferences,
  writeContentMaxWidthPreference,
  writeSoftWrapPreference,
  writeSyncScrollPreference,
} from '@/src/platform/web/workbenchPreferences';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it('persists softWrap, contentMaxWidth, and syncScroll in unified markflow_preferences_v1 with per-field fallback', () => {
  expect(readSoftWrapPreference()).toBe(true);
  expect(readContentMaxWidthPreference()).toBe(1024);
  expect(readSyncScrollPreference()).toBe(true);

  writeSoftWrapPreference(false);
  writeContentMaxWidthPreference('full');
  writeSyncScrollPreference(false);

  expect(readSoftWrapPreference()).toBe(false);
  expect(readContentMaxWidthPreference()).toBe('full');
  expect(readSyncScrollPreference()).toBe(false);
  expect(localStorage.getItem(LEGACY_EDITOR_PREFERENCES_KEY)).toBeNull();

  // Single damaged field falls back to its default without discarding valid siblings.
  localStorage.setItem(
    WORKBENCH_PREFERENCES_KEY,
    JSON.stringify({
      version: 1,
      softWrap: false,
      contentMaxWidth: -100,
      syncScroll: false,
      splitRatio: 0.62,
      theme: {mode: 'light', themeId: 'default'},
    }),
  );
  expect(readWorkbenchPreferences()).toEqual({
    version: 1,
    softWrap: false,
    contentMaxWidth: 1024,
    syncScroll: false,
    fullscreenChrome: {topBar: false, statusBar: false},
    splitRatio: 0.62,
    theme: {mode: 'light', themeId: 'default'},
    editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
    typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
  });

  localStorage.setItem(
    WORKBENCH_PREFERENCES_KEY,
    'x'.repeat(WORKBENCH_PREFERENCES_RAW_MAX_LEN + 1),
  );
  expect(readSoftWrapPreference()).toBe(true);
  localStorage.setItem(WORKBENCH_PREFERENCES_KEY, '{');
  expect(readSoftWrapPreference()).toBe(true);
});

it('migrates legacy markflow_editor_preferences_v1 read-only when unified key is absent', () => {
  const legacy = JSON.stringify({version: 1, softWrap: false});
  localStorage.setItem(LEGACY_EDITOR_PREFERENCES_KEY, legacy);
  expect(readSoftWrapPreference()).toBe(false);
  expect(localStorage.getItem(LEGACY_EDITOR_PREFERENCES_KEY)).toBe(legacy);
  expect(localStorage.getItem(WORKBENCH_PREFERENCES_KEY)).toBeNull();

  // Legacy key with extra field is still rejected by strict legacy parser.
  localStorage.setItem(
    LEGACY_EDITOR_PREFERENCES_KEY,
    JSON.stringify({version: 1, softWrap: false, extra: true}),
  );
  expect(readSoftWrapPreference()).toBe(true);
});

it('keeps the active defaults when local storage is unavailable', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  expect(readSoftWrapPreference()).toBe(true);
  expect(readContentMaxWidthPreference()).toBe(1024);
  expect(readSyncScrollPreference()).toBe(true);
  expect(() => writeSoftWrapPreference(false)).not.toThrow();
  expect(() => writeContentMaxWidthPreference(1280)).not.toThrow();
  expect(() => writeSyncScrollPreference(false)).not.toThrow();
});

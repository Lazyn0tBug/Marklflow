import {readFile} from 'node:fs/promises';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {
  DEFAULT_THEME_PREFERENCE,
  createMemoryPreferencesPort,
  parseThemePreference,
  serializeThemePreference,
} from '@/src/application/workbench/preferencesPort';
import {resolveUiTheme} from '@/src/application/theme/registry';
import {
  applyThemeToDocument,
  readSystemColorScheme,
  subscribeSystemColorScheme,
} from '@/src/platform/theme';
import {
  LEGACY_THEME_PREFERENCES_KEY,
  WORKBENCH_PREFERENCES_KEY,
  readThemePreference,
  writeThemePreference,
} from '@/src/platform/web/workbenchPreferences';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('theme preference persistence and platform theme host adapter (T1)', () => {
  it('validates and round-trips bounded v1 ThemePreference in pure codecs and memory PreferencesPort', () => {
    expect(parseThemePreference(null)).toEqual(DEFAULT_THEME_PREFERENCE);
    expect(parseThemePreference('{broken')).toEqual(DEFAULT_THEME_PREFERENCE);
    expect(parseThemePreference('x'.repeat(257))).toEqual(DEFAULT_THEME_PREFERENCE);
    expect(
      parseThemePreference(
        JSON.stringify({version: 1, mode: 'dark', themeId: 'default', extra: 1}),
      ),
    ).toEqual(DEFAULT_THEME_PREFERENCE);
    expect(
      parseThemePreference(JSON.stringify({version: 1, mode: 'sepia', themeId: 'default'})),
    ).toEqual(DEFAULT_THEME_PREFERENCE);
    expect(
      parseThemePreference(JSON.stringify({version: 1, mode: 'light', themeId: 'Bad ID!'})),
    ).toEqual(DEFAULT_THEME_PREFERENCE);

    const encoded = serializeThemePreference({mode: 'system', themeId: 'default'});
    expect(parseThemePreference(encoded)).toEqual({mode: 'system', themeId: 'default'});

    const mem = createMemoryPreferencesPort({theme: {mode: 'light', themeId: 'default'}});
    expect(mem.readTheme()).toEqual({mode: 'light', themeId: 'default'});
    mem.writeTheme({mode: 'system', themeId: 'ocean-1'});
    expect(mem.readTheme()).toEqual({mode: 'system', themeId: 'ocean-1'});
    expect(() => mem.writeTheme({mode: 'dark', themeId: 'INVALID'})).toThrow();
  });

  it('persists ThemePreference in unified markflow_preferences_v1, migrates legacy key read-only, and falls back safely', () => {
    expect(readThemePreference()).toEqual({mode: 'dark', themeId: 'default'});

    // Read-only legacy migration when unified key is absent.
    const legacy = JSON.stringify({version: 1, mode: 'light', themeId: 'default'});
    localStorage.setItem(LEGACY_THEME_PREFERENCES_KEY, legacy);
    expect(readThemePreference()).toEqual({mode: 'light', themeId: 'default'});
    expect(localStorage.getItem(LEGACY_THEME_PREFERENCES_KEY)).toBe(legacy);
    expect(localStorage.getItem(WORKBENCH_PREFERENCES_KEY)).toBeNull();

    writeThemePreference({mode: 'system', themeId: 'default'});
    expect(readThemePreference()).toEqual({mode: 'system', themeId: 'default'});
    expect(localStorage.getItem(WORKBENCH_PREFERENCES_KEY)).toContain('"mode":"system"');

    localStorage.setItem(WORKBENCH_PREFERENCES_KEY, '{corrupted');
    expect(readThemePreference()).toEqual({mode: 'dark', themeId: 'default'});

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readThemePreference()).toEqual({mode: 'dark', themeId: 'default'});
    expect(() => writeThemePreference({mode: 'light', themeId: 'default'})).not.toThrow();
  });

  it('reads and subscribes to prefers-color-scheme and applies resolved tokens to document root', () => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    let darkMatches = false;
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return darkMatches;
      },
      addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
        listeners.add(cb);
      },
      removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
        listeners.delete(cb);
      },
    }));

    expect(readSystemColorScheme()).toBe('light');
    const seen: string[] = [];
    const unsubscribe = subscribeSystemColorScheme((scheme) => seen.push(scheme));
    darkMatches = true;
    for (const cb of listeners) cb({matches: true} as MediaQueryListEvent);
    expect(seen).toEqual(['dark']);
    unsubscribe();
    expect(listeners.size).toBe(0);

    const root = document.createElement('div');
    const appliedSchemes: string[] = [];
    const lightResolved = resolveUiTheme({mode: 'light', themeId: 'default'}, 'dark');
    applyThemeToDocument(lightResolved, {
      root,
      onColorSchemeApplied: (scheme) => appliedSchemes.push(scheme),
    });

    expect(root.dataset.theme).toBe('default');
    expect(root.dataset.colorScheme).toBe('light');
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.style.colorScheme).toBe('light');
    expect(root.style.getPropertyValue('--mf-app-bg')).toBe('#f5f5f5');
    expect(root.style.getPropertyValue('--mf-editor-bg')).toBe('oklch(1 0 0)');
    expect(root.style.getPropertyValue('--color-primary')).toBe(lightResolved.tokens.primary);
    expect(appliedSchemes).toEqual(['light']);

    const darkResolved = resolveUiTheme({mode: 'dark', themeId: 'default'}, 'light');
    applyThemeToDocument(darkResolved, {root});
    expect(root.dataset.colorScheme).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.colorScheme).toBe('dark');
    expect(root.style.getPropertyValue('--mf-app-bg')).toBe('#0a0a0a');
  });

  it('removes direct --mf-app-bg DOM mutation from WorkbenchLayout', async () => {
    const source = await readFile('src/components/workbench/WorkbenchLayout.tsx', 'utf8');
    expect(source).not.toContain('document.documentElement.style.setProperty');
  });
});

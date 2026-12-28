import {readFile} from 'node:fs/promises';
import {describe, expect, it} from 'vitest';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {normalizeColor, parseColorValues} from '../../scripts/check-interface-palette';
import {
  DEFAULT_DARK_TOKENS,
  DEFAULT_LIGHT_TOKENS,
  DEFAULT_UI_THEME,
} from '@/src/application/theme/palettes/default';
import {
  createThemeRegistry,
  defaultThemeRegistry,
  resolveColorScheme,
  resolveUiTheme,
} from '@/src/application/theme/registry';
import {
  DEFAULT_THEME_ID,
  DEFAULT_THEME_MODE,
  DEFAULT_THEME_PREFERENCE,
  UI_THEME_TOKEN_CSS_VARS,
  UI_THEME_TOKEN_KEYS,
  themeTokensToCssVars,
  type UiThemeDefinition,
} from '@/src/application/theme/types';

describe('workbench UI theme pure model & standalone palette table (T1)', () => {
  it('enforces pure-layer module boundaries on src/application/theme/**', async () => {
    const themeFiles = [
      'src/application/theme/types.ts',
      'src/application/theme/palettes/default.ts',
      'src/application/theme/palettes/builtInThemes.ts',
      'src/application/theme/registry.ts',
    ];
    for (const file of themeFiles) {
      const source = await readFile(file, 'utf8');
      expect(checkModuleSource(file, source)).toEqual([]);
    }
    // Red tests: DOM, React, platform, and console are rejected inside src/application/theme/**.
    expect(
      checkModuleSource(
        'src/application/theme/bad.ts',
        'document.documentElement.dataset.theme = "x";',
      ),
    ).not.toEqual([]);
    expect(
      checkModuleSource(
        'src/application/theme/bad.ts',
        'import {useState} from "react"; export {useState};',
      ),
    ).not.toEqual([]);
    expect(
      checkModuleSource(
        'src/application/theme/bad.ts',
        'import {defaultThemeHost} from "@/src/platform/theme"; export {defaultThemeHost};',
      ),
    ).not.toEqual([]);
    expect(checkModuleSource('src/application/theme/bad.ts', 'console.log("leak");')).not.toEqual(
      [],
    );
  });

  it('defaults to dark mode on the default theme and resolves system/light/dark modes deterministically', () => {
    expect(DEFAULT_THEME_MODE).toBe('dark');
    expect(DEFAULT_THEME_ID).toBe('default');
    expect(DEFAULT_THEME_PREFERENCE).toEqual({mode: 'dark', themeId: 'default'});

    expect(resolveColorScheme('dark', 'light')).toBe('dark');
    expect(resolveColorScheme('light', 'dark')).toBe('light');
    expect(resolveColorScheme('system', 'dark')).toBe('dark');
    expect(resolveColorScheme('system', 'light')).toBe('light');

    const resolvedDark = resolveUiTheme({mode: 'dark', themeId: 'default'}, 'light');
    expect(resolvedDark.colorScheme).toBe('dark');
    expect(resolvedDark.tokens).toBe(DEFAULT_DARK_TOKENS);

    const resolvedLight = resolveUiTheme({mode: 'light', themeId: 'default'}, 'dark');
    expect(resolvedLight.colorScheme).toBe('light');
    expect(resolvedLight.tokens).toBe(DEFAULT_LIGHT_TOKENS);

    const resolvedSystemLight = resolveUiTheme({mode: 'system', themeId: 'default'}, 'light');
    expect(resolvedSystemLight.colorScheme).toBe('light');
    expect(resolvedSystemLight.mode).toBe('system');
    expect(resolvedSystemLight.tokens).toBe(DEFAULT_LIGHT_TOKENS);
  });

  it('falls back to the default theme when persisted themeId is unknown and supports custom palettes', () => {
    const fallbackResolved = resolveUiTheme({mode: 'dark', themeId: 'non-existent-theme'}, 'dark');
    expect(fallbackResolved.themeId).toBe('default');
    expect(fallbackResolved.tokens).toBe(DEFAULT_DARK_TOKENS);

    const oceanTheme: UiThemeDefinition = {
      id: 'ocean',
      label: '海雾',
      schemes: {
        dark: {...DEFAULT_DARK_TOKENS, canvas: '#09141a'},
        light: {...DEFAULT_LIGHT_TOKENS, canvas: '#f0f7fa'},
      },
    };
    const registry = createThemeRegistry([DEFAULT_UI_THEME, oceanTheme], 'default');
    expect(registry.list().map((t) => t.id)).toEqual(['default', 'ocean']);
    expect(registry.has('ocean')).toBe(true);
    expect(registry.resolve({mode: 'light', themeId: 'ocean'}, 'dark').tokens.canvas).toBe(
      '#f0f7fa',
    );
  });

  it('rejects empty registries, invalid IDs, duplicate IDs, and missing fallback IDs', () => {
    expect(() => createThemeRegistry([])).toThrow('at least one theme');
    expect(() => createThemeRegistry([{...DEFAULT_UI_THEME, id: ' bad '}], ' bad ')).toThrow(
      'invalid theme id',
    );
    expect(() => createThemeRegistry([DEFAULT_UI_THEME, {...DEFAULT_UI_THEME}])).toThrow(
      'duplicate theme id',
    );
    expect(() => createThemeRegistry([DEFAULT_UI_THEME], 'missing')).toThrow(
      'fallback theme id not registered',
    );
  });

  it('populates every semantic token in both default dark and light palettes and aligns dark baseline with index.css', async () => {
    for (const scheme of ['dark', 'light'] as const) {
      const tokens = DEFAULT_UI_THEME.schemes[scheme];
      const vars = themeTokensToCssVars(tokens);
      expect(Object.keys(vars)).toHaveLength(UI_THEME_TOKEN_KEYS.length);
      for (const key of UI_THEME_TOKEN_KEYS) {
        expect(tokens[key].trim().length).toBeGreaterThan(0);
        expect(vars[UI_THEME_TOKEN_CSS_VARS[key]]).toBe(tokens[key]);
      }
    }

    // Dark baseline matches tokens.css startup background and primary tokens.
    const css = await readFile('src/styles/tokens.css', 'utf8');
    const appBg = /--mf-app-bg:\s*(#[0-9a-fA-F]{6})\s*;/.exec(css)?.[1];
    expect(DEFAULT_DARK_TOKENS.appBg.toLowerCase()).toBe(appBg?.toLowerCase());

    const cssColors = parseColorValues(css);
    const darkVars = themeTokensToCssVars(DEFAULT_DARK_TOKENS);
    for (const [varName, cssValue] of cssColors) {
      if (varName.startsWith('--color-primary')) {
        expect(normalizeColor(darkVars[varName] ?? '')).toBe(normalizeColor(cssValue));
      }
    }

    expect(defaultThemeRegistry.get('default')).toBe(DEFAULT_UI_THEME);
  });
});

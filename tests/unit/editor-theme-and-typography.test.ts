import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi} from 'vitest';
import {
  BUILT_IN_EDITOR_THEMES,
  DEFAULT_DARK_EDITOR_THEME,
  DEFAULT_LIGHT_EDITOR_THEME,
  NORD_SLATE_EDITOR_THEME,
  resolveEditorTheme,
} from '@/src/application/theme/editorPalettes/builtInEditorThemes';
import {
  DEFAULT_EDITOR_THEME_PREFERENCE,
  EDITOR_THEME_CSS_VARS,
  EDITOR_THEME_TOKEN_KEYS,
  FOLLOW_WORKBENCH_EDITOR_THEME_ID,
  contrastRatio,
  editorTokensToCssVars,
} from '@/src/application/theme/editorTypes';
import {DEFAULT_DARK_TOKENS, DEFAULT_LIGHT_TOKENS} from '@/src/application/theme/palettes/default';
import {defaultThemeRegistry, resolveUiTheme} from '@/src/application/theme/registry';
import {
  CUSTOM_FONT_PRESET_ID,
  DEFAULT_TYPOGRAPHY_PREFERENCES,
  EDITOR_FONT_PRESETS,
  UI_FONT_PRESETS,
  isSafeCustomFontFamily,
  normalizeTypographyPreferences,
  resolveFontStack,
  resolveTypographyCssVars,
  type TypographyPreferences,
} from '@/src/application/theme/typography';
import {
  DEFAULT_WORKBENCH_PREFERENCES,
  WORKBENCH_PREFERENCES_RAW_MAX_LEN,
  createMemoryPreferencesPort,
  parseWorkbenchPreferences,
  serializeWorkbenchPreferences,
} from '@/src/application/workbench/preferencesPort';
import {
  checkWorkbenchInvariants,
  initialWorkbenchState,
  reduceWorkbench,
} from '@/src/application/workbench/state';
import {
  applyEditorThemeToDocument,
  applyThemeToDocument,
  applyTypographyToDocument,
} from '@/src/platform/theme';
import {SettingsDialog} from '@/src/components/settings/SettingsDialog';

describe('editor themes, dual-layer syntax tokens, and three-domain typography (Phase 1)', () => {
  it('provides 6 built-in editor themes with full surface+syntax tokens and WCAG AA contrast', () => {
    expect(BUILT_IN_EDITOR_THEMES).toHaveLength(6);

    for (const theme of BUILT_IN_EDITOR_THEMES) {
      const vars = editorTokensToCssVars(theme.tokens);
      expect(Object.keys(vars)).toHaveLength(EDITOR_THEME_TOKEN_KEYS.length);
      for (const key of EDITOR_THEME_TOKEN_KEYS) {
        expect(vars[EDITOR_THEME_CSS_VARS[key]]).toBeTruthy();
      }
      expect(contrastRatio(theme.tokens.ink, theme.tokens.bg)).toBeGreaterThanOrEqual(4.5);
    }

    // Default editor palettes stay color-aligned with workbench default dark/light editor slots.
    // 工作台灰阶已 oklch 化 ✓ 编辑器域保持 hex 原生（WCAG 门只解析 hex ✓）⇒⇒ 两侧按已验证的
    // 等值对钉住（hex↔oklch 回转 culori 逐位一致 ✓）；任一侧改值都会在此变红 ✓。
    expect(DEFAULT_DARK_EDITOR_THEME.tokens.bg).toBe('#0a0a0a');
    expect(DEFAULT_DARK_TOKENS.editorBg).toBe('oklch(0.145 0 0)');
    expect(DEFAULT_DARK_EDITOR_THEME.tokens.gutter).toBe('#171717');
    expect(DEFAULT_DARK_TOKENS.editorGutter).toBe('oklch(0.205 0 0)');
    expect(DEFAULT_DARK_EDITOR_THEME.tokens.ink).toBe('#f5f5f5');
    expect(DEFAULT_DARK_TOKENS.editorInk).toBe('oklch(0.97 0 0)');
    expect(DEFAULT_DARK_EDITOR_THEME.tokens.muted).toBe('#737373');
    expect(DEFAULT_DARK_TOKENS.editorMuted).toBe('oklch(0.556 0 0)');
    expect(DEFAULT_DARK_EDITOR_THEME.tokens.selection).toBe(DEFAULT_DARK_TOKENS.editorSelection);

    expect(DEFAULT_LIGHT_EDITOR_THEME.tokens.bg).toBe('#ffffff');
    expect(DEFAULT_LIGHT_TOKENS.editorBg).toBe('oklch(1 0 0)');
    expect(DEFAULT_LIGHT_EDITOR_THEME.tokens.gutter).toBe('#fafafa');
    expect(DEFAULT_LIGHT_TOKENS.editorGutter).toBe('oklch(0.985 0 0)');
    expect(DEFAULT_LIGHT_EDITOR_THEME.tokens.ink).toBe('#171717');
    expect(DEFAULT_LIGHT_TOKENS.editorInk).toBe('oklch(0.205 0 0)');
    expect(DEFAULT_LIGHT_EDITOR_THEME.tokens.muted).toBe('#737373');
    expect(DEFAULT_LIGHT_TOKENS.editorMuted).toBe('oklch(0.556 0 0)');
    expect(DEFAULT_LIGHT_EDITOR_THEME.tokens.selection).toBe(DEFAULT_LIGHT_TOKENS.editorSelection);
  });

  it('resolves follow-workbench, explicit themes, and unknown themeId fallbacks cleanly', () => {
    const followDark = resolveEditorTheme(DEFAULT_EDITOR_THEME_PREFERENCE, 'dark');
    expect(followDark.followsWorkbench).toBe(true);
    expect(followDark.themeId).toBe('default-dark');

    const followLight = resolveEditorTheme({themeId: FOLLOW_WORKBENCH_EDITOR_THEME_ID}, 'light');
    expect(followLight.followsWorkbench).toBe(true);
    expect(followLight.themeId).toBe('default-light');

    const independent = resolveEditorTheme({themeId: 'paper-warm'}, 'dark');
    expect(independent.followsWorkbench).toBe(false);
    expect(independent.themeId).toBe('paper-warm');
    expect(independent.colorScheme).toBe('light');

    const unknownFallback = resolveEditorTheme({themeId: 'non-existent-theme'}, 'light');
    expect(unknownFallback.themeId).toBe('default-light');
  });

  it('enforces anti-CSS-injection whitelist on custom font families and preserves 1ch --mf-code-size contract', () => {
    expect(isSafeCustomFontFamily('Fira Code')).toBe(true);
    expect(isSafeCustomFontFamily('LXGW WenKai Mono')).toBe(true);
    expect(isSafeCustomFontFamily('霞鹜文楷等宽')).toBe(true);
    expect(isSafeCustomFontFamily('IBM Plex Sans 2.0')).toBe(true);

    // Reject CSS injection payloads, quotes, semicolons, braces, url(), newlines, and oversize strings.
    expect(isSafeCustomFontFamily('')).toBe(false);
    expect(isSafeCustomFontFamily('   ')).toBe(false);
    expect(isSafeCustomFontFamily('Fira Code; background: red')).toBe(false);
    expect(isSafeCustomFontFamily('Fira"Code')).toBe(false);
    expect(isSafeCustomFontFamily("Fira'Code")).toBe(false);
    expect(isSafeCustomFontFamily('url(https://evil.example/a.woff2)')).toBe(false);
    expect(isSafeCustomFontFamily('Font\nbody{display:none}')).toBe(false);
    expect(isSafeCustomFontFamily('a'.repeat(65))).toBe(false);

    const safeStack = resolveFontStack(
      {presetId: CUSTOM_FONT_PRESET_ID, customFamily: 'Maple Mono'},
      EDITOR_FONT_PRESETS,
      'monospace',
    );
    expect(safeStack.startsWith('"Maple Mono", ')).toBe(true);

    // Malicious customFamily falls back to safe default preset stack.
    const unsafeStack = resolveFontStack(
      {presetId: CUSTOM_FONT_PRESET_ID, customFamily: 'Evil; color: red'},
      UI_FONT_PRESETS,
      'sans-serif',
    );
    expect(unsafeStack).toBe(UI_FONT_PRESETS[0]!.stack);

    const vars = resolveTypographyCssVars({
      ...DEFAULT_TYPOGRAPHY_PREFERENCES,
      ui: {...DEFAULT_TYPOGRAPHY_PREFERENCES.ui, scale: 'comfortable'},
      editor: {
        font: {presetId: 'cascadia-code'},
        fontSize: 16,
        lineHeight: 1.8,
      },
    });
    expect(vars['--mf-ui-scale']).toBe('1.0625');
    expect(vars['--mf-editor-font-size']).toBe('1rem');
    expect(vars['--mf-code-size']).toBe('1rem');
    expect(vars['--mf-editor-line-height']).toBe('1.8');
  });

  it('maintains backward-compatible v1 preference parsing, per-field fault isolation, and round-trip serialization', () => {
    // Legacy v1 JSON without editorTheme / typography upgrades seamlessly.
    const legacyV1 = JSON.stringify({
      version: 1,
      softWrap: false,
      contentMaxWidth: 1280,
      syncScroll: true,
      splitRatio: 0.45,
      theme: {mode: 'light', themeId: 'default'},
    });
    const upgraded = parseWorkbenchPreferences(legacyV1);
    expect(upgraded.softWrap).toBe(false);
    expect(upgraded.contentMaxWidth).toBe(1280);
    expect(upgraded.theme).toEqual({mode: 'light', themeId: 'default'});
    expect(upgraded.editorTheme).toEqual(DEFAULT_EDITOR_THEME_PREFERENCE);
    expect(upgraded.typography).toEqual(DEFAULT_TYPOGRAPHY_PREFERENCES);

    // Corrupted subfields fall back independently without discarding valid sibling fields.
    const partiallyCorrupt = parseWorkbenchPreferences(
      JSON.stringify({
        version: 1,
        softWrap: true,
        contentMaxWidth: 1440,
        syncScroll: false,
        splitRatio: 0.55,
        theme: {mode: 'dark', themeId: 'default'},
        editorTheme: {themeId: 'INVALID_UPPERCASE!'},
        typography: {
          ui: {font: {presetId: 'cjk-clean'}, scale: 'invalid-scale'},
          editor: {
            font: {presetId: 'custom', customFamily: 'Bad;Injection'},
            fontSize: 999,
            lineHeight: 1.9,
          },
          document: {
            defaultFamily: 'serif',
            sans: {presetId: 'doc-sans-noto'},
            serif: {presetId: 'unknown-preset'},
            mono: {presetId: 'doc-mono-jetbrains'},
            defaultFontSize: 17,
            defaultLineHeight: 0.1,
          },
        },
      }),
    );
    expect(partiallyCorrupt.editorTheme).toEqual(DEFAULT_EDITOR_THEME_PREFERENCE);
    expect(partiallyCorrupt.typography.ui.font).toEqual({presetId: 'cjk-clean'});
    expect(partiallyCorrupt.typography.ui.scale).toBe('default');
    expect(partiallyCorrupt.typography.editor.font).toEqual(
      DEFAULT_TYPOGRAPHY_PREFERENCES.editor.font,
    );
    expect(partiallyCorrupt.typography.editor.fontSize).toBe(
      DEFAULT_TYPOGRAPHY_PREFERENCES.editor.fontSize,
    );
    expect(partiallyCorrupt.typography.editor.lineHeight).toBe(1.9);
    expect(partiallyCorrupt.typography.document.defaultFamily).toBe('serif');
    expect(partiallyCorrupt.typography.document.sans).toEqual({presetId: 'doc-sans-noto'});
    expect(partiallyCorrupt.typography.document.serif).toEqual(
      DEFAULT_TYPOGRAPHY_PREFERENCES.document.serif,
    );
    expect(partiallyCorrupt.typography.document.mono).toEqual({presetId: 'doc-mono-jetbrains'});
    expect(partiallyCorrupt.typography.document.defaultFontSize).toBe(17);
    expect(partiallyCorrupt.typography.document.defaultLineHeight).toBe(
      DEFAULT_TYPOGRAPHY_PREFERENCES.document.defaultLineHeight,
    );

    // Non-custom presets drop any stray customFamily instead of persisting an ignored field.
    const stripped = normalizeTypographyPreferences({
      ...DEFAULT_TYPOGRAPHY_PREFERENCES,
      ui: {font: {presetId: 'cjk-clean', customFamily: 'Stray Font'}, scale: 'default'},
    });
    expect(stripped.ui.font).toEqual({presetId: 'cjk-clean'});

    // Full round-trip serialization stays well within WORKBENCH_PREFERENCES_RAW_MAX_LEN.
    const customTypography: TypographyPreferences = normalizeTypographyPreferences({
      ui: {font: {presetId: 'custom', customFamily: 'PingFang SC'}, scale: 'compact'},
      editor: {
        font: {presetId: 'custom', customFamily: 'Fira Code'},
        fontSize: 16,
        lineHeight: 1.75,
      },
      document: {
        defaultFamily: 'serif',
        sans: {presetId: 'doc-sans-noto'},
        serif: {presetId: 'doc-serif-editorial'},
        mono: {presetId: 'doc-mono-jetbrains'},
        defaultFontSize: 16,
        defaultLineHeight: 1.85,
      },
    });
    const encoded = serializeWorkbenchPreferences({
      ...DEFAULT_WORKBENCH_PREFERENCES,
      editorTheme: {themeId: 'nord-slate'},
      typography: customTypography,
    });
    expect(encoded.length).toBeLessThan(WORKBENCH_PREFERENCES_RAW_MAX_LEN);
    expect(parseWorkbenchPreferences(encoded).editorTheme).toEqual({themeId: 'nord-slate'});
    expect(parseWorkbenchPreferences(encoded).typography).toEqual(customTypography);

    const mem = createMemoryPreferencesPort();
    mem.writeEditorTheme({themeId: 'obsidian-night'});
    mem.writeTypography(customTypography);
    expect(mem.readEditorTheme()).toEqual({themeId: 'obsidian-night'});
    expect(mem.readTypography()).toEqual(customTypography);
  });

  it('reduces preference.editorTheme and preference.typography with identity no-op and invariant checks', () => {
    const s0 = initialWorkbenchState();
    expect(checkWorkbenchInvariants(s0, [])).toEqual([]);

    const sSameEditor = reduceWorkbench(s0, {
      type: 'preference.editorTheme',
      value: DEFAULT_EDITOR_THEME_PREFERENCE,
    });
    expect(sSameEditor).toBe(s0);

    const s1 = reduceWorkbench(s0, {
      type: 'preference.editorTheme',
      value: {themeId: 'solarized-light'},
    });
    expect(s1.preferences.editorTheme).toEqual({themeId: 'solarized-light'});

    const sSameTypo = reduceWorkbench(s1, {
      type: 'preference.typography',
      value: {...DEFAULT_TYPOGRAPHY_PREFERENCES},
    });
    expect(sSameTypo).toBe(s1);

    const nextTypo: TypographyPreferences = {
      ...DEFAULT_TYPOGRAPHY_PREFERENCES,
      editor: {...DEFAULT_TYPOGRAPHY_PREFERENCES.editor, fontSize: 18},
    };
    const s2 = reduceWorkbench(s1, {type: 'preference.typography', value: nextTypo});
    expect(s2.preferences.typography.editor.fontSize).toBe(18);
    expect(checkWorkbenchInvariants(s2, [])).toEqual([]);
  });

  it('applies independent editor theme after workbench theme without clobbering --mf-editor-* and writes typography vars', () => {
    const root = document.createElement('div');
    const resolvedUi = resolveUiTheme({mode: 'light', themeId: 'default'}, 'light');
    const resolvedEditor = resolveEditorTheme({themeId: 'obsidian-night'}, resolvedUi.colorScheme);

    applyThemeToDocument(resolvedUi, {root});
    applyEditorThemeToDocument(resolvedEditor, {root});
    applyTypographyToDocument(
      {
        ...DEFAULT_TYPOGRAPHY_PREFERENCES,
        editor: {...DEFAULT_TYPOGRAPHY_PREFERENCES.editor, fontSize: 17, lineHeight: 1.9},
      },
      {root},
    );

    // Workbench shell stays light while editor keeps dark obsidian-night palette.
    expect(root.dataset.colorScheme).toBe('light');
    expect(root.dataset.editorTheme).toBe('obsidian-night');
    expect(root.dataset.editorColorScheme).toBe('dark');
    expect(root.style.getPropertyValue('--mf-editor-bg')).toBe(resolvedEditor.tokens.bg);
    expect(root.style.getPropertyValue('--mf-syntax-heading')).toBe(resolvedEditor.tokens.heading);
    expect(root.style.getPropertyValue('--mf-editor-font-size')).toBe('1.0625rem');
    expect(root.style.getPropertyValue('--mf-code-size')).toBe('1.0625rem');
    expect(root.style.getPropertyValue('--mf-editor-line-height')).toBe('1.9');
  });

  it('renders editor theme picker, live syntax preview, and three-domain font controls in SettingsDialog', () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onEditorThemeChange = vi.fn();
    const onTypographyChange = vi.fn();

    try {
      act(() => {
        root.render(
          createElement(SettingsDialog, {
            open: true,
            onClose: vi.fn(),
            softWrap: true,
            onSoftWrapChange: vi.fn(),
            maxWidth: 1024,
            onMaxWidthChange: vi.fn(),
            themePreference: {mode: 'dark', themeId: 'default'},
            availableThemes: defaultThemeRegistry.list(),
            resolvedColorScheme: 'dark',
            fullscreenChrome: {topBar: false, statusBar: false},
            onFullscreenChromeChange: vi.fn(),
            onThemeChange: vi.fn(),
            editorThemePreference: DEFAULT_EDITOR_THEME_PREFERENCE,
            onEditorThemeChange,
            typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
            onTypographyChange,
            paperTheme: 'clean-white',
            codeTheme: 'light-clean',
            diagramTheme: 'default',
            onPaperThemeChange: vi.fn(),
            onCodeThemeChange: vi.fn(),
            onDiagramThemeChange: vi.fn(),
            paperSize: 'A4',
            onPaperSizeChange: vi.fn(),
            imageQuality: 80,
            onImageQualityChange: vi.fn(),
          }),
        );
      });

      const nordBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(NORD_SLATE_EDITOR_THEME.label),
      );
      expect(nordBtn).toBeTruthy();
      act(() => {
        nordBtn?.click();
      });
      expect(onEditorThemeChange).toHaveBeenCalledWith({themeId: 'nord-slate'});

      const comfortableBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('宽松'),
      );
      expect(comfortableBtn).toBeTruthy();
      act(() => {
        comfortableBtn?.click();
      });
      expect(onTypographyChange).toHaveBeenCalledWith(
        expect.objectContaining({
          ui: expect.objectContaining({scale: 'comfortable'}),
        }),
      );

      expect(container.querySelector('[data-editor-theme-preview]')).not.toBeNull();
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});

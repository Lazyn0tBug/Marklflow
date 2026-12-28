import {describe, expect, it} from 'vitest';
import {
  BUILT_IN_EDITOR_THEMES,
  resolveEditorTheme,
} from '@/src/application/theme/editorPalettes/builtInEditorThemes';
import {
  FOLLOW_WORKBENCH_EDITOR_THEME_ID,
  WCAG_AA_CONTRAST_MIN,
  contrastRatio,
  evaluateEditorContrast,
  isValidEditorHexColor,
  sanitizeEditorColorOverrides,
} from '@/src/application/theme/editorTypes';
import {
  createMemoryPreferencesPort,
  parseWorkbenchPreferences,
  serializeWorkbenchPreferences,
  DEFAULT_WORKBENCH_PREFERENCES,
} from '@/src/application/workbench/preferencesPort';

describe('editor color overrides and WCAG AA contrast validation (Phase 3)', () => {
  it('validates and sanitizes #rrggbb overrides while rejecting unknown keys and unsafe values', () => {
    expect(isValidEditorHexColor('#1a2b3c')).toBe(true);
    expect(isValidEditorHexColor(' #ABCDEF ')).toBe(true);
    expect(isValidEditorHexColor('#fff')).toBe(false);
    expect(isValidEditorHexColor('red')).toBe(false);
    expect(isValidEditorHexColor('#123456; background: url(evil)')).toBe(false);

    expect(
      sanitizeEditorColorOverrides({
        bg: ' #112233 ',
        ink: '#AABBCC',
        heading: 'rgb(0,0,0)',
        unknownSlot: '#ffffff',
        keyword: 123,
      }),
    ).toEqual({
      bg: '#112233',
      ink: '#aabbcc',
    });

    expect(sanitizeEditorColorOverrides({unknownSlot: '#ffffff'})).toBeUndefined();
    expect(sanitizeEditorColorOverrides(null)).toBeUndefined();
    expect(sanitizeEditorColorOverrides(['#ffffff'])).toBeUndefined();
  });

  it('merges customOverrides onto both follow-workbench and explicit editor themes', () => {
    const base = resolveEditorTheme({themeId: FOLLOW_WORKBENCH_EDITOR_THEME_ID}, 'dark');
    expect(base.hasCustomOverrides).toBe(false);

    const overriddenFollow = resolveEditorTheme(
      {
        themeId: FOLLOW_WORKBENCH_EDITOR_THEME_ID,
        customOverrides: {bg: '#0b1020', heading: '#7dd3fc', keyword: 'invalid' as string},
      },
      'dark',
    );
    expect(overriddenFollow.followsWorkbench).toBe(true);
    expect(overriddenFollow.hasCustomOverrides).toBe(true);
    expect(overriddenFollow.tokens.bg).toBe('#0b1020');
    expect(overriddenFollow.tokens.heading).toBe('#7dd3fc');
    expect(overriddenFollow.tokens.keyword).toBe(base.tokens.keyword);

    const overriddenExplicit = resolveEditorTheme(
      {
        themeId: 'paper-warm',
        customOverrides: {ink: '#1e1b18', math: '#9d174d'},
      },
      'dark',
    );
    expect(overriddenExplicit.themeId).toBe('paper-warm');
    expect(overriddenExplicit.hasCustomOverrides).toBe(true);
    expect(overriddenExplicit.tokens.ink).toBe('#1e1b18');
    expect(overriddenExplicit.tokens.math).toBe('#9d174d');
  });

  it('evaluates WCAG AA contrast for all built-in themes and flags low-contrast overrides', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
    expect(contrastRatio('not-a-hex', '#ffffff')).toBeNull();

    for (const theme of BUILT_IN_EDITOR_THEMES) {
      const report = evaluateEditorContrast(theme.tokens);
      expect(report.inkRatio).not.toBeNull();
      expect(report.inkRatio!).toBeGreaterThanOrEqual(WCAG_AA_CONTRAST_MIN);
      expect(report.passesAa).toBe(true);
      expect(report.warnings).toHaveLength(0);
    }

    const lowContrast = resolveEditorTheme(
      {
        themeId: 'default-dark',
        customOverrides: {
          bg: '#222222',
          ink: '#333333',
          heading: '#2b2b2b',
          codeBg: '#202020',
          codeInk: '#353535',
        },
      },
      'dark',
    );
    const report = evaluateEditorContrast(lowContrast.tokens);
    expect(report.passesAa).toBe(false);
    expect(report.warnings.map((w) => w.pair)).toEqual(['ink-bg', 'heading-bg', 'code-bg']);
    for (const warning of report.warnings) {
      expect(warning.ratio).toBeLessThan(WCAG_AA_CONTRAST_MIN);
    }
  });

  it('round-trips editorTheme.customOverrides in WorkbenchPreferences and strips corrupt entries', () => {
    const serialized = serializeWorkbenchPreferences({
      ...DEFAULT_WORKBENCH_PREFERENCES,
      editorTheme: {
        themeId: 'nord-slate',
        customOverrides: {bg: '#1c2331', ink: '#e5e9f0'},
      },
    });
    const parsed = parseWorkbenchPreferences(serialized);
    expect(parsed.editorTheme).toEqual({
      themeId: 'nord-slate',
      customOverrides: {bg: '#1c2331', ink: '#e5e9f0'},
    });

    // Legacy / partially corrupted payload keeps valid overrides and drops invalid keys.
    const corrupt = JSON.stringify({
      version: 1,
      editorTheme: {
        themeId: 'obsidian-night',
        customOverrides: {
          bg: '#0F172A',
          ink: 'expression(alert(1))',
          bogusKey: '#ffffff',
        },
      },
    });
    const recovered = parseWorkbenchPreferences(corrupt);
    expect(recovered.editorTheme).toEqual({
      themeId: 'obsidian-night',
      customOverrides: {bg: '#0f172a'},
    });

    // Snapshot without customOverrides stays backward-compatible.
    const legacy = parseWorkbenchPreferences(
      JSON.stringify({version: 1, editorTheme: {themeId: 'paper-warm'}}),
    );
    expect(legacy.editorTheme).toEqual({themeId: 'paper-warm'});

    // Memory preferences port clones customOverrides so external mutations cannot alias state.
    const port = createMemoryPreferencesPort();
    port.writeEditorTheme({
      themeId: 'default-light',
      customOverrides: {heading: '#0f766e'},
    });
    expect(port.readEditorTheme()).toEqual({
      themeId: 'default-light',
      customOverrides: {heading: '#0f766e'},
    });
  });
});

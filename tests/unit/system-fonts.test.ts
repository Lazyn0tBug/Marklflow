import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {defaultThemeRegistry} from '@/src/application/theme/registry';
import {
  DEFAULT_EDITOR_THEME_PREFERENCE,
  type EditorThemePreference,
} from '@/src/application/theme/editorTypes';
import {
  CUSTOM_FONT_PRESET_ID,
  DEFAULT_TYPOGRAPHY_PREFERENCES,
  type TypographyPreferences,
} from '@/src/application/theme/typography';
import {SettingsDialog} from '@/src/components/settings/SettingsDialog';
import {
  listNativeSystemFonts,
  resetSystemFontsCacheForTest,
  sanitizeSystemFontList,
} from '@/src/platform/tauri/fonts';

afterEach(() => {
  resetSystemFontsCacheForTest();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('native system font enumeration adapter & SettingsDialog Phase 3 UI', () => {
  it('sanitizes, deduplicates, and rejects path/CSS-injection entries in system font lists', async () => {
    const cleaned = sanitizeSystemFontList([
      'JetBrains Mono',
      'jetbrains mono',
      '  PingFang SC  ',
      '/System/Library/Fonts/SFNS.ttf',
      'C:\\Windows\\Fonts\\arial.ttf',
      'Bad"; background: red',
      '',
      'Fira Code',
    ]);
    expect(cleaned).toEqual(['JetBrains Mono', 'PingFang SC', 'Fira Code']);

    const viaInvoker = await listNativeSystemFonts(async () => [
      'Maple Mono',
      'maple mono',
      '../secret.otf',
      'Noto Sans CJK SC',
    ]);
    expect(viaInvoker).toEqual(['Maple Mono', 'Noto Sans CJK SC']);

    const failed = await listNativeSystemFonts(async () => {
      throw new Error('ipc unavailable');
    });
    expect(failed).toEqual([]);

    // Non-Tauri web environment safely returns [].
    const webResult = await listNativeSystemFonts();
    expect(webResult).toEqual([]);
  });

  it('loads system fonts into datalist, updates custom editor color overrides, shows WCAG AA warnings, and resets overrides', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
    const loadSystemFonts = vi.fn(async () => ['JetBrains Mono', 'LXGW WenKai Mono']);
    let editorTheme: EditorThemePreference = DEFAULT_EDITOR_THEME_PREFERENCE;
    let typography: TypographyPreferences = {
      ...DEFAULT_TYPOGRAPHY_PREFERENCES,
      editor: {
        ...DEFAULT_TYPOGRAPHY_PREFERENCES.editor,
        font: {presetId: CUSTOM_FONT_PRESET_ID, customFamily: ''},
      },
    };

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);

    const renderDialog = async () => {
      await act(async () => {
        root.render(
          createElement(SettingsDialog, {
            open: true,
            onClose: () => {},
            softWrap: true,
            onSoftWrapChange: () => {},
            maxWidth: 1024,
            onMaxWidthChange: () => {},
            themePreference: {mode: 'dark', themeId: 'default'},
            resolvedColorScheme: 'dark',
            fullscreenChrome: {topBar: false, statusBar: false},
            onFullscreenChromeChange: () => {},
            availableThemes: defaultThemeRegistry.list(),
            onThemeChange: () => {},
            editorThemePreference: editorTheme,
            onEditorThemeChange: (next) => {
              editorTheme = next;
            },
            typography,
            onTypographyChange: (next) => {
              typography = next;
            },
            loadSystemFonts,
            paperTheme: 'clean-white',
            codeTheme: 'light-clean',
            diagramTheme: 'default',
            onPaperThemeChange: () => {},
            onCodeThemeChange: () => {},
            onDiagramThemeChange: () => {},
            paperSize: 'A4',
            onPaperSizeChange: () => {},
            imageQuality: 80,
            onImageQualityChange: () => {},
          }),
        );
      });
    };

    try {
      await renderDialog();
      expect(loadSystemFonts).toHaveBeenCalledTimes(1);

      // System font datalist is attached to custom font inputs.
      const datalist = host.querySelector('#editor-font-preset-system-fonts');
      expect(datalist).not.toBeNull();
      const optionValues = [...(datalist?.querySelectorAll('option') ?? [])].map((opt) =>
        opt.getAttribute('value'),
      );
      expect(optionValues).toEqual(['JetBrains Mono', 'LXGW WenKai Mono']);

      // Initially passes WCAG AA with no alert banner.
      expect(host.querySelector('[role="alert"]')).toBeNull();

      // Expand custom color override panel and pick a low-contrast ink color against dark bg.
      const toggleBtn = [...host.querySelectorAll('button')].find((btn) =>
        btn.textContent?.includes('自定义配色微调'),
      );
      expect(toggleBtn).toBeDefined();
      await act(async () => {
        toggleBtn!.click();
      });

      const inkInput = host.querySelector<HTMLInputElement>('#editor-color-override-ink');
      expect(inkInput).not.toBeNull();
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(inkInput, '#1a1a1a');
        inkInput!.dispatchEvent(new Event('input', {bubbles: true}));
        inkInput!.dispatchEvent(new Event('change', {bubbles: true}));
      });

      expect(editorTheme.customOverrides?.ink).toBe('#1a1a1a');
      await renderDialog();

      // WCAG AA warning banner appears and reset button restores defaults.
      const alert = host.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain('正文墨色与画布底色对比度偏低');

      const resetBtn = [...host.querySelectorAll('button')].find((btn) =>
        btn.textContent?.includes('恢复预设默认'),
      );
      expect(resetBtn).toBeDefined();
      await act(async () => {
        resetBtn!.click();
      });
      expect(editorTheme.customOverrides).toBeUndefined();
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });
});

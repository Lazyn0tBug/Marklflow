import {readFile} from 'node:fs/promises';
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {
  DEFAULT_DARK_TOKENS,
  DEFAULT_LIGHT_TOKENS,
  DEFAULT_UI_THEME,
} from '@/src/application/theme/palettes/default';
import {
  UI_THEME_TOKEN_CSS_VARS,
  UI_THEME_TOKEN_KEYS,
  type ThemePreference,
  type UiThemeDefinition,
} from '@/src/application/theme/types';
import {initialLayoutState, layoutView} from '@/src/application/workbench/layout';
import {chromeLayout} from '@/src/application/workbench/windowChrome';
import {ThemeMenuButton} from '@/src/components/header/ThemeMenuButton';
import {TopBar} from '@/src/components/header/TopBar';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('CSS semantic token bridge & TopBar theme popover (T2)', () => {
  it('declares every --mf-* fallback and @theme inline mapping in src/styles/tokens.css matching DEFAULT_DARK_TOKENS', async () => {
    const css = await readFile('src/styles/tokens.css', 'utf8');
    const declaredVars = new Map<string, string>();
    for (const match of css.matchAll(/(--(?:mf|color)-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      declaredVars.set(match[1]!, match[2]!.trim());
    }

    for (const key of UI_THEME_TOKEN_KEYS) {
      const cssVar = UI_THEME_TOKEN_CSS_VARS[key];
      const fallback = declaredVars.get(cssVar);
      expect(fallback, `missing ${cssVar} in src/styles/tokens.css`).toBeDefined();
      expect(fallback?.toLowerCase()).toBe(DEFAULT_DARK_TOKENS[key].toLowerCase());

      if (cssVar.startsWith('--mf-') && cssVar !== '--mf-app-bg') {
        const themeColorName = `--color-${cssVar.slice('--mf-'.length)}`;
        expect(declaredVars.get(themeColorName), `missing ${themeColorName} in @theme inline`).toBe(
          `var(${cssVar})`,
        );
      }
    }
  });

  it('opens compact popover, switches light/dark/system modes, supports Escape and outside click, and renders multi-theme slot', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const changes: ThemePreference[] = [];
    const oceanTheme: UiThemeDefinition = {
      id: 'ocean',
      label: '海雾',
      schemes: {dark: DEFAULT_DARK_TOKENS, light: DEFAULT_LIGHT_TOKENS},
    };

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);

    const renderMenu = async (
      preference: ThemePreference,
      themes: readonly UiThemeDefinition[] = [DEFAULT_UI_THEME],
    ) => {
      await act(async () => {
        root.render(
          createElement(ThemeMenuButton, {
            preference,
            resolvedColorScheme: preference.mode === 'light' ? 'light' : 'dark',
            themes,
            onChange: (next) => changes.push(next),
          }),
        );
      });
    };

    try {
      await renderMenu({mode: 'dark', themeId: 'default'});
      const trigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
      expect(trigger).not.toBeNull();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(host.querySelector('[role="menu"]')).toBeNull();

      // Open popover
      await act(async () => {
        trigger.click();
      });
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      const items = [...host.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
      expect(items).toHaveLength(3);
      expect(items.map((el) => el.getAttribute('aria-checked'))).toEqual([
        'false',
        'true',
        'false',
      ]);
      // Single theme hides palette section
      expect(host.textContent).not.toContain('界面色系');

      // Select "跟随系统"
      await act(async () => {
        items[2]!.click();
      });
      expect(changes).toEqual([{mode: 'system', themeId: 'default'}]);
      expect(host.querySelector('[role="menu"]')).toBeNull();

      // Re-open and close with Escape -> restores focus to trigger
      await act(async () => {
        trigger.click();
      });
      expect(host.querySelector('[role="menu"]')).not.toBeNull();
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
      });
      expect(host.querySelector('[role="menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);

      // Re-open and close via outside mousedown
      await act(async () => {
        trigger.click();
      });
      expect(host.querySelector('[role="menu"]')).not.toBeNull();
      await act(async () => {
        document.body.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
      });
      expect(host.querySelector('[role="menu"]')).toBeNull();

      // With multiple themes registered, palette section renders automatically
      await renderMenu({mode: 'dark', themeId: 'default'}, [DEFAULT_UI_THEME, oceanTheme]);
      await act(async () => {
        trigger.click();
      });
      expect(host.textContent).toContain('界面色系');
      const allItems = [...host.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
      expect(allItems).toHaveLength(5);
      await act(async () => {
        allItems[4]!.click();
      });
      expect(changes.at(-1)).toEqual({mode: 'dark', themeId: 'ocean'});
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });

  it('exposes workbench theme mode selector inside TopBar settings dialog', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const changes: ThemePreference[] = [];
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          createElement(TopBar, {
            layout: layoutView(initialLayoutState(), false),
            onToggleSidebar: () => {},
            onToggleEditor: () => {},
            onTogglePreview: () => {},
            softWrap: true,
            onSoftWrapChange: () => {},
            maxWidth: 1024,
            onMaxWidthChange: () => {},
            paperSize: 'A4',
            onPaperSizeChange: () => {},
            imageQuality: 80,
            onImageQualityChange: () => {},
            themePreference: {mode: 'dark', themeId: 'default'},
            resolvedColorScheme: 'dark',
            availableThemes: [DEFAULT_UI_THEME],
            onThemeChange: (next) => changes.push(next),
            fullscreen: false,
            onToggleFullscreen: () => {},
            fullscreenChrome: {topBar: false, statusBar: false},
            onFullscreenChromeChange: () => {},
            isDirty: false,
            saveView: {
              bindingState: 'none',
              writeBackEnabled: true,
              menuEnabled: true,
              saveAsAvailable: true,
            },
            onWriteBack: () => {},
            onSaveAs: () => {},
            draftModeAvailable: false,
            draftModeActive: false,
            onToggleDraftMode: () => {},
            onOpenExport: () => {},
            onOpenAbout: () => {},
            onOpenMessages: undefined,
            documentTitle: 'Test Doc',
            syncStatus: 'none',
            chrome: chromeLayout('native', 'app'),
          }),
        );
      });

      // **壳迁 DialogShell** ✓（2027-01-02 ✓）：面板条件挂载 ✓ 先点开设置 ✓；
      // portal 挂在 body ✓ 查询走 document ✓（不再经 host ✓）。
      await act(async () => {
        const settingsButton = host.querySelector<HTMLButtonElement>(
          'button[aria-haspopup="dialog"]',
        )!;
        settingsButton.dispatchEvent(new MouseEvent('click', {bubbles: true}));
      });

      const select = document.querySelector<HTMLSelectElement>('#workbench-theme-mode')!;
      expect(select).not.toBeNull();
      expect(select.value).toBe('dark');

      await act(async () => {
        select.value = 'light';
        select.dispatchEvent(new Event('change', {bubbles: true}));
      });
      expect(changes).toEqual([{mode: 'light', themeId: 'default'}]);
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });
});

import {readFile} from 'node:fs/promises';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {
  DEFAULT_WINDOW_CHROME,
  chromeLayout,
  parseWindowAppearanceSpec,
  parseWindowChromeConfig,
} from '@/src/application/workbench/windowChrome';
import {
  createWebWindowAppearancePort,
  createWebWindowChromePort,
  readInjectedWindowChrome,
  readWindowChrome,
  readonlyWindowChromeActions,
  syncWindowAppearance,
} from '@/src/platform/windowChrome';
import {checkModuleSource} from '../../scripts/check-module-boundaries';

const native = vi.hoisted(() => ({isTauri: vi.fn(), invoke: vi.fn()}));
vi.mock('@tauri-apps/api/core', () => native);
const failures = vi.hoisted(() => ({reportFailure: vi.fn()}));
vi.mock('@/src/platform/failures', () => failures);

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

/** 页面认识的三个词 ⇒⇒ 界面照着画 ⇒⇒ 一一对得上 ✓。 */
it('draws the self-drawn chrome when the window has no system frame', () => {
  expect(chromeLayout('custom', 'app')).toEqual({
    drag: true,
    buttons: true,
    reserveStart: false,
    border: true,
    style: 'app',
  });
});
it('keeps the system buttons but still drags when the title bar overlays the content', () => {
  expect(chromeLayout('overlay', 'app')).toEqual({
    drag: true,
    buttons: false,
    reserveStart: true,
    border: true,
    style: 'app',
  });
});
it('draws nothing of its own when the system frame is still there', () => {
  expect(chromeLayout('native', 'app')).toEqual({
    drag: false,
    buttons: false,
    reserveStart: false,
    border: false,
    style: 'app',
  });
});
/** **样式是配置说了算** ✓ ⇒⇒ 两套都在 ⇒⇒ 差别只在按钮那一组 class ✓ ⇒⇒ */
it('keeps the frame whichever style is asked for', () => {
  expect(chromeLayout('custom', 'windows')).toEqual({
    drag: true,
    buttons: true,
    reserveStart: false,
    border: true,
    style: 'windows',
  });
});

it('answers native in the Web environment without asking the native side', async () => {
  native.isTauri.mockReturnValue(false);
  expect(await readWindowChrome()).toEqual({mode: 'native', style: 'app'});
  expect(native.invoke).not.toHaveBeenCalled();
});
it('takes the native answer as is', async () => {
  native.isTauri.mockReturnValue(true);
  native.invoke.mockResolvedValue({
    os: 'windows',
    arch: 'x86_64',
    version: '0.9.9',
    windowLabel: 'main',
    webviewLabel: 'main',
    windowChrome: 'custom',
    windowStyle: 'windows',
  });
  expect(await readWindowChrome()).toEqual({mode: 'custom', style: 'windows'});
  expect(native.invoke).toHaveBeenCalledExactlyOnceWith('get_platform_info');
});
it('falls back to the system frame and reports the failure when the native answer is malformed', async () => {
  native.isTauri.mockReturnValue(true);
  native.invoke.mockResolvedValue({
    os: 'windows',
    arch: 'x86_64',
    version: '0.9.9',
    windowLabel: 'main',
    webviewLabel: 'main',
  });
  expect(await readWindowChrome()).toEqual({mode: 'native', style: 'app'});
  expect(failures.reportFailure).toHaveBeenCalledTimes(1);
  expect(failures.reportFailure.mock.calls[0]?.[0]).toMatchObject({
    category: 'app-internal-failed',
    source: 'window-chrome/read-mode',
  });
});

/** **原生侧挂好的那一份** ⇒⇒ 第一帧同步读 ⇒⇒ 不问原生 ✓ ⇒⇒ */
it('reads the answer the native side injected before any script ran', () => {
  vi.stubGlobal('__MARKFLOW_WINDOW_CHROME__', Object.freeze({mode: 'custom', style: 'windows'}));
  expect(readInjectedWindowChrome()).toEqual({mode: 'custom', style: 'windows'});
  expect(native.invoke).not.toHaveBeenCalled();
});
it('has no injected answer in the browser', () => {
  expect(readInjectedWindowChrome()).toBeUndefined();
});
it('ignores an injected answer it does not recognise', () => {
  vi.stubGlobal('__MARKFLOW_WINDOW_CHROME__', {mode: 'floating', style: 'app'});
  expect(readInjectedWindowChrome()).toBeUndefined();
});

it('parses valid configs and provides a safe read-only Web default port', async () => {
  expect(parseWindowChromeConfig({mode: 'overlay', style: 'windows'})).toEqual({
    mode: 'overlay',
    style: 'windows',
  });
  expect(parseWindowChromeConfig(undefined)).toBeUndefined();
  expect(parseWindowChromeConfig({mode: 'invalid', style: 'app'})).toBeUndefined();

  const webPort = createWebWindowChromePort();
  expect(webPort.readInjected()).toBeUndefined();
  expect(await webPort.readConfig()).toEqual(DEFAULT_WINDOW_CHROME);
  const actions = await webPort.loadActions();
  expect(actions).toBe(readonlyWindowChromeActions);
  await expect(actions.minimize()).resolves.toBeUndefined();
  await expect(actions.toggleMaximize()).resolves.toBeUndefined();
  await expect(actions.close()).resolves.toBeUndefined();
  await expect(actions.startDragging()).resolves.toBeUndefined();
  await expect(actions.isMaximized()).resolves.toBe(false);
  const unlisten = await actions.onResized(() => {});
  expect(() => unlisten()).not.toThrow();
});

it('keeps windowChrome contract pure and blocks UI components from importing platform/tauri', async () => {
  const pureSource = await readFile('src/application/workbench/windowChrome.ts', 'utf8');
  expect(checkModuleSource('src/application/workbench/windowChrome.ts', pureSource)).toEqual([]);
  expect(
    checkModuleSource(
      'src/application/workbench/windowChrome.ts',
      'import {readTauriPlatformInfo} from "../../platform/tauri/runtime"',
    ),
  ).not.toEqual([]);
  expect(
    checkModuleSource('src/application/workbench/windowChrome.ts', 'const w = window.innerWidth;'),
  ).not.toEqual([]);

  for (const shellFile of [
    'src/components/header/FrameBar.tsx',
    'src/components/header/TopBar.tsx',
    'src/components/header/WindowControls.tsx',
    'src/components/header/useWindowChrome.ts',
    'src/components/workbench/WorkbenchEmpty.tsx',
  ]) {
    const content = await readFile(shellFile, 'utf8');
    expect(checkModuleSource(shellFile, content)).toEqual([]);
    expect(
      checkModuleSource(
        shellFile,
        'import type {ChromeLayout} from "@/src/platform/tauri/windowChrome"',
      ),
    ).not.toEqual([]);
  }
});

it('validates window appearance specs strictly with #rrggbb hex and light/dark scheme', () => {
  expect(
    parseWindowAppearanceSpec({
      scheme: 'dark',
      backgroundHex: '#0a0a0a',
      roundedCorners: true,
    }),
  ).toEqual({
    scheme: 'dark',
    backgroundHex: '#0a0a0a',
    roundedCorners: true,
  });
  expect(
    parseWindowAppearanceSpec({
      scheme: 'light',
      backgroundHex: '#F5F5F5',
      roundedCorners: false,
    }),
  ).toEqual({
    scheme: 'light',
    backgroundHex: '#F5F5F5',
    roundedCorners: false,
  });
  expect(
    parseWindowAppearanceSpec({scheme: 'system', backgroundHex: '#0a0a0a', roundedCorners: true}),
  ).toBeUndefined();
  expect(
    parseWindowAppearanceSpec({scheme: 'dark', backgroundHex: '#fff', roundedCorners: true}),
  ).toBeUndefined();
  expect(
    parseWindowAppearanceSpec({scheme: 'dark', backgroundHex: '#0a0a0aff', roundedCorners: true}),
  ).toBeUndefined();
  expect(
    parseWindowAppearanceSpec({scheme: 'dark', backgroundHex: '0a0a0a', roundedCorners: true}),
  ).toBeUndefined();
});

it('updates meta[name="theme-color"] on Web without invoking native sync_window_theme', async () => {
  native.isTauri.mockReturnValue(false);
  const head = document.createElement('head');
  const fakeDoc = {
    head,
    createElement: (tag: string) => document.createElement(tag),
  } as unknown as Document;

  const webPort = createWebWindowAppearancePort(fakeDoc);
  await webPort.syncAppearance({
    scheme: 'dark',
    backgroundHex: '#0a0a0a',
    roundedCorners: true,
  });
  expect(head.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#0a0a0a');

  await syncWindowAppearance(
    {
      scheme: 'light',
      backgroundHex: '#f5f5f5',
      roundedCorners: true,
    },
    fakeDoc,
  );
  expect(head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
  expect(head.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#f5f5f5');
  expect(native.invoke).not.toHaveBeenCalled();
});

it('forwards appearance spec to native sync_window_theme on Tauri desktop and reports errors quietly', async () => {
  native.isTauri.mockReturnValue(true);
  native.invoke.mockResolvedValue(undefined);
  const head = document.createElement('head');
  const fakeDoc = {
    head,
    createElement: (tag: string) => document.createElement(tag),
  } as unknown as Document;

  await syncWindowAppearance(
    {
      scheme: 'light',
      backgroundHex: '#f5f5f5',
      roundedCorners: true,
    },
    fakeDoc,
  );
  expect(head.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#f5f5f5');
  expect(native.invoke).toHaveBeenCalledExactlyOnceWith(
    'sync_window_theme',
    expect.objectContaining({
      scheme: 'light',
      backgroundHex: '#f5f5f5',
      roundedCorners: true,
      callId: expect.any(String),
    }),
  );

  native.invoke.mockRejectedValueOnce(new Error('dwm unavailable'));
  await expect(
    syncWindowAppearance(
      {
        scheme: 'dark',
        backgroundHex: '#0a0a0a',
        roundedCorners: false,
      },
      fakeDoc,
    ),
  ).resolves.toBeUndefined();
  expect(failures.reportFailure).toHaveBeenCalledTimes(1);
  expect(failures.reportFailure.mock.calls[0]?.[0]).toMatchObject({
    category: 'app-internal-failed',
    source: 'window-chrome/sync-appearance',
  });
});

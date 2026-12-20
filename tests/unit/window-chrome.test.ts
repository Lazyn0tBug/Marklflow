import {readFile} from 'node:fs/promises';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {
  DEFAULT_WINDOW_CHROME,
  chromeLayout,
  parseWindowChromeConfig,
} from '@/src/application/workbench/windowChrome';
import {
  createWebWindowChromePort,
  readInjectedWindowChrome,
  readWindowChrome,
  readonlyWindowChromeActions,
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

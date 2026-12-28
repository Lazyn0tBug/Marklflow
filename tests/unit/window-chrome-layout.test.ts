import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import type {ChromeLayout} from '@/src/application/workbench/windowChrome';

/**
 * **外框形状第一帧就对** ✓（《启动与加载》§7 ✓）⇒⇒ 原生侧挂好的那一份是初值 ⇒⇒
 * ⇒⇒ 不再先按原生画、再跳成自绘 ⇒⇒ 没有那一份时才走异步那次读 ✓。
 */
const native = vi.hoisted(() => ({isTauri: vi.fn(), invoke: vi.fn()}));
vi.mock('@tauri-apps/api/core', () => native);
vi.mock('@/src/platform/failures', () => ({reportFailure: vi.fn()}));

const {useWindowChromeLayout} = await import('@/src/components/header/useWindowChrome');

let host: HTMLDivElement;
let root: Root;
let seen: ChromeLayout[];

function Probe() {
  seen.push(useWindowChromeLayout());
  return null;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  seen = [];
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('draws the self-drawn frame on the very first render when the native side injected it', async () => {
  vi.stubGlobal('__MARKFLOW_WINDOW_CHROME__', Object.freeze({mode: 'custom', style: 'windows'}));
  await act(async () => root.render(createElement(Probe)));
  expect(seen[0]).toMatchObject({drag: true, buttons: true, style: 'windows'});
  expect(seen.every((layout) => layout.buttons)).toBe(true);
  expect(native.invoke).not.toHaveBeenCalled();
});

it('still asks the native side when nothing was injected', async () => {
  native.isTauri.mockReturnValue(true);
  native.invoke.mockResolvedValue({
    os: 'windows',
    arch: 'x86_64',
    version: '0.9.9',
    windowLabel: 'main',
    webviewLabel: 'main',
    windowChrome: 'custom',
    windowStyle: 'app',
  });
  await act(async () => root.render(createElement(Probe)));
  expect(seen[0]).toMatchObject({buttons: false});
  expect(seen.at(-1)).toMatchObject({buttons: true});
  expect(native.invoke).toHaveBeenCalledExactlyOnceWith('get_platform_info');
});

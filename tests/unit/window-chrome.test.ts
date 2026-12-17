import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {
  chromeLayout,
  readInjectedWindowChrome,
  readWindowChrome,
} from '@/src/platform/tauri/windowChrome';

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

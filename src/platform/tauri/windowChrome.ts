import {
  DEFAULT_WINDOW_CHROME,
  chromeLayout,
  parseWindowChromeConfig,
  windowChromeModeSchema,
  windowStyleSchema,
  type ChromeLayout,
  type WindowChromeActions,
  type WindowChromeConfig,
  type WindowChromeMode,
  type WindowStyle,
} from '../../application/workbench/windowChrome';
import {reportFailure} from '../failures';
import {readTauriPlatformInfo} from './runtime';

/**
 * **Tauri 桌面端窗口外框适配** ✓ ⇒⇒
 *
 * 纯契约、模式校验与布局计算已上提至 `src/application/workbench/windowChrome.ts`；
 * 本模块仅保留 Tauri 注入态读取、`get_platform_info` 查询与 `@tauri-apps/api/window` 窗口 IPC 动作 ✓。
 */

export {
  DEFAULT_WINDOW_CHROME,
  chromeLayout,
  windowChromeModeSchema,
  windowStyleSchema,
  type ChromeLayout,
  type WindowChromeActions,
  type WindowChromeConfig,
  type WindowChromeMode,
  type WindowStyle,
};

/** 原生侧在页面脚本之前挂上的那一份 ✓ ⇒⇒ 名字与 `chrome.rs` 的 `PAGE_GLOBAL` 同一个 ✓ ⇒⇒ */
const INJECTED_GLOBAL = '__MARKFLOW_WINDOW_CHROME__';

/**
 * **第一帧就能读到的外框答案** ✓ ⇒⇒ 同步 ✓ ⇒⇒ 不用等一次原生调用 ✓ ⇒⇒
 *
 * 没有或格式不合法时返回 undefined，由调用方退回异步查询。
 */
export function readInjectedWindowChrome(): WindowChromeConfig | undefined {
  return parseWindowChromeConfig(Reflect.get(globalThis, INJECTED_GLOBAL));
}

/**
 * **查询当前窗口的外框配置** ✓ ⇒⇒ 非桌面端或查询失败时退回 `DEFAULT_WINDOW_CHROME`（原生外框）。
 */
export async function readWindowChrome(): Promise<WindowChromeConfig> {
  try {
    const info = await readTauriPlatformInfo();
    return {
      mode: info?.windowChrome ?? DEFAULT_WINDOW_CHROME.mode,
      style: info?.windowStyle ?? DEFAULT_WINDOW_CHROME.style,
    };
  } catch (error) {
    await reportFailure({
      category: 'app-internal-failed',
      detail: String(error),
      cause: error,
      source: 'window-chrome/read-mode',
    });
    return DEFAULT_WINDOW_CHROME;
  }
}

/**
 * **窗口控制动作的 Tauri 原生实现** ✓ ⇒⇒ 原生 SDK 仅在此处按需动态导入 ✓。
 */
export async function windowChromeActions(): Promise<WindowChromeActions> {
  const {getCurrentWindow} = await import('@tauri-apps/api/window');
  const window = getCurrentWindow();
  return {
    minimize: async () => {
      await window.minimize();
    },
    toggleMaximize: async () => {
      await window.toggleMaximize();
    },
    close: async () => {
      await window.close();
    },
    isMaximized: async () => window.isMaximized(),
    startDragging: async () => {
      await window.startDragging();
    },
    onResized: async (work) => window.onResized(work),
  };
}

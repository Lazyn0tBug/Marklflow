import {
  DEFAULT_WINDOW_CHROME,
  chromeLayout,
  parseWindowChromeConfig,
  type ChromeLayout,
  type WindowChromeActions,
  type WindowChromeConfig,
  type WindowChromeMode,
  type WindowChromePort,
  type WindowStyle,
} from '../application/workbench/windowChrome';
import {
  readInjectedWindowChrome as readInjectedTauriWindowChrome,
  readWindowChrome as readTauriWindowChrome,
  windowChromeActions as tauriWindowChromeActions,
} from './tauri/windowChrome';

/**
 * **中立平台层的窗口外框入口** ✓ ⇒⇒
 *
 * 通用外壳与 Hook 只从这里（以及纯层 `application/workbench/windowChrome`）获取外框读取与动作能力，
 * 不再直接依赖 `src/platform/tauri/windowChrome` ✓。
 * Web 端提供只读默认适配（`readonlyWindowChromeActions` / `createWebWindowChromePort`）；
 * 桌面端按需懒加载 Tauri 窗口 IPC 动作 ✓。
 */

export {
  DEFAULT_WINDOW_CHROME,
  chromeLayout,
  parseWindowChromeConfig,
  type ChromeLayout,
  type WindowChromeActions,
  type WindowChromeConfig,
  type WindowChromeMode,
  type WindowChromePort,
  type WindowStyle,
};

/** Web 端只读默认窗口动作适配：不触发原生 SDK，所有动作安全空转。 */
export const readonlyWindowChromeActions: WindowChromeActions = {
  minimize: async () => {},
  toggleMaximize: async () => {},
  close: async () => {},
  isMaximized: async () => false,
  startDragging: async () => {},
  onResized: async () => () => {},
};

/** Web 端只读默认窗口外框端口：恒返回系统原生外框与只读空动作。 */
export function createWebWindowChromePort(): WindowChromePort {
  return {
    readInjected: () => undefined,
    readConfig: async () => DEFAULT_WINDOW_CHROME,
    loadActions: async () => readonlyWindowChromeActions,
  };
}

export function readInjectedWindowChrome(): WindowChromeConfig | undefined {
  return readInjectedTauriWindowChrome();
}

export async function readWindowChrome(): Promise<WindowChromeConfig> {
  return readTauriWindowChrome();
}

export async function windowChromeActions(): Promise<WindowChromeActions> {
  return tauriWindowChromeActions();
}

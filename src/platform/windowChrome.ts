import {
  DEFAULT_WINDOW_CHROME,
  chromeLayout,
  parseWindowAppearanceSpec,
  parseWindowChromeConfig,
  windowAppearanceSpecSchema,
  type ChromeLayout,
  type WindowAppearancePort,
  type WindowAppearanceSpec,
  type WindowChromeActions,
  type WindowChromeConfig,
  type WindowChromeMode,
  type WindowChromePort,
  type WindowStyle,
} from '../application/workbench/windowChrome';
import {
  readInjectedWindowChrome as readInjectedTauriWindowChrome,
  readWindowChrome as readTauriWindowChrome,
  syncTauriWindowAppearance,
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
  parseWindowAppearanceSpec,
  parseWindowChromeConfig,
  windowAppearanceSpecSchema,
  type ChromeLayout,
  type WindowAppearancePort,
  type WindowAppearanceSpec,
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

/**
 * Web 端窗口外观同步：更新 `<meta name="theme-color">`，`roundedCorners` 静默忽略
 * （《原生执行器端口与双端演进契约》§2.2）。
 */
export async function syncWebWindowAppearance(
  spec: WindowAppearanceSpec,
  root: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): Promise<void> {
  const validated = windowAppearanceSpecSchema.parse(spec);
  if (!root?.head) return;
  let meta = root.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = root.createElement('meta');
    meta.name = 'theme-color';
    root.head.appendChild(meta);
  }
  meta.content = validated.backgroundHex;
}

/** Web 端窗口外观同步端口（纯浏览器实现，不触发原生 SDK）。 */
export function createWebWindowAppearancePort(root?: Document): WindowAppearancePort {
  return {
    syncAppearance: (spec) => syncWebWindowAppearance(spec, root),
  };
}

/**
 * 统一窗口外观同步入口：更新文档 `<meta name="theme-color">`，
 * 并在 Tauri 桌面壳下同步原生窗口明暗主题、背景色与圆角偏好。
 */
export async function syncWindowAppearance(
  spec: WindowAppearanceSpec,
  root?: Document,
): Promise<void> {
  await syncWebWindowAppearance(spec, root);
  await syncTauriWindowAppearance(spec);
}

/** 默认宿主窗口外观同步端口（自动分流 Web / 桌面原生）。 */
export const defaultWindowAppearancePort: WindowAppearancePort = {
  syncAppearance: (spec) => syncWindowAppearance(spec),
};

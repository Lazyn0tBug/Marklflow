import type {FullscreenPort} from '../../application/workbench/fullscreen';

/**
 * **桌面端全屏适配** ✓（Tauri 窗口 SDK ✓；规格：`docs/specs/command-dock.md` ✓）。
 *
 * **退出只经本应用的入口** ✓（F11 与坞按钮 ✓）⇒⇒ 订阅给的是应用记账的态 ✓；
 * 原生层的窗口尺寸变化不打这套账 ✓（与 Web 端"跟浏览器事实"的差异记在契约里 ✓）。
 *
 * **账本必须单实例** ✓：分发器、坞、订阅者拿到的必须是**同一份账本** ✓
 * ⇒⇒ 适配器按 Promise 记忆化 ✓（每次新建实例 ⇒⇒ 各记各的账 ⇒⇒ 订阅者永远收不到翻转 ✓）。
 */

/** **SDK 窗口面的最小契约** ✓：账本逻辑只认这两下 ✓（注入即可测 ✓ 不必起 Tauri ✓）。 */
export interface TauriWindowFullscreen {
  isFullscreen(): Promise<boolean>;
  setFullscreen(fullscreen: boolean): Promise<void>;
}

export function createTauriFullscreenPort(window: TauriWindowFullscreen): FullscreenPort {
  let accounted: boolean | undefined;
  const listeners = new Set<(fullscreen: boolean) => void>();
  const setAccounted = (fullscreen: boolean) => {
    if (accounted === fullscreen) return;
    accounted = fullscreen;
    for (const listener of [...listeners]) listener(accounted);
  };
  return {
    enter: async () => {
      await window.setFullscreen(true);
      setAccounted(true);
    },
    exit: async () => {
      await window.setFullscreen(false);
      setAccounted(false);
    },
    isFullscreen: async () => {
      // **首读取事实** ✓：构造时没读过就从 SDK 问一次 ✓（应用记账跟着现实起步 ✓）。
      accounted ??= await window.isFullscreen();
      return accounted;
    },
    subscribe: async (work) => {
      listeners.add(work);
      return () => listeners.delete(work);
    },
  };
}

let singleton: Promise<FullscreenPort> | null = null;

/** **记忆化的桌面适配器** ✓：所有调用方共享同一份账本 ✓（INV：状态不碎裂 ✓）。 */
export function tauriFullscreenPort(): Promise<FullscreenPort> {
  singleton ??= (async () => {
    const {getCurrentWindow} = await import('@tauri-apps/api/window');
    return createTauriFullscreenPort(getCurrentWindow());
  })();
  return singleton;
}

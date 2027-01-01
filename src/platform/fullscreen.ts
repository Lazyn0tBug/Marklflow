import type {FullscreenPort} from '../application/workbench/fullscreen';
import {reportFailure} from './failures';
import {isDesktopRuntime} from './tauri/runtime';
import {tauriFullscreenPort} from './tauri/fullscreen';
import {webFullscreenPort} from './web/fullscreen';

/**
 * **中立平台层的全屏入口** ✓（同 `windowChrome`/`documentStore` 的先例 ✓）：
 * 通用外壳只从这里取全屏能力 ✓ 不直连 Tauri/Web 适配 ✓。
 * 按调用时的运行形态路由 ✓（`INV-WB-20` 同款 ✓）；**同一形态共用同一实例** ✓
 * ⇒⇒ 桌面端的记账账本与订阅者之间不碎裂 ✓（Web 端实时读文档事实 ✓ 本就无账本 ✓）。
 */

export type {FullscreenPort};

let cached: Promise<FullscreenPort> | null = null;

/** **同一形态共用同一实例** ✓：账本与订阅按形态各存一份 ✓ 调用方之间不碎裂 ✓。 */
export function resolveFullscreenPort(): Promise<FullscreenPort> {
  cached ??= (async () =>
    (await isDesktopRuntime()) ? tauriFullscreenPort() : webFullscreenPort())();
  return cached;
}

/** **调用方持有的便捷门面** ✓：每次动作都按当下形态路由 ✓ 订阅只订当次选中的那一侧 ✓。 */
export const defaultFullscreenPort = {
  enter: async () => (await resolveFullscreenPort()).enter(),
  exit: async () => (await resolveFullscreenPort()).exit(),
  isFullscreen: async () => (await resolveFullscreenPort()).isFullscreen(),
  subscribe: async (work: (fullscreen: boolean) => void) =>
    (await resolveFullscreenPort()).subscribe(work),
};

/**
 * **全屏切换只此一处** ✓：按**当下事实**翻 ✓（读事实而非本地期望 ✓——
 * Web 端浏览器可原生退出 ✓）；F11 处理器与坞的全屏座位都调它 ✓（INV-DOCK-4 ✓）。
 *
 * **SDK 拒绝在此接住** ✓（Windows 能力缺失现场 ✓）：调用方都是 `void` ✓
 * ⇒⇒ 不接住就会逃成未处理 rejection ✓；走失败出口 ⇒⇒ 用户有通知、日志有定位 ✓。
 */
export async function toggleFullscreen(): Promise<void> {
  try {
    const port = await resolveFullscreenPort();
    if (await port.isFullscreen()) return port.exit();
    return port.enter();
  } catch (error) {
    await reportFailure({
      category: 'invoke-rejected',
      source: 'fullscreen:toggle',
      detail: String(error),
      cause: error,
    });
  }
}

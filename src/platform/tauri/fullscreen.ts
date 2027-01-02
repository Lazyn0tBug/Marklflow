import type {FullscreenPort} from '../../application/workbench/fullscreen';
import {reportCapture, rejectionSource} from '../capture';

/**
 * **桌面端全屏适配** ✓（Tauri 窗口 SDK ✓；规格：`docs/specs/command-dock.md` ✓）。
 *
 * **态跟原生事实走** ✓（与 Web 端"跟浏览器事实"同一语义 ✓ 2027-01-01 ✓）：
 * 原生退出路径（macOS 的 Esc 与绿灯按钮 ✓）不经本应用的门 ✓
 * ⇒⇒ 账本靠**原生尺寸变化时重读 SDK** 纠正 ✓——
 * tao 在原生翻转的边界记账（进入在动画起点 ✓、退出的完成点显式发 resize ✓）
 * ⇒⇒ 重读到的就是终态 ✓ 中间重读同值不抖 ✓。
 *
 * **账本必须单实例** ✓：分发器、坞、订阅者拿到的必须是**同一份账本** ✓
 * ⇒⇒ 适配器按 Promise 记忆化 ✓（每次新建实例 ⇒⇒ 各记各的账 ⇒⇒ 订阅者永远收不到翻转 ✓）。
 */

/** **SDK 窗口面的最小契约** ✓：账本逻辑认这三下 ✓（注入即可测 ✓ 不必起 Tauri ✓）。 */
export interface TauriWindowFullscreen {
  isFullscreen(): Promise<boolean>;
  setFullscreen(fullscreen: boolean): Promise<void>;
  /** **原生尺寸变化** ✓：翻转的完成（含原生退出那一下 ✓）都会走这里 ✓。 */
  onResized(handler: () => void): Promise<() => void>;
}

export function createTauriFullscreenPort(window: TauriWindowFullscreen): FullscreenPort {
  let accounted: boolean | undefined;
  // **落账纪元** ✓：每落一次账就进一格 ✓——对账拿它认自己的读是不是陈的 ✓。
  let writes = 0;
  const listeners = new Set<(fullscreen: boolean) => void>();
  const notify = (fullscreen: boolean) => {
    // **同值不重复通知** ✓：重复 enter/exit ✓、对账读到同值 ✓ 都不惊动订阅者 ✓。
    if (accounted === fullscreen) return;
    accounted = fullscreen;
    for (const listener of [...listeners]) listener(accounted);
  };
  // **对账** ✓：原生尺寸变化时重读 SDK 事实 ✓。自己的门（`enter`/`exit` ✓）仍**即时落账** ✓
  // ——对账只负责"不经我们的门"的那部分事实 ✓。
  //
  // **陈读丢弃** ✓：读出去到读回来的窗口里若发生过落账（自己的门 ✓、更新的对账 ✓）
  // ⇒⇒ 这一份是旧事实 ✗ 不落账 ✓（翻转本身的那串 resize 会带着新纪元再来 ✓）。
  // **首账静默** ✓：账本还没记过时把事实悄悄落账 ✓——订阅者只在"翻转"时收到通知 ✓
  // （与 Web 端同语义 ✓ 首账不是翻转 ✓）。
  const report = (error: unknown) => {
    // **SDK 拒绝在调用点接住** ✓（e-1 同族 ✗）：对账随每次 resize 走 ✓
    // ⇒⇒ 走捕获出口（同一来源由去重窗口限流 ✓）⇒⇒ 不逃成未处理 rejection ✓。
    void reportCapture('rejection', error, rejectionSource(error));
  };
  const reconcile = () => {
    const seenWrites = writes;
    return window.isFullscreen().then((fact) => {
      if (writes !== seenWrites) return;
      if (accounted === undefined) accounted = fact;
      else notify(fact);
    });
  };
  void window.onResized(() => reconcile().catch(report)).catch(report);
  return {
    enter: async () => {
      await window.setFullscreen(true);
      writes += 1;
      notify(true);
    },
    exit: async () => {
      await window.setFullscreen(false);
      writes += 1;
      notify(false);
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

import type {FullscreenPort} from '../../application/workbench/fullscreen';

/**
 * **Web 端全屏适配** ✓（Fullscreen API ✓；规格：`docs/specs/command-dock.md` ✓）。
 *
 * **状态跟着浏览器事实走** ✓：订阅 `fullscreenchange` ✓——
 * 用户按 Esc 原生退出（那是浏览器的退出 ✓ 不是页面的 ✓）时，订阅者照样知道 ✓。
 *
 * **API 不在（老宿主/测试环境）⇓ 安全空转** ✓：功能因它不坏 ✓
 * （与预览高亮的降级同一纪律 ✓）。
 */
export function webFullscreenPort(): FullscreenPort {
  const supported = () => typeof document !== 'undefined' && 'fullscreenEnabled' in document;
  const current = () => supported() && document.fullscreenElement !== null;
  return {
    enter: async () => {
      if (!supported() || current()) return;
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // **拒绝也是事实** ✓（用户连按 Esc 的瞬间/权限策略 ✓）：吞掉，态由订阅纠正 ✓。
      }
    },
    exit: async () => {
      if (!current()) return;
      try {
        await document.exitFullscreen();
      } catch {
        // 同上：态由订阅纠正 ✓。
      }
    },
    isFullscreen: async () => current(),
    subscribe: async (work) => {
      if (!supported()) return () => {};
      const listener = () => work(current());
      document.addEventListener('fullscreenchange', listener);
      return () => document.removeEventListener('fullscreenchange', listener);
    },
  };
}

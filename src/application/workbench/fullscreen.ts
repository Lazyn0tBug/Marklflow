/**
 * **全屏端口契约** ✓（纯应用层，无 DOM / 平台依赖 ✓；规格：`docs/specs/command-dock.md` ✓）。
 *
 * **语义一致、功能各自实现** ✓：Web 走 Fullscreen API、桌面走 Tauri 窗口 SDK，
 * 两边给的是同一组动作（同 `windowChrome` 的先例 ✓）。
 *
 * **状态必须跟着事实走** ✓：Web 端浏览器可原生退出全屏（Esc 是浏览器的 ✓ 不是页面的 ✓）
 * ⇒⇒ 端口带订阅 ✓ 调用方读的是"现在是不是全屏"这个事实 ✓ 不是自己上一次命令的期望 ✓。
 * 桌面端退出只经本应用的入口（F11 与坞按钮 ✓）⇒⇒ 订阅给的是应用自己记账的态 ✓。
 */
export interface FullscreenPort {
  /** 进入全屏 ✓（调用方须由用户手势发起 ✓：按钮点击与快捷键都是手势 ✓）。 */
  enter(): Promise<void>;
  /** 退出全屏 ✓。 */
  exit(): Promise<void>;
  /** **现在**是不是全屏 ✓（读事实 ✓ 不是读期望 ✓）。 */
  isFullscreen(): Promise<boolean>;
  /**
   * 订阅全屏态变化 ✓：Web 端跟浏览器事实（含原生退出 ✓）✓；
   * 桌面端跟应用记账的态 ✓。返回取消订阅函数 ✓。
   */
  subscribe(work: (fullscreen: boolean) => void): Promise<() => void>;
}

/**
 * **OS 事实** ✓：键位这类宿主约定按它各归各 ✓
 * （全屏键：桌面 macOS 与 Windows/Linux 不同 ✓ `docs/specs/global-shortcuts.md` ✓）。
 *
 * **平台串两种运行形态都在** ✓（WKWebView 与 WebView2 同一判法 ✓）
 * ⇒⇒ 不必分形态探测 ✓；无 navigator 的环境（SSR/测试桩 ✓）安全答否 ✓。
 */
export function isMacRuntime(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac/i.test(navigator.platform || navigator.userAgent);
}

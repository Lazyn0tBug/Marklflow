/**
 * 中立平台启动打点入口（Web 浏览器与桌面 WebView 共用）。
 *
 * 仅薄转发 `./web/startupTiming`，保持零额外依赖以维持主入口首个导入的 `script` 时刻语义。
 */
export {
  createStartupClock,
  libraryBytes,
  startupClock,
  type StartupClock,
  type StartupClockPorts,
} from './web/startupTiming';

/**
 * 中立平台错误捕获与事件回传入口（Web 浏览器与桌面 WebView 共用）。
 *
 * UI 组件、应用壳与共享平台入口统一消费本模块，不直接耦合 `platform/web/capture` 具体路径。
 */
export {
  hereSource,
  installWindowCapture,
  isAppReady,
  markAppReady,
  reactSource,
  rejectionSource,
  reportCapture,
  reportEvent,
} from './web/capture';

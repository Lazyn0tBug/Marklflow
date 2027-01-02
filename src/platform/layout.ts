/**
 * 中立平台版面与光学度量入口（Web 浏览器与桌面 WebView 共用的 DOM / CSSOM / Canvas 原语）。
 *
 * 统一对外暴露面板观察器、预览源码块定位与文字光学对齐度量；具体浏览器测量实现保持在
 * `platform/web/` 并与 `src/application/layout/readings.ts` 的读数清单对账。
 */
export {
  observePaneLayout,
  type PaneObservation,
  type PaneReading,
} from './web/layout/paneObservation';
export {
  previewBlockAtLine,
  previewBlockAtTop,
  previewPlacementTop,
  previewSourceBlocks,
  type SourceBlock,
} from './web/layout/previewBlocks';
export {previewScrollRatio} from './web/layout/previewScroll';
export {inkCenterOffset, measureOpticalShift} from './web/textMetrics';

/**
 * 中立平台诊断环形缓冲入口（Web 浏览器与桌面 WebView 共用）。
 *
 * 表现层与业务壳经本入口写入或读取有界诊断轨迹，不直接依赖 `platform/web/*`。
 */
export {diagnostic, diagnosticTrace, resetDiagnosticTrace} from './web/diagnostics';

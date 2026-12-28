import type {ProblemReport, WebEvent} from '../application/messages';

/**
 * **页面侧的日志载荷** ✓ ⇒⇒ 桌面与浏览器发的是同一份形状 ✓ ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ 原生侧按它收并记进日志 ⇒⇒ 浏览器侧按它写进开发服务器那份 ⇒⇒⇒④
 * ⇒⇒ 两边读法一致 ⇒⇒ 那份文件与原生那份能对着读 ⇒⇒⇒④
 *
 * **载荷的字段名与原生侧那份一致** ✓ ⇒⇒ 一处形状 ⇒⇒ 两处实现 ⇒⇒⇒④
 */
export type LogPayload = Record<string, unknown>;

const DIAGNOSTIC_ID_PATTERN = /^e-[1-9]\d{0,11}$/;

/** 仅放行受控诊断锚点格式（`^e-[1-9]\d{0,11}$`，如 `e-3`），非法值静默忽略（INV-LOG-2）。 */
export function validDiagnosticId(value: string | undefined): string | undefined {
  return value !== undefined && DIAGNOSTIC_ID_PATTERN.test(value) ? value : undefined;
}

/**
 * **一次业务事件的载荷** ✓ ⇒⇒⇒④
 *
 * **字段名与原生侧那份一致** ✓ ⇒⇒ 原生侧按这些名字收 ⇒⇒⇒④
 */
export function eventPayload(event: WebEvent): LogPayload {
  const diagnosticId = validDiagnosticId(event.diagnosticId);
  return {
    event: event.kind,
    ...(event.callId === undefined ? {} : {call_id: event.callId}),
    ...(diagnosticId === undefined ? {} : {diagnostic_id: diagnosticId}),
    ...(event.command === undefined ? {} : {command: event.command}),
    ...(event.result === undefined ? {} : {result: event.result}),
    // **失败类别** ✓ ⇒⇒ 与失败报告那份同一张封闭词表 ✓ ⇒⇒ 原生侧按名字收 ✓。
    ...(event.errorCategory === undefined ? {} : {error_category: event.errorCategory}),
    // **这次导出的产物** ✓ ⇒⇒ 固定枚举 ✓ ⇒⇒⇒④
    ...(event.exportFormat === undefined ? {} : {export_format: event.exportFormat}),
    // **定位串有界** ✓ ⇒⇒ 与失败报告那份同一判法（200 ✓）⇒⇒ 资源事件靠它答"哪条引用、什么判由" ✓。
    ...(event.source === undefined ? {} : {source: event.source.slice(0, 200)}),
    // **启动各段的时刻** ✓ ⇒⇒ 键原样带过去 ✓（与原生侧那份结构同名 ✓）。
    ...(event.timings === undefined ? {} : {timings: event.timings}),
    ...(event.documents === undefined ? {} : {documents: event.documents}),
    ...(event.bytes === undefined ? {} : {bytes: event.bytes}),
  };
}

/**
 * **一次失败报告的载荷** ✓ ⇒⇒⇒④
 *
 * **不带命令名** ✓ ⇒⇒ 命令名若不在允许清单里 ⇒⇒ 整条载荷会被拒收 ⇒⇒ 那条失败就没了 ✓ ⇒⇒⇒④
 */
export function reportPayload(report: ProblemReport): LogPayload {
  const diagnosticId = validDiagnosticId(report.diagnosticId);
  return {
    event: 'page_error',
    error_category: report.category,
    source: report.source?.slice(0, 200),
    // **受控诊断锚点** ✓ ⇒⇒ 贯通界面通知编号与桌面落盘日志（INV-LOG-2）✓
    ...(diagnosticId === undefined ? {} : {diagnostic_id: diagnosticId}),
    // **关联 id** ✓ ⇒⇒ 原生侧按它把这次失败落在**同一个 span** 里 ✓ ⇒⇒⇒④
    ...(report.callId === undefined ? {} : {call_id: report.callId}),
  };
}

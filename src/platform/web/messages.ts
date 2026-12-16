import type {MessagePort, ProblemReport, WebEvent} from '../../application/messages';
import {eventPayload, reportPayload, type LogPayload} from '../logPayload';
import {DEV_LOG_PATH} from '../devLogPath';
import {pageBuildCommit} from '../buildInfo';

/**
 * 浏览器构建的出口 ✓：**原始文本进控制台** ✓（这里没有原生日志可去 ✓），
 * 类别与诊断 id 一并带上 ✓，便于在控制台里按类别筛 ✓ ⇒⇒ 也对得上用户面那条 ✓。
 *
 * **原始异常按它自己打** ✓（`cause` ✓）⇒⇒ 控制台给的是**可点的栈** ✓ ⇒⇒ 没有就退回文本 ✓。
 *
 * 应用层不碰 console ✓：走这个端口 ✓。
 *
 * **开发服务器上另有一份文件** ✓ ⇒⇒ `bun run dev` 那一轮也留下日志 ✓ ⇒⇒⇒④
 * **为什么** ⇒⇒ 浏览器那一轮没有原生日志 ⇒⇒ 失败只在控制台里 ⇒⇒ 关掉标签页就没了 ⇒⇒⇒④
 * ⇒⇒ 下一轮同样失败时就没有证据可看 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 那份文件与原生那份同形 ⇒⇒ 两边能对着读 ⇒⇒⇒④**
 */
/**
 * **把载荷送到开发服务器** ✓ ⇒⇒ 那边写进文件 ✓ ⇒⇒⇒④
 *
 * **只在开发服务器下走** ✓ ⇒⇒ 生产构建没有那个出口 ⇒⇒ 不白发一次请求 ✓ ⇒⇒⇒④
 * **发不出去也不算数** ✓ ⇒⇒ 日志不是业务路径 ⇒⇒ 失败不报给用户 ✓ ⇒⇒⇒④
 */
export type DevLogRelay = (payload: LogPayload) => void;

export function relayToDevServer(payload: LogPayload): void {
  if (!import.meta.env.DEV) return;
  void fetch(DEV_LOG_PATH, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({...payload, build: pageBuildCommit}),
  }).catch(() => undefined);
}

/**
 * **浏览器那一侧的端口** ✓ ⇒⇒ 控制台照旧 ⇒⇒ 开发服务器上另留一份文件 ✓ ⇒⇒⇒④
 *
 * **为什么做成工厂** ⇒⇒ 那一趟发送要能单测 ⇒⇒⇒④
 */
export function createWebMessagePort(relay: DevLogRelay = relayToDevServer): MessagePort {
  return {
    /**
     * **业务事件也进控制台** ✓ ⇒⇒ 浏览器构建里**看得见页面做了什么** ✓ ⇒⇒
     * 与原生构建的日志对得上同一套事件名 ✓ ⇒⇒ 两边读法一致 ✓。
     */
    async event(event: WebEvent): Promise<void> {
      console.info(
        '[event]',
        event.kind,
        event.callId ?? '',
        event.command ?? '',
        event.result ?? '',
        // **这次导出的产物** ✓ ⇒⇒ 与日志那边同一套字段 ✓ ⇒⇒
        event.exportFormat ?? '',
        // **定位串** ✓ ⇒⇒ 资源事件靠它答"哪条引用、什么判由" ✓。
        event.source ?? '',
      );
      relay(eventPayload(event));
    },
    async report(report: ProblemReport): Promise<void> {
      console.error(
        '[message]',
        report.category,
        report.diagnosticId ?? '',
        report.cause ?? report.detail ?? '',
        // **定位串也在这儿** ✓ ⇒⇒ 与日志里那一条对得上 ✓ ⇒⇒ 找出处不用两处对 ✓。
        report.source ?? '',
        // **关联 id** ✓ ⇒⇒ 与那次调用的 `call_started` / `call_finished` 对得上 ✓ ⇒⇒
        report.callId ?? '',
      );
      relay(reportPayload(report));
    },
  };
}

export const webMessagePort: MessagePort = createWebMessagePort();

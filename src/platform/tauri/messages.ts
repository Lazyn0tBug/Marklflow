import type {MessagePort, ProblemReport, WebEvent} from '../../application/messages';
import {pageBuildCommit} from '../buildInfo';
import {eventPayload, reportPayload} from '../logPayload';
import {readRuntimePrefs} from './runtime';

export type LogChannelStatus =
  | 'idle'
  | 'accepted'
  | 'dropped'
  | 'rejected'
  | 'unavailable'
  | 'timeout'
  | 'failed'
  | 'invalid-receipt';
type NativeBridge = Pick<typeof import('@tauri-apps/api/core'), 'isTauri' | 'invoke'>;
const DEFAULT_TIMEOUT_MS = 200;
const TIMEOUT = Symbol('log-timeout');

/** Bound only the wait: late IPC completion cannot change the settled result. */
async function within<T>(work: Promise<T>, timeoutMs: number): Promise<T | typeof TIMEOUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<typeof TIMEOUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMEOUT), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** One last status, no retry queue and no payload retained. accepted means enqueued, not saved. */
export function createTauriMessagePort(
  loadNative: () => Promise<NativeBridge> = () => import('@tauri-apps/api/core'),
  readTimeout: () => Promise<number | undefined> = async () =>
    (await readRuntimePrefs())?.logCallTimeoutMs,
): MessagePort & {health(): Readonly<{status: LogChannelStatus}>} {
  let status: LogChannelStatus = 'idle';
  let latest = 0;
  let configuredBudget: number | undefined;
  let prefetchStarted = false;
  function ensureTimeoutPrefetch(): void {
    if (prefetchStarted) return;
    prefetchStarted = true;
    try {
      void Promise.resolve(readTimeout())
        .then((value) => {
          if (
            typeof value === 'number' &&
            Number.isInteger(value) &&
            value >= 10 &&
            value <= 2000
          ) {
            configuredBudget = value;
          }
        })
        .catch(() => undefined);
    } catch {
      // 忽略同步抛错，保持默认兜底超时。
    }
  }
  async function send(payload: Record<string, unknown>): Promise<void> {
    const attempt = ++latest;
    let next: LogChannelStatus;
    try {
      // 后台预热运行期超时配置：若已就绪则当次生效，若慢或挂起则立即按 DEFAULT_TIMEOUT_MS 发送，
      // 避免首条 page_ready 被串行阻塞一个完整超时周期。
      ensureTimeoutPrefetch();
      await Promise.resolve();
      const budget = configuredBudget ?? DEFAULT_TIMEOUT_MS;
      const result = await within(
        (async () => {
          const native = await loadNative();
          if (!native.isTauri()) return 'unavailable';
          return await native.invoke<unknown>('log_event', {
            payload: JSON.stringify({...payload, build: pageBuildCommit}),
          });
        })(),
        budget,
      );
      next =
        result === TIMEOUT
          ? 'timeout'
          : result === 'accepted' ||
              result === 'dropped' ||
              result === 'rejected' ||
              result === 'unavailable'
            ? result
            : 'invalid-receipt';
    } catch {
      next = 'failed';
    }
    if (attempt === latest) status = next;
  }
  return {
    health: () => ({status}),
    event: (event: WebEvent) => send(eventPayload(event)),
    report: (report: ProblemReport) => {
      // 桌面端同步将完整上下文（含原始 detail / cause 堆栈）写进 WebView DevTools 控制台，
      // 便于现场排障；落盘 IPC 载荷仍仅由 `reportPayload` 发送受控字段与 `diagnostic_id`。
      const prefix = report.diagnosticId
        ? `[MarkFlow ${report.diagnosticId}] ${report.category}`
        : `[MarkFlow] ${report.category}`;
      const extra: unknown[] = [];
      if (report.detail !== undefined) extra.push(report.detail);
      if (report.cause !== undefined) extra.push(report.cause);
      console.error(prefix, ...extra);
      return send(reportPayload(report));
    },
  };
}

export const tauriMessagePort = createTauriMessagePort();

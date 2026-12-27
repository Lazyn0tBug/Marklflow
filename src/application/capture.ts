import type {MessageCategory, ProblemReport} from './messages';

/**
 * 捕获与分类：未捕获的错误怎么变成**一份报告** ✓。
 *
 * **一份策略，三处捕获** ✓：React 的根选项（渲染期 ✓）、`window.onerror`（脚本 ✓）、
 * `unhandledrejection`（拒绝 ✓）⇒⇒ 三处都走这里 ⇒⇒ 去重与限流只有一处事实 ✓。
 *
 * **去重的键是来源，不是实例** ✓（设计 §2.3 ✓）：一个渲染循环会产生**很多**错误对象 ✓
 * ⇒⇒ 按实例去重就会刷屏 ✓ ⇒⇒ 键 =（类别，来源）✓ ⇒⇒ 同一个问题只报一次 ✓（P-3 ✓）。
 * ⇒⇒ 来源要**能认出"同一个问题"** ✓：渲染期用组件栈的头一帧 ✓、脚本用
 * `文件:行` ✓、拒绝用异常的类型与消息 ✓ ⇒⇒ 同一个抛出点每次都一样 ✓ ⇒⇒ 循环收敛 ✓
 * ⇒⇒ 而**不同的**抛出点仍然各报各的 ✓ ⇒⇒ 一次渲染崩两处不会只看见一处 ✓。
 *
 * **同一个错误对象只报一次** ✓：一个逃出 React 树的错误会**同时**触发 React 的根选项
 * 与 `window.onerror` ✓ ⇒⇒ 报两次 ⇒⇒ 已报过的对象（`WeakSet` ✓）跳过 ✓（设计 §3.2 ✓）。
 *
 * **通道自己失败不再报告自己** ✓：端口的失败被吞掉 ✓ ⇒ 应用不因此崩 ✓（P-4 ✓）
 * ⇒⇒ 也不递归 ✓。
 */

/**
 * 报告的去处 ✓：一个函数 ✓ ⇒⇒ 谁报告都一样 ✓。
 *
 * **它不是端口本身** ✓：端口只管"把类别送进日志或控制台" ✓ ⇒⇒
 * 而"报告"还要**顺带**做别的事（发一条通知 ✓）⇒⇒ 那是平台层那个出口的事 ✓
 * ⇒⇒ 这一层只认这个形状 ✓ ⇒⇒ 单元测试塞个假的进去就行 ✓。
 */
export type FailureSink = (report: ProblemReport) => Promise<void>;

/** 捕获的可选项。 */
export interface CaptureOptions {
  /**
   * 应用侧每秒最多报多少条 ✓。
   *
   * **两层限流** ✓（设计 §2.3 ✓）：应用侧先限 ⇒ 基座再限（20/100 每秒 ✓）
   * ⇒⇒ 应用侧这道是为了**不浪费基座的额度** ✓ ⇒⇒ 突发的一堆问题只留下头几条 ✓。
   */
  maxPerSecond?: number;
  /** 同类同源错误的抑制时长（毫秒）：到期后恢复上报，不永久静默整次会话（INV-LOG-5）。 */
  dedupeTtlMs?: number;
  /** 去重表容量上限：超限时淘汰已过期与最旧条目，防止长会话内存无界增长（INV-LOG-5）。 */
  maxSeenEntries?: number;
  /** 单调时钟源（毫秒）：默认使用 `performance.now()`，测试可注入。 */
  now?: () => number;
}

/** 默认的应用侧限流 ✓：够一次真实故障全报出来 ✓，又不至于刷屏 ✓。 */
export const DEFAULT_MAX_PER_SECOND = 5;
/** 默认去重抑制窗口（30 秒）：足以收敛渲染循环，又能在故障复发时重新可见。 */
export const DEFAULT_DEDUPE_TTL_MS = 30_000;
/** 默认去重表最大条目数。 */
export const DEFAULT_MAX_SEEN_ENTRIES = 256;

function monotonicNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** 原始异常 → 原始文本 ✓：只进控制台 ✓（基座 §5.2 ✓）。 */
export function describeError(error: unknown): string {
  if (error instanceof Error) return error.stack ?? `${error.name}: ${error.message}`;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

/**
 * 捕获器：把一次捕获变成一份报告 ✓。
 *
 * **它不碰任何浏览器接口** ✓ ⇒⇒ 那一层在平台侧 ✓ ⇒⇒ 这份策略可以单测 ✓。
 */
export class ErrorCapture {
  private readonly port: FailureSink;
  private readonly maxPerSecond: number;
  private readonly dedupeTtlMs: number;
  private readonly maxSeenEntries: number;
  private readonly now: () => number;
  /** 处于抑制窗口内的问题 ✓：键 =（类别，来源）→ 过期单调时间戳 ✓。 */
  private readonly seen = new Map<string, number>();
  /** 已经报过的错误对象 ✓：同一个对象只报一次 ✓。 */
  private readonly reported = new WeakSet<object>();
  private windowStart = Number.NEGATIVE_INFINITY;
  private windowCount = 0;

  constructor(port: FailureSink, options: CaptureOptions = {}) {
    this.port = port;
    this.maxPerSecond = options.maxPerSecond ?? DEFAULT_MAX_PER_SECOND;
    this.dedupeTtlMs = Math.max(0, options.dedupeTtlMs ?? DEFAULT_DEDUPE_TTL_MS);
    this.maxSeenEntries = Math.max(
      1,
      Math.floor(options.maxSeenEntries ?? DEFAULT_MAX_SEEN_ENTRIES),
    );
    this.now = options.now ?? monotonicNow;
  }

  /**
   * 报一次 ✓。
   *
   * **返回有没有真的报出去** ✓：调用方据此知道"这条被去重/限流挡掉了" ✓
   * ⇒⇒ 断言可以落在"报了几条"上 ✓ ⇒⇒ 而不是落在"调用了几次"上 ✓。
   */
  async report(category: MessageCategory, error: unknown, source: string): Promise<boolean> {
    const key = typeof error === 'object' && error !== null ? error : undefined;
    // 同一个错误对象已经报过了 ⇒ 跳过 ✓（React 的根选项与 window 会各来一次 ✓）。
    if (key && this.reported.has(key)) return false;
    const now = this.now();
    const dedupeKey = `${category}:${source}`;
    // 处于 TTL 抑制窗口内的同类同源问题 ⇒ 跳过；过期后允许再次上报 ✓。
    const expiresAt = this.seen.get(dedupeKey);
    if (expiresAt !== undefined) {
      if (now < expiresAt) return false;
      this.seen.delete(dedupeKey);
    }
    // 应用侧限流 ✓。
    if (!this.allow(now)) return false;
    this.rememberSeen(dedupeKey, now);
    if (key) this.reported.add(key);
    // **定位串一起带上** ✓ ⇒⇒ 原生侧那一条因此能指出是哪儿 ✓ ⇒⇒ **日志可定位** ✓。
    await this.deliver({category, detail: describeError(error), cause: error, source});
    return true;
  }

  /** 记录抑制条目并维持有界容量：优先清理已过期条目，必要时淘汰最旧条目。 */
  private rememberSeen(dedupeKey: string, now: number): void {
    if (this.dedupeTtlMs === 0) return;
    if (this.seen.size >= this.maxSeenEntries) {
      for (const [entryKey, expiry] of this.seen) {
        if (now >= expiry) {
          this.seen.delete(entryKey);
        }
      }
      while (this.seen.size >= this.maxSeenEntries) {
        const oldest = this.seen.keys().next().value;
        if (oldest === undefined) break;
        this.seen.delete(oldest);
      }
    }
    this.seen.set(dedupeKey, now + this.dedupeTtlMs);
  }

  /** 出口的失败被吞掉 ✓：应用不因此崩 ✓，也不递归报告自己 ✓（P-4 ✓）。 */
  private async deliver(report: ProblemReport): Promise<void> {
    try {
      await this.port(report);
    } catch {
      // 报告通道自己失败 ⇒ 就这样 ✓：再报一次就是递归 ✓（基座 §4 同一条 ✓）。
    }
  }

  /** 每秒固定窗口 ✓（单调时钟，不受系统校时回拨影响 ✓）。 */
  private allow(now: number): boolean {
    if (now - this.windowStart >= 1000 || now < this.windowStart) {
      this.windowStart = now;
      this.windowCount = 0;
    }
    if (this.windowCount >= this.maxPerSecond) return false;
    this.windowCount += 1;
    return true;
  }
}

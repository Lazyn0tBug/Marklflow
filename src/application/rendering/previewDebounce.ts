import type {TaskClock} from '../tasks/contracts';
import type {PreviewKind} from './contracts';

/**
 * **预览提交防抖与 IME 组合门控（§8B V1 / §8H P1）** ✓：
 *
 * **模型**：纯应用层调度状态机，只依赖注入的 `TaskClock`（零 DOM / 零全局 timer）✓；
 * - 首次加载、切 Tab、流式/A4 模式切换、渲染配置变更（主题/纸张/公式模式/资产）及无内容变更的布局刷新**立即提交**并取消旧计时器；
 * - 同文档同模式同配置下的连续正文编辑合并至尾沿静默窗口（默认 300ms）；
 * - IME 组合输入期间挂起正文提交，待组合结束再按最新修订进入尾沿窗口，杜绝拼音中间态作废渲染。
 */

export const DEFAULT_PREVIEW_DEBOUNCE_MS = 300;

export interface PreviewActivationTarget {
  readonly documentId: string;
  readonly kind: PreviewKind;
  readonly configVersion: number;
  readonly revision: number;
}

export class PreviewActivationScheduler {
  private composing = false;
  private lastSubmitted: PreviewActivationTarget | undefined;
  private pending: PreviewActivationTarget | undefined;
  private cancelTimer: (() => void) | undefined;

  constructor(
    private readonly clock: TaskClock,
    private readonly onCommit: (target: PreviewActivationTarget) => void,
    private readonly debounceMs: number = DEFAULT_PREVIEW_DEBOUNCE_MS,
  ) {}

  get isComposing(): boolean {
    return this.composing;
  }

  get hasPending(): boolean {
    return this.pending !== undefined;
  }

  /** 按 V1 规则调度一次预览激活：结构/配置切换立即执行，正文编辑走尾沿防抖与 IME 门控。 */
  schedule(target: PreviewActivationTarget): void {
    const immediate =
      !this.lastSubmitted ||
      target.documentId !== this.lastSubmitted.documentId ||
      target.kind !== this.lastSubmitted.kind ||
      target.configVersion !== this.lastSubmitted.configVersion ||
      target.revision === this.lastSubmitted.revision;

    if (immediate) {
      this.activateNow(target);
      return;
    }

    // 若已有同修订的待提交任务且计时器已在跑，不被无关的布局依赖重置窗口。
    if (
      this.pending &&
      this.pending.documentId === target.documentId &&
      this.pending.kind === target.kind &&
      this.pending.configVersion === target.configVersion &&
      this.pending.revision === target.revision
    ) {
      if (!this.composing && !this.cancelTimer) this.armTimer();
      return;
    }

    this.pending = target;
    this.clearTimer();
    if (this.composing) return;
    this.armTimer();
  }

  /** 跳过防抖与 IME 门控立即激活（用于显式刷新、授权重跑、单测直调等）。 */
  activateNow(target: PreviewActivationTarget): void {
    if (this.lastSubmitted && target.documentId !== this.lastSubmitted.documentId) {
      this.composing = false;
    }
    this.clearTimer();
    this.pending = undefined;
    this.commit(target);
  }

  /** 同步编辑器 IME 组合态：组合开始时暂停待发计时器，结束时恢复已挂起的正文更新。 */
  setComposing(active: boolean): void {
    if (this.composing === active) return;
    this.composing = active;
    if (active) {
      this.clearTimer();
      return;
    }
    if (this.pending) this.armTimer();
  }

  /** 清除指定文档的挂起与历史记录（文档关闭或资产集重置时调用）。 */
  forget(documentId: string): void {
    const matched =
      this.pending?.documentId === documentId || this.lastSubmitted?.documentId === documentId;
    if (this.pending?.documentId === documentId) {
      this.clearTimer();
      this.pending = undefined;
    }
    if (this.lastSubmitted?.documentId === documentId) {
      this.lastSubmitted = undefined;
    }
    if (matched) this.composing = false;
  }

  /** 清空计时器与全部状态（运行时停止或清空视图时调用）。 */
  reset(): void {
    this.clearTimer();
    this.pending = undefined;
    this.lastSubmitted = undefined;
    this.composing = false;
  }

  private armTimer(): void {
    this.clearTimer();
    if (this.debounceMs <= 0) {
      const next = this.pending;
      if (!next) return;
      this.pending = undefined;
      this.commit(next);
      return;
    }
    this.cancelTimer = this.clock.schedule(this.debounceMs, () => {
      this.cancelTimer = undefined;
      if (this.composing || !this.pending) return;
      const next = this.pending;
      this.pending = undefined;
      this.commit(next);
    });
  }

  private clearTimer(): void {
    if (!this.cancelTimer) return;
    const cancel = this.cancelTimer;
    this.cancelTimer = undefined;
    cancel();
  }

  private commit(target: PreviewActivationTarget): void {
    this.lastSubmitted = target;
    this.onCommit(target);
  }
}

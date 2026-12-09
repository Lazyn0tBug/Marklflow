import {useCallback, useRef, useState} from 'react';

/**
 * **命令盒的告警** ✓ ⇒⇒ 被丢弃的那一条 ⇒⇒ **弹窗告诉用户** ⇒⇒ ⇒④
 *
 * **为什么是弹窗** ⇒⇒ 被丢弃的是**用户下的一个命令** ⇒⇒ 它没做 ⇒⇒ 用户有权知道 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **它与通知区不同** ⇒⇒ 通知不打断手头的事；这一条打断 ⇒⇒ **这是破例** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ （记在这里，免得以后有人当 bug 改回去 ✓ ⇒⇒ ⇒④）
 *
 * **只保留最后一条** ✓ ⇒⇒ 连按十次只弹一次 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §11.2 ⇒⇒ ⇒④
 */

/** **一次告警** ✓ ⇒⇒ ⇒④ */
export interface ChannelAlertRequest {
  /** **说的是哪一条命令** ✓ ⇒⇒ ⇒④ */
  readonly title: string;
  /** **为什么没做** ✓ ⇒⇒ ⇒④ */
  readonly description: string;
  /** **说的是哪一份** ✓ ⇒⇒ ⇒④ */
  readonly subject: string | undefined;
  /** **继续的那一个按钮** ✓ ⇒⇒ ⇒④ */
  readonly confirmLabel: string;
  /**
   * **算了的那一个按钮** ✓ ⇒⇒ **没有就是纯告知** ✓ ⇒⇒ ⇒④
   *
   * **两种告警** ⇒⇒ 箱子满了 ⇒⇒ 纯告知 ✓；等超时 ⇒⇒ 让用户决定要不要再等 ✓ ⇒⇒ ⇒④
   */
  readonly cancelLabel: string | undefined;
}

/** **告警提示器** ✓ ⇒⇒ 界面层用它把"告警"接到弹窗上 ⇒⇒ ⇒④ */
export interface ChannelAlertPrompt {
  /** **当前那一条** ✓ ⇒⇒ 没有就是 undefined ⇒⇒ 界面据此决定要不要显示弹窗 ⇒⇒ ⇒④ */
  readonly request: ChannelAlertRequest | undefined;
  /**
   * **告警一次** ⇒⇒ 答"要不要继续" ⇒⇒ ⇒④
   *
   * **纯告知时也答** ⇒⇒ 答的是"知道了" ⇒⇒ ⇒④
   */
  readonly alert: (request: ChannelAlertRequest) => Promise<boolean>;
  /** **答了** ✓ ⇒⇒ 把那一条收走 ⇒⇒ ⇒④ */
  readonly answer: (confirmed: boolean) => void;
}

/**
 * **一个告警提示器** ✓ ⇒⇒ 与确认那一个同一套规矩 ✓ ⇒⇒ ⇒④
 *
 * **回调是稳的** ✓ ⇒⇒ 它可以直接当端口给出去 ✓ ⇒⇒ ⇒④
 */
export function useChannelAlert(): ChannelAlertPrompt {
  const [request, setRequest] = useState<ChannelAlertRequest | undefined>(undefined);
  // **兑现那个答案的地方** ✓ ⇒⇒ 用 ref 拿着 ✓ ⇒⇒ 重渲染不影响它 ✓。
  const settle = useRef<((confirmed: boolean) => void) | undefined>(undefined);

  const alert = useCallback((next: ChannelAlertRequest) => {
    /**
     * **只保留最后一条** ✓ ⇒⇒ 前一条当作"知道了" ⇒⇒ ⇒④
     *
     * **为什么** ⇒⇒ 连按十次弹十次没法看 ⇒⇒ ⇒④
     */
    settle.current?.(false);
    return new Promise<boolean>((resolve) => {
      settle.current = resolve;
      setRequest(next);
    });
  }, []);

  const answer = useCallback((confirmed: boolean) => {
    const resolve = settle.current;
    settle.current = undefined;
    setRequest(undefined);
    resolve?.(confirmed);
  }, []);

  return {request, alert, answer};
}

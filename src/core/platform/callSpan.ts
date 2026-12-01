import {createRenderNonce} from './crypto';
import {resolveMessagePort} from './messages';

/**
 * **页面侧的一次调用 ⇒ ⇒ 开一个 span** ✓ ⇒⇒
 *
 * **为什么页面侧也要 span** ✓ ⇒⇒ 日志的观测单位是**调用** ✓（基座 §5.2 ✓）⇒⇒
 * ⇒⇒ 导出这条路**整个在页面侧** ⇒⇒ 它不开 span ⇒⇒ ⇒⇒
 * ⇒⇒ 于是那次失败在日志里只剩"哪一类、哪一行" ⇒⇒ **挂不到任何一次调用上** ⇒⇒ ⇒⇒
 * ⇒⇒ 开了 span ⇒⇒ 失败带上同一个关联 id ⇒⇒ **落在同一个 span 里** ⇒⇒ ⇒⇒
 *
 * **它不改变业务** ✓ ⇒⇒ 事件是"发出去就不管" ✓ ⇒⇒ 通道失败被吞掉 ✓ ⇒⇒ ⇒⇒
 * ⇒⇒ 关联 id 只是诊断用的 ⇒⇒ **拿不到随机数也不影响业务** ✓ ⇒⇒ ⇒⇒
 */
/** **这次调用的行为事实** ✓ ⇒⇒ 都是**固定枚举或计数** ✓ ⇒⇒ 不带自由正文 ✓ ⇒⇒ ⇒⇒ */
export interface CallFacts {
  /** 目标 ✓（导出目标那一份 ✓）⇒ ⇒ */
  exportTarget?: string;
  /** 格式 ✓（图片编码那一份 ✓）⇒ ⇒ */
  exportFormat?: string;
  /** 页数 ✓ ⇒ ⇒ */
  exportPages?: number;
}

export interface PageCall {
  /** **关联 id** ✓ ⇒⇒ 原生侧按它把这次调用的事件串起来 ✓ ⇒⇒ ⇒⇒ */
  readonly callId: string | undefined;
  /**
   * **这次调用的命令名** ✓ ⇒⇒ **失败也要带上它** ✓ ⇒⇒
   * ⇒⇒ 原生侧的 span 键是「身份 ＋ 命令 ＋ 关联 id」✓ ⇒⇒ ⇒⇒
   * ⇒⇒ 失败不带命令 ⇒⇒ 键对不上 ⇒⇒ **落在另一个 span 里** ✓ ⇒⇒ ⇒⇒
   */
  readonly command: string;
  /** **这次调用开始了** ✓ ⇒⇒ 发一条 `call_started` ✓ ⇒⇒ ⇒⇒ */
  started(): void;
  /**
   * **这次调用结束了** ✓ ⇒⇒ 发一条 `call_finished` ✓ ⇒⇒
   * **结果是那几个固定词之一** ✓ ⇒⇒ 原生侧那份枚举认得 ✓ ⇒⇒ 未知的一律拒收 ✓ ⇒⇒ ⇒⇒
   */
  finished(result: 'ok' | 'error' | 'cancelled' | 'denied' | 'blocked'): void;
}

/**
 * **开一次页面侧调用的 span** ✓ ⇒⇒
 *
 * **命令名要在原生侧的允许清单里** ✓ ⇒⇒ 不在清单里的名字**整条载荷被拒收** ✓ ⇒⇒
 * ⇒⇒ ⇒⇒ 与原生命令共用那份枚举 ✓ ⇒⇒ 名字只有一处事实 ✓ ⇒⇒ ⇒⇒
 */
export function openPageCall(command: string, facts: CallFacts = {}): PageCall {
  let callId: string | undefined;
  try {
    callId = createRenderNonce();
  } catch {
    /* 关联只是诊断用的 ⇒⇒ 拿不到随机数也不影响这次调用 ✓ ⇒⇒ */
  }
  let started: Promise<void> | undefined;
  return {
    callId,
    command,
    started() {
      started = resolveMessagePort()
        .then((port) =>
          port.event({
            kind: 'call_started',
            command,
            ...facts,
            ...(callId === undefined ? {} : {callId}),
          }),
        )
        .catch(() => {
          /* 通道失败被吞掉 ✓ ⇒⇒ 不因此影响业务 ✓ ⇒⇒ */
        });
    },
    finished(result) {
      // **先开始、后结束** ✓ ⇒⇒ 原生侧按顺序收 ✓ ⇒⇒ ⇒⇒
      void (started ?? Promise.resolve())
        .then(() =>
          resolveMessagePort().then((port) =>
            port.event({
              kind: 'call_finished',
              command,
              result,
              ...facts,
              ...(callId === undefined ? {} : {callId}),
            }),
          ),
        )
        .catch(() => {
          /* 同上 ✓ ⇒⇒ */
        });
    },
  };
}

import {createRenderNonce} from './crypto';
import {resolveMessagePort} from './messages';
import type {WebCallResult, WebCommandName} from '../application/messages';
import type {ExportFormat} from '@marklflow/engine/model';

/**
 * **页面侧的一次调用 ⇒⇒ 开一个 span** ✓ ⇒⇒
 *
 * **为什么页面侧也要 span** ✓ ⇒⇒ 日志的观测单位是**调用** ✓（基座 §5.2 ✓）⇒⇒
 * ⇒⇒ 导出这条路**整个在页面侧** ⇒⇒ 它不开 span ⇒⇒
 * ⇒⇒ 于是那次失败在日志里只剩"哪一类、哪一行" ⇒⇒ **挂不到任何一次调用上** ⇒⇒
 * ⇒⇒ 开了 span ⇒⇒ 失败带上同一个关联 id ⇒⇒ **落在同一个 span 里** ⇒⇒
 *
 * **它不改变业务** ✓ ⇒⇒ 事件是"发出去就不管" ✓ ⇒⇒ 通道失败被吞掉 ✓ ⇒⇒
 * ⇒⇒ 关联 id 只是诊断用的 ⇒⇒ **拿不到随机数也不影响业务** ✓ ⇒⇒
 */
/**
 * **这次调用的行为事实** ✓ ⇒⇒ **只带为真的** ✓ ⇒⇒
 * ⇒⇒ **产物名** ✓ ⇒⇒ 封闭枚举 ✓ ⇒⇒ 两份代码由比对脚本对齐 ✓ ⇒⇒
 * ⇒⇒ **不带目标、不带页数** ✓ ⇒⇒ 目标由产物定死 ✓ ⇒⇒ 页数是导出路径内部才知道的数 ✓ ⇒⇒
 * ⇒⇒ （`INV-LOG-4` ✓ ⇒⇒ 基座 §5.2.3 ✓）
 */
export interface CallFacts {
  /** **产物** ✓ ⇒⇒ 这次导出落盘的是哪一件 ✓ ⇒⇒ */
  exportFormat?: ExportFormat;
}

export interface PageCall {
  /** **关联 id** ✓ ⇒⇒ 原生侧按它把这次调用的事件串起来 ✓ ⇒⇒ */
  readonly callId: string | undefined;
  /**
   * **这次调用的命令名** ✓ ⇒⇒ **只在带它的事件上** ✓ ⇒⇒
   * ⇒⇒ 原生侧的关联键是「身份 ＋ 关联 id」✓ ⇒⇒ **命令名不在键里** ✓ ⇒⇒
   * ⇒⇒ 因此失败不带命令名也落进同一个 span ✓ ⇒⇒
   * ⇒⇒ （`INV-LOG-1` ✓ `INV-LOG-2` ✓ ⇒⇒ 基座 §5.2.3 ✓）
   */
  readonly command: WebCommandName;
  /** **这次调用开始了** ✓ ⇒⇒ 发一条 `call_started` ✓ ⇒⇒ */
  started(): void;
  /**
   * **这次调用结束了** ✓ ⇒⇒ 发一条 `call_finished` ✓ ⇒⇒
   * **结果是那几个固定词之一** ✓ ⇒⇒ 原生侧那份枚举认得 ✓ ⇒⇒ 未知的一律拒收 ✓ ⇒⇒
   */
  finished(result: WebCallResult): void;
}

/**
 * **开一次页面侧调用的 span** ✓ ⇒⇒
 *
 * **命令名要在原生侧的允许清单里** ✓ ⇒⇒ 不在清单里的名字**整条载荷被拒收** ✓ ⇒⇒
 * ⇒⇒ 与原生命令共用那份枚举 ✓ ⇒⇒ 名字只有一处事实 ✓ ⇒⇒
 */
export function openPageCall(command: WebCommandName, facts: CallFacts = {}): PageCall {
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
            ...(facts.exportFormat === undefined ? {} : {exportFormat: facts.exportFormat}),
            ...(callId === undefined ? {} : {callId}),
          }),
        )
        .catch(() => {
          /* 通道失败被吞掉 ✓ ⇒⇒ 不因此影响业务 ✓ ⇒⇒ */
        });
    },
    finished(result) {
      // **先开始、后结束** ✓ ⇒⇒ 原生侧按顺序收 ✓ ⇒⇒
      void (started ?? Promise.resolve())
        .then(() =>
          resolveMessagePort().then((port) =>
            port.event({
              kind: 'call_finished',
              command,
              result,
              ...(facts.exportFormat === undefined ? {} : {exportFormat: facts.exportFormat}),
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

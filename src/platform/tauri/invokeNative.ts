import {z} from 'zod';
import type {WebCommandName} from '../../application/messages';
import {createRenderNonce} from '../crypto';
import {FileFailure} from '../fileFailure';

/**
 * 原生受保护命令的统一薄调用器（`docs/specs/logging-and-observability.md` §3.2）。
 *
 * - 只负责检查 Tauri 运行时、生成并透传诊断用 `callId`、以及将结构化 `NativeFailure` 映射为 `FileFailure`；
 * - **绝不额外发射 `log_event(call_started / call_finished)`**：原生命令的起止、耗时、来源判定与结果
 *   由 Rust 侧 `command_span` 唯一记账（INV-LOG-4），消除单次原生调用 3 次 IPC 与自耗限流配额。
 */

const nativeFailureSchema = z
  .object({
    code: z.string().min(1),
    limitBytes: z.number().int().nonnegative().optional(),
  })
  .strict();

export interface InvokeNativeOptions<T> {
  /** 响应载荷解码器；默认原样透传。 */
  readonly decode?: (value: unknown) => T;
  /** 非 Tauri 环境下的报错文案。 */
  readonly unavailableMessage?: string;
  /** 是否将结构化 `{code, limitBytes?}` 原生错误转为 `FileFailure`（默认 `true`）。 */
  readonly mapNativeFailure?: boolean;
}

/** 生成诊断用关联标识；随机数不可用时静默返回 `undefined`，不阻断业务调用。 */
function nextCallId(): string | undefined {
  try {
    return createRenderNonce();
  } catch {
    return undefined;
  }
}

export function invokeNative<T>(
  command: WebCommandName,
  args: Record<string, unknown> | undefined,
  options: InvokeNativeOptions<T> & {readonly decode: (value: unknown) => T},
): Promise<T>;
export function invokeNative(
  command: WebCommandName,
  args?: Record<string, unknown>,
  options?: InvokeNativeOptions<unknown>,
): Promise<unknown>;
export async function invokeNative<T = unknown>(
  command: WebCommandName,
  args?: Record<string, unknown>,
  options: InvokeNativeOptions<T> = {},
): Promise<T> {
  const native = await import('@tauri-apps/api/core');
  if (!native.isTauri()) {
    throw new Error(options.unavailableMessage ?? '原生能力仅在桌面应用中可用');
  }
  const callId = nextCallId();
  const payload = {...args, ...(callId === undefined ? {} : {callId})};
  try {
    const raw = await native.invoke(command, payload);
    return options.decode ? options.decode(raw) : (raw as T);
  } catch (error) {
    if (options.mapNativeFailure !== false) {
      const failure = nativeFailureSchema.safeParse(error);
      if (failure.success) {
        throw new FileFailure(failure.data.code, {limitBytes: failure.data.limitBytes});
      }
    }
    throw error;
  }
}

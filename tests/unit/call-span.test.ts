import {it, expect, vi, beforeEach} from 'vitest';
import {openPageCall} from '../../src/core/platform/callSpan';

/**
 * 页面侧的一次调用 ⇒ ⇒ 在日志里是一个 span ⇒ ⇒
 * 失败带上同一个关联 id ⇒ ⇒ **落在同一个 span 里** ⇒ ⇒（基座 §5.2 ✓）
 */

const native = vi.hoisted(() => ({isTauri: vi.fn(), invoke: vi.fn()}));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: native.isTauri,
  invoke: (command: string, args?: Record<string, unknown>) => {
    if (command === 'get_runtime_prefs')
      return Promise.resolve({exportRoot: 'web', nativePdfAvailable: true, logCallTimeoutMs: 20});
    return native.invoke(command, args);
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  native.isTauri.mockReturnValue(true);
  native.invoke.mockResolvedValue('accepted');
});

/** 从发出去的载荷里取字段 ✓。 */
function payloads(): string[] {
  return native.invoke.mock.calls
    .filter(([command]) => command === 'log_event')
    .map(([, args]) => String((args as {payload?: string} | undefined)?.payload));
}

it('opens a page call span and closes it with the same correlation id', async () => {
  const call = openPageCall('page_export');
  call.started();
  call.finished('ok');
  await vi.waitFor(() => expect(payloads()).toHaveLength(2));
  const [started, finished] = payloads();
  expect(started).toContain('call_started');
  expect(started).toContain('page_export');
  expect(finished).toContain('call_finished');
  expect(finished).toContain('page_export');
  // **同一个关联 id** ✓ ⇒ ⇒ 这两条落在**同一个 span** 里 ✓ ⇒ ⇒ ⇒⇒
  expect(started).toContain(call.callId);
  expect(finished).toContain(call.callId);
});

it('records a blocked call as blocked, not as an error', async () => {
  // **被挡住不是出错** ✓ ⇒⇒ 用户改条件就能再试 ✓ ⇒⇒ ⇒⇒
  const call = openPageCall('page_export');
  call.started();
  call.finished('blocked');
  await vi.waitFor(() => expect(payloads()).toHaveLength(2));
  expect(payloads()[1]).toContain('call_finished');
  expect(payloads()[1]).toContain('blocked');
});

it('carries the behaviour facts of the call', async () => {
  // **这次调用做了什么** ✓ ⇒⇒ 目标 ✓、格式 ✓、页数 ✓ ⇒⇒ 都在载荷里 ✓ ⇒⇒ ⇒⇒
  const call = openPageCall('page_export', {
    exportTarget: 'image-whole',
    exportFormat: 'png',
    exportPages: 3,
  });
  call.started();
  await vi.waitFor(() => expect(payloads()).toHaveLength(1));
  expect(payloads()[0]).toContain('image-whole');
  expect(payloads()[0]).toContain('png');
  expect(payloads()[0]).toContain('3');
});

it('keeps the call usable when the channel fails', async () => {
  native.invoke.mockRejectedValue(new Error('channel down'));
  const call = openPageCall('page_export');
  call.started();
  call.finished('error');
  // **通道失败被吞掉** ✓ ⇒ ⇒ 不因此影响这次调用 ✓ ⇒ ⇒ ⇒⇒
  await vi.waitFor(() => expect(native.invoke).toHaveBeenCalled());
  expect(call.command).toBe('page_export');
});

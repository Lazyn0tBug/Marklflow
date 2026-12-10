import {it, expect, vi, beforeEach} from 'vitest';
import {isOurBuildUrl, setOurMatcher} from '../../src/core/platform/callsite';
import {reportFailureThrough, type FailureInput} from '../../src/core/platform/failures';
import {noticeStore} from '../../src/application/notices';

/**
 * **隔一层转发的失败** ⇒⇒ 定位落在**转发者的调用点**上 ⇒⇒ ⇒④
 *
 * **它要回答什么** ⇒⇒ 命令层的结果端口由 App 实现 ⇒⇒ 中间隔了一层 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 定位要落在命令层调它的那一行** ⇒⇒ 不是落在 App 的端口实现上 ⇒⇒ ⇒④
 *
 * **为什么测这一层** ⇒⇒ `ourFrame` 的跳帧语义另有测试 ⇒⇒ 这里测的是**转发那一层** ⇒⇒ ⇒④
 */

const native = vi.hoisted(() => ({isTauri: vi.fn(), invoke: vi.fn()}));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: native.isTauri,
  invoke: (command: string, args?: Record<string, unknown>) =>
    command === 'get_runtime_prefs'
      ? Promise.resolve({exportRoot: 'web', nativePdfAvailable: true, logCallTimeoutMs: 20})
      : native.invoke(command, args),
}));

beforeEach(() => {
  vi.resetAllMocks();
  native.isTauri.mockReturnValue(false);
  native.invoke.mockResolvedValue(undefined);
  noticeStore.clear();
});

/**
 * **转发者** ⇒⇒ 它多包了一层 ⇒⇒ 定位不能落在它身上 ⇒⇒ ⇒④
 *
 * **同步调用** ⇒⇒ 栈是真实的那一串 ⇒⇒ 异步会把栈弄丢 ⇒⇒ ⇒④
 */
function forwardThrough(report: FailureInput): Promise<void> {
  return reportFailureThrough(report);
}

it('定位落在转发者的调用点 ⇒⇒ 不是转发者自己 ⇒⇒', async () => {
  native.isTauri.mockReturnValue(true);
  setOurMatcher((file) => file.includes('/src/') || file.includes('/tests/'));
  try {
    await forwardThrough({category: 'save-failed'});
    await vi.waitFor(() =>
      expect(native.invoke.mock.calls.some(([command]) => command === 'log_event')).toBe(true),
    );
    const payload = String(
      native.invoke.mock.calls.find(([command]) => command === 'log_event')?.[1]?.payload,
    );
    // **落在这一行** ⇒⇒ 也就是转发者调它的那一处 ⇒⇒ ⇒④
    expect(payload).toContain('failure-through.test.ts');
    // **不是转发者自己那个函数** ⇒⇒ ⇒④
    expect(payload).not.toContain('function forwardThrough');
  } finally {
    setOurMatcher(isOurBuildUrl);
  }
});

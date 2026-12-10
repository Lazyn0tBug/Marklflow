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

/** **这一行在哪** ⇒⇒ 调用处自己记下 ⇒⇒ 断言日志里的定位就是它 ⇒⇒ */
function hereLine(): number {
  const frame = new Error().stack?.split('\n')[2] ?? '';
  return Number(/:(\d+):\d+\)?\s*$/.exec(frame)?.[1]);
}

/**
 * **比行号，不比文件名** ⇒⇒ 转发者与调用点同在这个文件 ⇒⇒ 只比文件名分不出落在哪一层 ⇒⇒ ⇒④（工作台模型 §15.2）
 * ⇒⇒ 变异：`reportFailureThrough` 改回跳一帧 ⇒⇒ 定位落在 `forwardThrough` 里那一行 ⇒⇒ 这条红 ⇒⇒
 */
it('定位落在转发者的调用点那一行 ⇒⇒ 不是转发者自己那一行', async () => {
  native.isTauri.mockReturnValue(true);
  setOurMatcher((file) => file.includes('/src/') || file.includes('/tests/'));
  try {
    // **调用点就在下一行** ⇒⇒ 记下的行号加一 ⇒⇒
    const line = hereLine() + 1;
    await forwardThrough({category: 'save-failed'});
    await vi.waitFor(() =>
      expect(native.invoke.mock.calls.some(([command]) => command === 'log_event')).toBe(true),
    );
    const payload = String(
      native.invoke.mock.calls.find(([command]) => command === 'log_event')?.[1]?.payload,
    );
    expect(payload).toContain('failure-through.test.ts:' + line);
  } finally {
    setOurMatcher(isOurBuildUrl);
  }
});

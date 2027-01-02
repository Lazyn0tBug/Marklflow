import {describe, expect, it, vi} from 'vitest';
import {createTauriFullscreenPort} from '../../src/platform/tauri/fullscreen';

/**
 * **桌面全屏适配的账本** ✓：账本逻辑注入 SDK stub 即可测 ✓（不必起 Tauri ✓）。
 *
 * **这里钉的是状态不碎裂** ✓：分发器、坞、订阅者共享同一实例的账本 ✓
 * ⇒⇒ 一次翻转，所有订阅者都收到 ✓（曾在多实例下账本各记各的 ⇒⇒ 订阅者永远收不到 ✓）。
 */

const stubWindow = () => {
  let fullscreen = false;
  const resized: Array<() => void> = [];
  return {
    isFullscreen: vi.fn(async () => fullscreen),
    setFullscreen: vi.fn(async (value: boolean) => {
      fullscreen = value;
    }),
    onResized: vi.fn(async (handler: () => void) => {
      resized.push(handler);
      return () => {
        resized.splice(resized.indexOf(handler), 1);
      };
    }),
    /** **模拟原生翻转** ✓：不经 `setFullscreen`（Esc/绿灯 ✓）直接改事实再发 resize ✓。 */
    exitNatively: () => {
      fullscreen = false;
      for (const handler of [...resized]) handler();
    },
    resized,
  };
};

describe('createTauriFullscreenPort', () => {
  it('首读取事实：构造后第一次 isFullscreen 从 SDK 问，之后走账本', async () => {
    const window = stubWindow();
    const port = createTauriFullscreenPort(window);
    expect(await port.isFullscreen()).toBe(false);
    expect(window.isFullscreen).toHaveBeenCalledTimes(1);
    expect(await port.isFullscreen()).toBe(false);
    expect(window.isFullscreen).toHaveBeenCalledTimes(1);
  });

  it('一次翻转，所有订阅者都收到；重复翻转同值不重复通知', async () => {
    const port = createTauriFullscreenPort(stubWindow());
    const seenA: boolean[] = [];
    const seenB: boolean[] = [];
    const unsubA = await port.subscribe((value) => seenA.push(value));
    await port.subscribe((value) => seenB.push(value));
    await port.enter();
    await port.enter();
    expect(seenA).toEqual([true]);
    expect(seenB).toEqual([true]);
    await port.exit();
    expect(seenA).toEqual([true, false]);
    unsubA();
    await port.enter();
    expect(seenA).toEqual([true, false]);
    expect(seenB).toEqual([true, false, true]);
  });

  it('订阅之后进入，晚来的订阅者下次变化照样收到', async () => {
    const port = createTauriFullscreenPort(stubWindow());
    const seen: boolean[] = [];
    await port.subscribe((value) => seen.push(value));
    await port.enter();
    await port.exit();
    expect(seen).toEqual([true, false]);
  });

  it('原生退出也翻账：resize 触发对账，订阅者照样知道（macOS Esc/绿灯同款）', async () => {
    const window = stubWindow();
    const port = createTauriFullscreenPort(window);
    const seen: boolean[] = [];
    await port.subscribe((value) => seen.push(value));
    await port.enter();
    expect(seen).toEqual([true]);
    // **不经我们的门的原生退出** ✓：事实直改、随后一次 resize ✓ ⇒⇒ 对账翻账 ✓
    // （对账经 IPC 异步回来 ✓ 用 waitFor 等它 ✓）。
    window.exitNatively();
    await vi.waitFor(() => expect(seen).toEqual([true, false]));
    expect(await port.isFullscreen()).toBe(false);
  });

  it('resize 对账同值不重复通知', async () => {
    const window = stubWindow();
    const port = createTauriFullscreenPort(window);
    const seen: boolean[] = [];
    await port.subscribe((value) => seen.push(value));
    // **静息时来的 resize**（普通拖窗 ✓）：读到的是同一事实 ⇒⇒ 不通知 ✓
    // （全屏动画期间那串 resize 同理 ✓ 账本不抖 ✓）。
    for (const handler of window.resized) handler();
    expect(seen).toEqual([]);
    await port.enter();
    expect(seen).toEqual([true]);
  });

  it('对账被拒也不逃成未处理 rejection：事实读不到就落不到账', async () => {
    // **e-1 同族** ✓：SDK 拒绝必须在调用点接住 ✓（每次 resize 都走对账 ✓ 不接住就刷屏 ✗）。
    const window = stubWindow();
    window.isFullscreen.mockRejectedValue(new Error('window.is_fullscreen not allowed'));
    const port = createTauriFullscreenPort(window);
    const seen: boolean[] = [];
    await port.subscribe((value) => seen.push(value));
    window.exitNatively(); // 发 resize ⇒⇒ 对账读事实 ⇒⇒ 被拒 ⇒⇒ 接住 ✓
    // 对账确实跑过（读了一次 SDK ✓）且被拒后落不到账 ✓ 订阅者不受惊 ✓
    // （未接住的拒绝会让 vitest 判本用例失败 ✓）。
    await vi.waitFor(() => expect(window.isFullscreen).toHaveBeenCalledTimes(1));
    expect(seen).toEqual([]);
  });
});

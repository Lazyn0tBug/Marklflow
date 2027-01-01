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
  return {
    isFullscreen: vi.fn(async () => fullscreen),
    setFullscreen: vi.fn(async (value: boolean) => {
      fullscreen = value;
    }),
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
});

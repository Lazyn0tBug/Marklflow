import {describe, expect, it} from 'vitest';
import {webFullscreenPort} from '../../src/platform/web/fullscreen';

/**
 * **Web 全屏适配的降级钉子** ✓：Fullscreen API 不在的环境（jsdom/老宿主 ✓）
 * ⇒⇒ 安全空转 ✓——功能因它不坏 ✓（规格：`docs/specs/command-dock.md` ✓）。
 */

describe('webFullscreenPort（无 Fullscreen API 环境）', () => {
  it('enter/exit 安全空转，isFullscreen 恒否，订阅返回可调的取消函数', async () => {
    const port = webFullscreenPort();
    await expect(port.enter()).resolves.toBeUndefined();
    await expect(port.exit()).resolves.toBeUndefined();
    expect(await port.isFullscreen()).toBe(false);
    const unsubscribe = await port.subscribe(() => {});
    expect(typeof unsubscribe).toBe('function');
    expect(() => unsubscribe()).not.toThrow();
  });
});

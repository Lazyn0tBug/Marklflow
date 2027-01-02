import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {DialogShell} from '../../src/components/controls/Dialog';

/**
 * **对话框壳的直接行为表** ✓（R1 ✓ 2027-01-02 ✓）：
 * 壳是「唯一实现」纪律的承载者 ✓ ⇒⇒ 它自己的三条契约在此直测 ✓
 * （消费侧测试是间接证据 ✓ 不替代这一份 ✓）：
 * 1. **Esc 关闭且拦截传播** ✓——对话框先吃 Esc ✓ 冒泡层（exit-fullscreen 注册表等）不再收 ✓；
 * 2. **卸载焦点归还** ✓——回到打开它的那处 ✓；
 * 3. **点遮罩 = 按下与抬起配对** ✓——面板内按下、遮罩抬起不关 ✓ 真点遮罩才关 ✓。
 */

const keydown = (key: string) =>
  new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true});
const pointer = (type: 'pointerdown' | 'pointerup', target: Element) =>
  target.dispatchEvent(new MouseEvent(type, {bubbles: true, button: 0}));

/** 挂壳 ✓：portal 落在 body ✓ 返回真卸载（cleanup 与焦点归还在它里面跑 ✓）。 */
function mountShell(onClose: () => void, closeOnBackdropPress = false): {unmount: () => void} {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      React.createElement(DialogShell, {
        titleId: 'shell-test-title',
        onClose,
        closeOnBackdropPress,
        children: React.createElement('button', {type: 'button'}, '面板里的钮'),
      }),
    );
  });
  return {
    unmount: () =>
      act(() => {
        root.unmount();
        host.remove();
      }),
  };
}

const panel = (): HTMLElement => document.querySelector('[role="dialog"]') as HTMLElement;
const overlay = (): HTMLElement => panel().parentElement as HTMLElement;

afterEach(() => {
  document.body.textContent = '';
});

describe('DialogShell 行为表（唯一实现纪律 ✓）', () => {
  it('Esc 关闭，且传播在 capture 相位被拦下（冒泡层不再收 ✓）', () => {
    const onClose = vi.fn();
    const bubbleSpy = vi.fn();
    const shell = mountShell(onClose);
    document.addEventListener('keydown', bubbleSpy);
    try {
      act(() => {
        document.dispatchEvent(keydown('Escape'));
      });
      expect(onClose).toHaveBeenCalledTimes(1);
      // **冒泡层的 spy 没响** ✓：capture 的 stopPropagation 把它拦在对话框那一层 ✓
      // ——exit-fullscreen 注册表走冒泡相位 ✓ 设置开着时 Esc 永远先归对话框 ✓。
      expect(bubbleSpy).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', bubbleSpy);
      shell.unmount();
    }
  });

  it('普通键不关闭；卸载焦点归还到打开它的那处（入焦断言依赖布局 ⇒ 归真机 ✓）', () => {
    const onClose = vi.fn();
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    expect(document.activeElement).toBe(opener);
    const shell = mountShell(onClose);
    act(() => {
      document.dispatchEvent(keydown('Tab'));
    });
    expect(onClose).not.toHaveBeenCalled();
    // **卸载即归还** ✓：回到打开它的那处 ✓（基座 §5.2 的锚点契约 ✓）。
    shell.unmount();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('点遮罩 = 按下与抬起配对：面板内按下、遮罩抬起不关；真点遮罩才关；opt-in 才生效', () => {
    const onClose = vi.fn();
    const shell = mountShell(onClose, true);
    const insideButton = panel().querySelector('button')!;
    // **抖动链** ✓：按下在面板内 → 抬起落到遮罩层 ✗ 不关 ✓。
    pointer('pointerdown', insideButton);
    pointer('pointerup', overlay());
    expect(onClose).not.toHaveBeenCalled();
    // **真点遮罩** ✓：按下与抬起都在遮罩层 → 关 ✓。
    pointer('pointerdown', overlay());
    pointer('pointerup', overlay());
    expect(onClose).toHaveBeenCalledTimes(1);
    shell.unmount();

    // **opt-in 语义** ✓：没开 closeOnBackdropPress 的壳不因点遮罩关 ✓（确认框这类 ✓）。
    const plainClose = vi.fn();
    const plain = mountShell(plainClose);
    pointer('pointerdown', panel());
    pointer('pointerup', overlay());
    pointer('pointerdown', overlay());
    pointer('pointerup', overlay());
    expect(plainClose).not.toHaveBeenCalled();
    plain.unmount();
  });
});

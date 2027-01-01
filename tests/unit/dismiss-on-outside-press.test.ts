import React, {useRef, act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, it, vi, afterEach} from 'vitest';
import {useDismissOnOutsidePress} from '../../src/presentation/interaction/useDismissOnOutsidePress';

/**
 * **外点收起原语的行为表** ✓（2027-01-02 ✓）：
 * **按下与抬起都在界外才收** ✓——面板内按下、抖动/拖选到界外抬起不收 ✓
 * （设置框误关同族的根治 ✓）。
 */

const pointer = (type: 'pointerdown' | 'pointerup', target: Element, button = 0) => {
  target.dispatchEvent(new MouseEvent(type, {bubbles: true, button}));
};

function Fixture({onDismiss, open}: {onDismiss: () => void; open: boolean}): React.ReactElement {
  const inside = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useDismissOnOutsidePress(open, onDismiss, [inside, trigger]);
  // **createElement 不用 JSX** ✓：单测 lane 只收 `.ts` ✓（仓库既有组件测试同款 ✓）。
  return React.createElement(
    'div',
    null,
    React.createElement('button', {ref: trigger, type: 'button'}, '触发钮'),
    React.createElement('div', {ref: inside, 'data-testid': 'menu'}, '菜单本体'),
  );
}

function mount(open: boolean, onDismiss: () => void): {setOpen: (next: boolean) => void} {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let currentOpen = open;
  const render = () =>
    act(() => {
      root.render(React.createElement(Fixture, {onDismiss, open: currentOpen}));
    });
  render();
  return {
    setOpen(next: boolean) {
      currentOpen = next;
      render();
    },
  };
}

afterEach(() => {
  document.body.textContent = '';
});

describe('useDismissOnOutsidePress（按下+抬起配对 ✓）', () => {
  it('按下与抬起都在界外 → 收一次', () => {
    const onDismiss = vi.fn();
    mount(true, onDismiss);
    const outside = document.body;
    act(() => pointer('pointerdown', outside));
    act(() => pointer('pointerup', outside));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('面板内按下、抖到界外抬起 → 不收（误关同族 ✗）', () => {
    const onDismiss = vi.fn();
    mount(true, onDismiss);
    const inside = document.body.querySelector('[data-testid="menu"]')!;
    act(() => pointer('pointerdown', inside));
    act(() => pointer('pointerup', document.body));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('界外按下、拖进面板内抬起 → 不收', () => {
    const onDismiss = vi.fn();
    mount(true, onDismiss);
    const inside = document.body.querySelector('[data-testid="menu"]')!;
    act(() => pointer('pointerdown', document.body));
    act(() => pointer('pointerup', inside));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('点触发钮与菜单本体 → 不收（边界名单 ✓）', () => {
    const onDismiss = vi.fn();
    mount(true, onDismiss);
    act(() => pointer('pointerdown', document.body.querySelector('button')!));
    act(() => pointer('pointerup', document.body.querySelector('button')!));
    act(() => pointer('pointerdown', document.body.querySelector('[data-testid="menu"]')!));
    act(() => pointer('pointerup', document.body.querySelector('[data-testid="menu"]')!));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('非主键不收；收一次后手势复位（下一记重新判 ✓）', () => {
    const onDismiss = vi.fn();
    mount(true, onDismiss);
    const outside = document.body;
    act(() => pointer('pointerdown', outside, 2));
    act(() => pointer('pointerup', outside, 2));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => pointer('pointerdown', outside));
    act(() => pointer('pointerup', outside));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    act(() => pointer('pointerup', outside));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('active 关着不收（菜单收起时零开销 ✓）', () => {
    const onDismiss = vi.fn();
    mount(false, onDismiss);
    act(() => pointer('pointerdown', document.body));
    act(() => pointer('pointerup', document.body));
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

import React, {act, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {Checkbox} from '../../src/components/controls/Checkbox';

/**
 * **勾选框的行为表** ✓（2027-01-02 ✓）：控件本体是 `role=checkbox` 的 button ✓
 * **整行可点** ✓ 空格切换 ✓ 禁用不可点 ✓ 文字进可及名 ✓——
 * 原生 `<input>` 与 label 转发已不在树上 ✓（WebView2 真机"点文字选不中"的根治 ✓）。
 */

function Fixture(props: {onCheckedChange: (value: boolean) => void; disabled?: boolean}) {
  const [checked, setChecked] = useState(false);
  return React.createElement(
    Checkbox,
    {
      checked,
      disabled: props.disabled,
      onCheckedChange: (value: boolean | 'indeterminate') => {
        props.onCheckedChange(value === true);
        setChecked(value === true);
      },
    },
    '显示状态栏',
  );
}

function mount(props: {onCheckedChange: (value: boolean) => void; disabled?: boolean}): () => void {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => {
    root.render(React.createElement(Fixture, props));
  });
  return () =>
    act(() => {
      root.unmount();
      host.remove();
    });
}

const row = (): HTMLButtonElement => document.querySelector('button[role=checkbox]')!;
const checkedOf = (element: HTMLButtonElement) => element.getAttribute('aria-checked') === 'true';

afterEach(() => {
  document.body.textContent = '';
});

describe('Checkbox（button 本体 ✓ 唯一实现纪律 ✓）', () => {
  it('默认不勾；点击整行（控件本体）切换一次', () => {
    const onCheckedChange = vi.fn();
    const unmount = mount({onCheckedChange});
    const box = row();
    expect(checkedOf(box)).toBe(false);
    act(() => box.click());
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(checkedOf(box)).toBe(true);
    unmount();
  });

  it('可及名 = 行内文字（读屏与 `getByRole(name)` 的依据 ✓）；空格切换归真机/e2e（button 的空格激活由 UA 完成 ✓ jsdom 无 UA 激活 ✓）', () => {
    const onCheckedChange = vi.fn();
    const unmount = mount({onCheckedChange});
    const box = row();
    expect(box.textContent).toContain('显示状态栏');
    expect(box.getAttribute('role')).toBe('checkbox');
    unmount();
  });

  it('禁用不可点（disabled 语义 ✓）', () => {
    const onCheckedChange = vi.fn();
    const unmount = mount({onCheckedChange, disabled: true});
    const box = row();
    expect(box.disabled).toBe(true);
    act(() => box.click());
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(checkedOf(box)).toBe(false);
    unmount();
  });
});

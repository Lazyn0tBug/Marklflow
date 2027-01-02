import {it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {ConfirmDialog} from '../../src/components/workspace/ConfirmDialog';
import {CONFIRM_TEXTS} from '../../src/application/messages';

/**
 * 删除那一次确认 ✓。
 *
 * **走应用内的对话框** ✓ ⇒⇒ 不靠宿主的 confirm ✓ ⇒⇒ 每一处都长一个样 ✓。
 */

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const render = () => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  act(() => {
    root.render(
      createElement(ConfirmDialog, {
        title: CONFIRM_TEXTS.delete.title,
        description: CONFIRM_TEXTS.delete.description,
        subject: '报告.md',
        confirmLabel: CONFIRM_TEXTS.delete.confirm,
        cancelLabel: CONFIRM_TEXTS.cancel,
        onConfirm,
        onCancel,
      }),
    );
  });
  return {onConfirm, onCancel};
};

/**
 * **对话框走的是共用的外壳** ✓ ⇒⇒ 外壳把它挂在 body 上 ✓ ⇒⇒⇒④
 * ⇒⇒ 因此这些断言**在文档里找** ✓ ⇒⇒ 找的是同一个东西 ✓ ⇒⇒⇒④
 */
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((node) => node.textContent?.includes(text))!;

it('是对话框，不是通知', () => {
  render();
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog).toBeTruthy();
  expect(dialog?.getAttribute('aria-modal')).toBe('true');
  // **说清是哪一份** ✓ ⇒⇒ 用户知道自己在决定哪一件事 ✓。
  expect(document.body.textContent).toContain('报告.md');
});

it('两个答案各落到自己那一个上', () => {
  const {onConfirm, onCancel} = render();
  act(() => button(CONFIRM_TEXTS.delete.confirm).click());
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(onCancel).not.toHaveBeenCalled();
  act(() => button(CONFIRM_TEXTS.cancel).click());
  expect(onCancel).toHaveBeenCalledTimes(1);
});

it('打开就落在取消上，回车不会顺手删掉东西', () => {
  render();
  expect(document.activeElement).toBe(button(CONFIRM_TEXTS.cancel));
});

/**
 * **回收站勾选** ✓：默认不勾 ✓ ⇒⇒ 勾上即收答案 ✓；
 * **勾不了的灰掉并把原因说在旁边** ✓ ⇒⇒ UI 语义不缺失 ✓。
 */
const renderWithCheckbox = (checkbox: {
  label: string;
  disabledReason?: string;
  onChange?: (checked: boolean) => void;
}) => {
  const onChange = vi.fn();
  act(() => {
    root.render(
      createElement(ConfirmDialog, {
        title: CONFIRM_TEXTS.delete.title,
        description: CONFIRM_TEXTS.delete.description,
        subject: '报告.md',
        confirmLabel: CONFIRM_TEXTS.delete.confirm,
        cancelLabel: CONFIRM_TEXTS.cancel,
        checkbox: {
          label: checkbox.label,
          disabledReason: checkbox.disabledReason,
          onChange: checkbox.onChange ?? onChange,
        },
        onConfirm: vi.fn(),
        onCancel: vi.fn(),
      }),
    );
  });
  return {onChange};
};

/** **勾选行的定位** ✓（2027-01-02 换 `controls/Checkbox` ✓）：控件本体是 `role=checkbox` 的
 * button ✓ 状态读 `aria-checked` ✓——原生 `<input>` 已不在树里 ✓（WebView2 label 转发失灵的根治 ✓）。 */
const row = () => document.querySelector('button[role=checkbox]') as HTMLButtonElement;
const checkedOf = (element: HTMLButtonElement) => element.getAttribute('aria-checked') === 'true';

it('勾选默认不勾，勾上即收答案', () => {
  const {onChange} = renderWithCheckbox({label: CONFIRM_TEXTS.delete.trashLabel});
  const box = row();
  expect(box).toBeTruthy();
  expect(checkedOf(box)).toBe(false);
  act(() => box.click());
  expect(onChange).toHaveBeenCalledWith(true);
  expect(checkedOf(box)).toBe(true);
});

it('勾不了的灰掉并把原因说在选项旁边', () => {
  renderWithCheckbox({
    label: CONFIRM_TEXTS.delete.trashLabel,
    disabledReason: CONFIRM_TEXTS.delete.trashUnavailable,
  });
  const box = row();
  expect(box.disabled).toBe(true);
  expect(document.body.textContent).toContain(CONFIRM_TEXTS.delete.trashUnavailable);
  // 灰掉的控件不触发变更（button disabled 语义）⇒⇒ 状态也不翻过去。
  act(() => box.click());
  expect(checkedOf(box)).toBe(false);
});

it('没有勾选这道题 ⇒⇒ 不渲染勾选', () => {
  render();
  expect(row()).toBeNull();
});

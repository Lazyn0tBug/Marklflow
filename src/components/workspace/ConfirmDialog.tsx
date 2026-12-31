import React, {useState} from 'react';
import type {ConfirmCheckboxChoice} from '../../application/flows/flowEntry';
import {Button} from '../controls/Button';
import {DialogShell} from '../controls/Dialog';

/**
 * 一次确认 ✓：**应用内的对话框** ✓ ⇒⇒ 不靠宿主的 `confirm` ✓ ⇒⇒
 * 每一处都长一个样 ✓ ⇒⇒ 用户知道自己在答应什么 ✓。
 *
 * **它是"决定"不是"告知"** ✓ ⇒⇒ 决定留在原地 ✓ ⇒⇒ 通知不打断手头的事 ✓。
 *
 * **打开就落在"取消"上** ✓ ⇒⇒ 回车不会顺手删掉东西 ✓。
 *
 * **勾选只渲染、不解释** ✓：文案与理由都由问的一方给 ✓ ⇒⇒ 默认不勾 ✓
 * ⇒⇒ 勾不了的灰掉并把原因说在旁边 ✓ ⇒⇒ UI 语义不缺失 ✓（藏着会让两端长两个样 ✓）。
 */
export interface ConfirmDialogProps {
  /** 这道题问的是什么 ✓。 */
  title: string;
  /** 说清答应之后会怎样 ✓。 */
  description: string;
  /** 说的是哪一份 ✓ ⇒⇒ 用户知道自己在决定哪一件事 ✓。 */
  subject: string | undefined;
  confirmLabel: string;
  cancelLabel: string;
  /** 一道可选的勾选 ✓：没有就是这道题没有选择 ✓。 */
  checkbox?: ConfirmCheckboxChoice | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  description,
  subject,
  confirmLabel,
  cancelLabel,
  checkbox,
  onConfirm,
  onCancel,
}) => {
  // **勾选状态在本对话框里** ✓：对话框随一次提问挂载、答完卸载 ✓ ⇒⇒ 下一次提问从"没勾"开始 ✓。
  const [checked, setChecked] = useState(false);
  return (
    <DialogShell
      titleId="confirm-dialog-title"
      descriptionId="confirm-dialog-description"
      initialFocus="#confirm-dialog-cancel"
      onClose={onCancel}
      className="w-full max-w-md p-5"
    >
      <h2 id="confirm-dialog-title" className="text-base font-semibold mb-1">
        {title}
      </h2>
      <p id="confirm-dialog-description" className="text-xs text-ink-muted mb-1">
        {description}
      </p>
      {subject ? <p className="text-xs text-ink-secondary mb-4 wrap-anywhere">{subject}</p> : null}
      {checkbox ? (
        <label className="mb-4 flex items-start gap-2 text-sm text-ink-secondary select-none">
          <input
            type="checkbox"
            checked={checked}
            disabled={checkbox.disabledReason !== undefined}
            onChange={(event) => {
              setChecked(event.target.checked);
              checkbox.onChange?.(event.target.checked);
            }}
            className="mt-0.5 accent-[var(--mf-primary-ink)]"
          />
          <span>
            {checkbox.label}
            {checkbox.disabledReason ? (
              <span className="block text-xs text-ink-muted">{checkbox.disabledReason}</span>
            ) : null}
          </span>
        </label>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button id="confirm-dialog-cancel" variant="outline" size="sm" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant="danger" size="sm" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </DialogShell>
  );
};

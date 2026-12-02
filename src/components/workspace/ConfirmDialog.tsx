import React from 'react';
import {Button} from '../controls/Button';
import {DialogShell} from '../controls/Dialog';

/**
 * 一次确认 ✓：**应用内的对话框** ✓ ⇒ ⇒ 不靠宿主的 `confirm` ✓ ⇒ ⇒
 * 每一处都长一个样 ✓ ⇒ ⇒ 用户知道自己在答应什么 ✓。
 *
 * **它是"决定"不是"告知"** ✓ ⇒ ⇒ 决定留在原地 ✓ ⇒ ⇒ 通知不打断手头的事 ✓。
 *
 * **打开就落在"取消"上** ✓ ⇒ ⇒ 回车不会顺手删掉东西 ✓。
 */
export interface ConfirmDialogProps {
  /** 这道题问的是什么 ✓。 */
  title: string;
  /** 说清答应之后会怎样 ✓。 */
  description: string;
  /** 说的是哪一份 ✓ ⇒ ⇒ 用户知道自己在决定哪一件事 ✓。 */
  subject: string | undefined;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  description,
  subject,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}) => {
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
      <p id="confirm-dialog-description" className="text-xs text-neutral-400 mb-1">
        {description}
      </p>
      {subject ? <p className="text-xs text-neutral-300 mb-4 wrap-anywhere">{subject}</p> : null}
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

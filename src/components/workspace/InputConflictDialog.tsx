import React from 'react';
import {Button} from '../controls/Button';
import {DialogShell} from '../controls/Dialog';

/**
 * **并发输入的打断** ✓ ⇒ ⇒ 应用内的对话框 ✓ ⇒ ⇒ ⇒④（总体设计 §4.3.1 ✓、`INV-SYNC-16` ✓）
 *
 * **它是"打断"不是"告知"** ✓ ⇒ ⇒ 通知不打断手头的事 ⇒ ⇒ 两路输入就会继续交织 ⇒ ⇒
 * 对话框把用户停下来 ⇒ ⇒ 交织的状态不存在 ⇒ ⇒ 下游不必为它设计状态 ⇒ ⇒ ⇒④
 *
 * **只有一个答案** ✓ ⇒ ⇒ 没有要用户决定的事 ⇒ ⇒ 关掉（按钮、ESC）就恢复接受输入 ⇒ ⇒ ⇒④
 * **文案由调用方给** ✓ ⇒ ⇒ 界面不自己拼句子 ⇒ ⇒ ⇒④
 */
export interface InputConflictDialogProps {
  title: string;
  description: string;
  acknowledgeLabel: string;
  onAcknowledge: () => void;
}

export const InputConflictDialog: React.FC<InputConflictDialogProps> = ({
  title,
  description,
  acknowledgeLabel,
  onAcknowledge,
}) => {
  return (
    <DialogShell
      titleId="input-conflict-dialog-title"
      descriptionId="input-conflict-dialog-description"
      initialFocus="#input-conflict-dialog-acknowledge"
      onClose={onAcknowledge}
      className="w-full max-w-md p-5"
    >
      <h2 id="input-conflict-dialog-title" className="text-base font-semibold mb-1">
        {title}
      </h2>
      <p id="input-conflict-dialog-description" className="text-xs text-neutral-400 mb-4">
        {description}
      </p>
      <div className="flex justify-end">
        <Button
          id="input-conflict-dialog-acknowledge"
          variant="primary"
          size="sm"
          onClick={onAcknowledge}
        >
          {acknowledgeLabel}
        </Button>
      </div>
    </DialogShell>
  );
};

import React from 'react';
import {Button} from '../controls/Button';
import {DialogShell} from '../controls/Dialog';
import type {ChannelAlertRequest} from './channelAlert';

/**
 * **命令盒被丢弃时的弹窗** ✓ ⇒⇒ **告知**或**让用户决定** ✓ ⇒⇒ ⇒④
 *
 * **它与确认框分开** ✓ ⇒⇒ 确认框是"决定"、这个是"你没做成" ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **纯告知时只有一个按钮** ✓ ⇒⇒ 「知道了」⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §11.2 ⇒⇒ ⇒④
 */
export interface ChannelAlertDialogProps {
  /** **说的是哪一条** ✓ ⇒⇒ ⇒④ */
  request: ChannelAlertRequest;
  /** **继续** ✓ ⇒⇒ ⇒④ */
  onConfirm: () => void;
  /** **算了** ✓ ⇒⇒ ⇒④ */
  onCancel: () => void;
}

export const ChannelAlertDialog: React.FC<ChannelAlertDialogProps> = ({
  request,
  onConfirm,
  onCancel,
}) => {
  const onlyTell = request.cancelLabel === undefined;
  return (
    <DialogShell
      titleId="channel-alert-title"
      descriptionId="channel-alert-description"
      initialFocus={onlyTell ? '#channel-alert-confirm' : '#channel-alert-cancel'}
      onClose={onCancel}
      className="w-full max-w-md p-5"
    >
      <h2 id="channel-alert-title" className="text-base font-semibold mb-1">
        {request.title}
      </h2>
      <p id="channel-alert-description" className="text-xs text-neutral-400 mb-1">
        {request.description}
      </p>
      {request.subject ? (
        <p className="text-xs text-neutral-300 mb-4 wrap-anywhere">{request.subject}</p>
      ) : null}
      <div className="flex justify-end gap-2">
        {onlyTell ? null : (
          <Button id="channel-alert-cancel" variant="outline" size="sm" onClick={onCancel}>
            {request.cancelLabel}
          </Button>
        )}
        <Button id="channel-alert-confirm" variant="primary" size="sm" onClick={onConfirm}>
          {request.confirmLabel}
        </Button>
      </div>
    </DialogShell>
  );
};

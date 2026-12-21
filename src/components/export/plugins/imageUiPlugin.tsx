import React from 'react';
import {Image} from 'lucide-react';

import {selectExportImageScope} from '../../../application/exports/exportDialog';
import type {ImageCodec, ImageScope} from '../../../application/exports/exportFile';
import type {ExportUiOptionsProps, ExportUiPlugin} from './plugin';

/**
 * **PNG / AVIF 二选一** ✓ ⇒⇒ **radio**（不是 checkbox ✓）⇒⇒ 二选一与"带不带"是
 * 两类控件 ✓ ⇒⇒ 各自只管自己那个目标 ✓ ⇒⇒
 *
 * **排成一行** ✓ ⇒⇒ **只有一行** ✓ ⇒⇒
 * ⇒⇒ 两种格式的取舍写在**上面的说明里** ✓ ⇒⇒ 不在这里占第二行 ✓ ⇒⇒
 */
function ImageCodecChoice(props: {
  codec: ImageCodec;
  name: string;
  /** **这个单选组属于哪个目标** ✓ ⇒⇒ 无障碍名要**带上它** ✓ ⇒⇒ */
  groupLabel: string;
  disabled?: boolean;
  onChange: (value: ImageCodec) => void;
}) {
  return (
    <div role="radiogroup" aria-label={props.groupLabel} className="flex items-center gap-3">
      <span className="text-[0.6875rem] text-neutral-500 shrink-0">图片格式</span>
      {(['png', 'avif'] as const).map((value) => (
        <label key={value} className="flex items-center gap-1.5 text-xs text-neutral-400">
          <input
            type="radio"
            name={props.name}
            value={value}
            checked={props.codec === value}
            disabled={props.disabled}
            onChange={() => props.onChange(value)}
          />
          <span>{value === 'png' ? 'PNG（无损）' : 'AVIF（更小、更慢）'}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * **导出图的范围** ✓（2026-12-17 合并 ✓）：整篇一张 / 每页一张是**同一产物族的变体** ⇒⇒
 * 与图片格式（PNG / AVIF ✓）同级的**第二级选项** ⇒⇒ 不再是轨上两张卡 ✓。
 */
function ImageScopeChoice(props: {
  scope: ImageScope;
  wholeDisabled: boolean;
  /** **整篇一张选不了的理由** ✓ ⇒⇒ 上层算好的那一句（含本文页数 ✓）。 */
  wholeReason?: string | undefined;
  disabled?: boolean;
  onChange: (value: ImageScope) => void;
}) {
  const options: readonly {value: ImageScope; label: string}[] = [
    {value: 'whole', label: '整篇一张'},
    {value: 'pages', label: '每页一张（ZIP）'},
  ];
  return (
    <div className="space-y-1">
      <div role="radiogroup" aria-label="导出图 的范围" className="flex items-center gap-3">
        <span className="text-[0.6875rem] text-neutral-500 shrink-0">范围</span>
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-1.5 text-xs text-neutral-400">
            <input
              type="radio"
              name="export-image-scope"
              value={option.value}
              checked={props.scope === option.value}
              disabled={props.disabled || (option.value === 'whole' && props.wholeDisabled)}
              onChange={() => props.onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {props.wholeDisabled && props.wholeReason ? (
        <p className="text-[0.625rem] text-amber-300/90">{props.wholeReason}</p>
      ) : null}
    </div>
  );
}

const ImageOptionsPanel: React.FC<ExportUiOptionsProps> = ({
  selection,
  isExporting,
  scope,
  wholeTooLong,
  wholeLimitNote,
  onUpdateSelection,
}) => (
  <div className="space-y-2">
    <ImageScopeChoice
      scope={scope}
      wholeDisabled={wholeTooLong}
      wholeReason={wholeLimitNote}
      disabled={isExporting}
      onChange={(value) => {
        onUpdateSelection((prev) => selectExportImageScope(prev, value));
      }}
    />
    <ImageCodecChoice
      codec={selection.imageCodec}
      name="export-image-codec"
      groupLabel="导出图 的图片格式"
      disabled={isExporting}
      onChange={(imageCodec) => {
        onUpdateSelection((prev) => ({...prev, imageCodec}));
      }}
    />
  </div>
);

export const imageUiPlugin: ExportUiPlugin = {
  cardId: 'image',
  icon: Image,
  OptionsPanel: ImageOptionsPanel,
};

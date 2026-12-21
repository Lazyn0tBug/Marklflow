import React from 'react';
import {FileCode} from 'lucide-react';

import type {ExportUiOptionsProps, ExportUiPlugin} from './plugin';

const MarkdownOptionsPanel: React.FC<ExportUiOptionsProps> = ({
  selection,
  isExporting,
  onUpdateSelection,
}) => (
  <label className="flex items-center gap-2 text-xs text-neutral-400">
    <input
      type="checkbox"
      disabled={isExporting}
      checked={selection.includeAssets}
      onChange={(event) => {
        const includeAssets = event.target.checked;
        onUpdateSelection((prev) => ({...prev, includeAssets}));
      }}
    />
    <span>连图片与资源一起打包（.zip）</span>
  </label>
);

export const markdownUiPlugin: ExportUiPlugin = {
  cardId: 'markdown',
  icon: FileCode,
  OptionsPanel: MarkdownOptionsPanel,
};

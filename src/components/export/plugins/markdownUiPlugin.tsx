import React from 'react';
import {FileCode} from 'lucide-react';

import {Checkbox} from '../../controls/Checkbox';
import type {ExportUiOptionsProps, ExportUiPlugin} from './plugin';

const MarkdownOptionsPanel: React.FC<ExportUiOptionsProps> = ({
  selection,
  isExporting,
  onUpdateSelection,
}) => (
  <Checkbox
    className="text-xs text-ink-muted"
    disabled={isExporting}
    checked={selection.includeAssets}
    onCheckedChange={(value) => {
      const includeAssets = value === true;
      onUpdateSelection((prev) => ({...prev, includeAssets}));
    }}
  >
    连图片与资源一起打包（.zip）
  </Checkbox>
);

export const markdownUiPlugin: ExportUiPlugin = {
  cardId: 'markdown',
  icon: FileCode,
  OptionsPanel: MarkdownOptionsPanel,
};

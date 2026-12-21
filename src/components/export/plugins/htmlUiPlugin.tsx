import React from 'react';
import {Globe} from 'lucide-react';

import type {ExportUiOptionsProps, ExportUiPlugin} from './plugin';

const HtmlOptionsPanel: React.FC<ExportUiOptionsProps> = ({
  selection,
  isExporting,
  onUpdateSelection,
}) => (
  <label className="flex items-center gap-2 text-xs text-neutral-400">
    <input
      type="checkbox"
      disabled={isExporting}
      checked={selection.includeSourcePayload}
      onChange={(event) => {
        const includeSourcePayload = event.target.checked;
        onUpdateSelection((prev) => ({...prev, includeSourcePayload}));
      }}
    />
    <span>带源载荷（可再编辑、可恢复 Markdown）</span>
  </label>
);

export const htmlUiPlugin: ExportUiPlugin = {
  cardId: 'html',
  icon: Globe,
  OptionsPanel: HtmlOptionsPanel,
};

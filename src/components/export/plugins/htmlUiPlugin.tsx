import React from 'react';
import {Globe} from 'lucide-react';

import {Checkbox} from '../../controls/Checkbox';
import type {ExportUiOptionsProps, ExportUiPlugin} from './plugin';

const HtmlOptionsPanel: React.FC<ExportUiOptionsProps> = ({
  selection,
  isExporting,
  onUpdateSelection,
}) => (
  <Checkbox
    className="text-xs text-ink-muted"
    disabled={isExporting}
    checked={selection.includeSourcePayload}
    onCheckedChange={(value) => {
      const includeSourcePayload = value === true;
      onUpdateSelection((prev) => ({...prev, includeSourcePayload}));
    }}
  >
    带源载荷（可再编辑、可恢复 Markdown）
  </Checkbox>
);

export const htmlUiPlugin: ExportUiPlugin = {
  cardId: 'html',
  icon: Globe,
  OptionsPanel: HtmlOptionsPanel,
};

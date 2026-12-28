import {FileText, type LucideIcon} from 'lucide-react';

import type {TargetCardId} from '../../../application/exports/exportDialog';
import {docxUiPlugin} from './docxUiPlugin';
import {htmlUiPlugin} from './htmlUiPlugin';
import {imageUiPlugin} from './imageUiPlugin';
import {markdownUiPlugin} from './markdownUiPlugin';
import {pdfUiPlugin} from './pdfUiPlugin';
import type {ExportUiPlugin} from './plugin';

export type {ExportUiOptionsProps, ExportUiPlugin, ExportUiReviewProps} from './plugin';

/**
 * **内置五大导出格式 UI 插件表** ✓ ⇒⇒
 *
 * 新增内置格式时只需在此登记一个 UI 插件模块，主弹窗 `ExportModal.tsx` 零改动 ✓。
 */
export const BUILT_IN_EXPORT_UI_PLUGINS: readonly ExportUiPlugin[] = [
  htmlUiPlugin,
  pdfUiPlugin,
  docxUiPlugin,
  markdownUiPlugin,
  imageUiPlugin,
];

export function findExportUiPlugin(
  cardId: TargetCardId,
  plugins: readonly ExportUiPlugin[] = BUILT_IN_EXPORT_UI_PLUGINS,
): ExportUiPlugin | undefined {
  return plugins.find((plugin) => plugin.cardId === cardId);
}

export function resolveExportUiIcon(
  cardId: TargetCardId,
  plugins: readonly ExportUiPlugin[] = BUILT_IN_EXPORT_UI_PLUGINS,
): LucideIcon {
  return findExportUiPlugin(cardId, plugins)?.icon ?? FileText;
}

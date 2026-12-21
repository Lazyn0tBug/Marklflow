import type React from 'react';
import type {LucideIcon} from 'lucide-react';
import type {OutputIssue} from '@marklflow/engine/model';

import type {ExportDialogSelection, TargetCardId} from '../../../application/exports/exportDialog';
import type {ExportFormat, ImageScope} from '../../../application/exports/exportFile';

/**
 * **模型：导出弹窗 UI 格式插件契约（扩展槽）** ✓ ⇒⇒
 *
 * **实体**：
 * - `ExportUiPlugin`：按格式卡键（`cardId`）提供图标、专属选项面板（`OptionsPanel`）与兼容性审查面板（`ReviewPanel`）✓
 * - `ExportModal` 主壳只管通用生命周期与槽位渲染，不再内联任何具体格式的图标、选项控件或审查区块 ✓。
 */

export interface ExportUiOptionsProps {
  readonly selection: ExportDialogSelection;
  readonly isExporting: boolean;
  readonly scope: ImageScope;
  readonly wholeTooLong: boolean;
  readonly wholeLimitNote?: string | undefined;
  readonly onUpdateSelection: (
    updater: (prev: ExportDialogSelection) => ExportDialogSelection,
  ) => void;
}

export interface ExportUiReviewProps {
  readonly format: ExportFormat;
  readonly issues: readonly OutputIssue[];
  readonly blocked: boolean;
  readonly allowSourceFallback: boolean;
  readonly isExporting: boolean;
  readonly reviewing: boolean;
  readonly onAllowSourceFallbackChange: (allowed: boolean) => void;
}

export interface ExportUiPlugin {
  /** 与 `ExportPluginDescriptor.cardId` 对应的目标卡 ID ✓。 */
  readonly cardId: TargetCardId;
  /** 目标轨上展示的图标组件 ✓。 */
  readonly icon: LucideIcon;
  /** 进入审查确认态时需要自动聚焦的复选框 DOM ID（如 DOCX 的 `export-docx-consent`）✓。 */
  readonly reviewConsentInputId?: string;
  /** 详情卡内格式专属选项控件 ✓。 */
  readonly OptionsPanel?: React.ComponentType<ExportUiOptionsProps>;
  /** 详情卡内兼容性预检与降级确认面板 ✓。 */
  readonly ReviewPanel?: React.ComponentType<ExportUiReviewProps>;
}

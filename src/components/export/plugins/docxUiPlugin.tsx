import React, {useMemo} from 'react';
import {FileType} from 'lucide-react';
import {groupDocxIssues} from '@marklflow/engine';

import {Checkbox} from '../../controls/Checkbox';
import type {ExportUiPlugin, ExportUiReviewProps} from './plugin';

const DOCX_CONSENT_INPUT_ID = 'export-docx-consent';

const DocxReviewPanel: React.FC<ExportUiReviewProps> = ({
  issues,
  blocked,
  allowSourceFallback,
  isExporting,
  reviewing,
  onAllowSourceFallbackChange,
}) => {
  const docxGroups = useMemo(() => groupDocxIssues(issues), [issues]);

  return (
    <section
      className="text-xs text-warning-ink space-y-3"
      aria-label="DOCX 兼容性提示"
      aria-live="polite"
    >
      <ul className="space-y-1">
        {docxGroups.map((group, index) => (
          <li key={index}>
            {group.adaptation === 'unsupported' ? '不支持：' : ''}
            {group.summary}
          </li>
        ))}
      </ul>
      {blocked && (
        <p role="alert">存在不支持的内容，请修改后再导出；勾选降级确认不会绕过此限制。</p>
      )}
      <details>
        <summary className="cursor-pointer underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary-ink">
          查看兼容性详情（{issues.length}项）
        </summary>
        <ul className="mt-3 space-y-1 wrap-anywhere">
          {issues.map((issue, index) => (
            <li key={index}>
              {issue.nodeId}：{issue.message}
              {issue.detail && <span className="ml-1 opacity-70">（{issue.detail}）</span>}
            </li>
          ))}
        </ul>
      </details>
      {!blocked && (
        <Checkbox
          id={DOCX_CONSENT_INPUT_ID}
          className="items-start text-warning-ink [&_[data-slot='checkbox-box']]:mt-0.5"
          checked={allowSourceFallback}
          disabled={isExporting && !reviewing}
          onCheckedChange={(value) => onAllowSourceFallbackChange(value === true)}
        >
          接受图片静态化及语义重排
        </Checkbox>
      )}
    </section>
  );
};

export const docxUiPlugin: ExportUiPlugin = {
  cardId: 'docx',
  icon: FileType,
  reviewConsentInputId: DOCX_CONSENT_INPUT_ID,
  ReviewPanel: DocxReviewPanel,
};

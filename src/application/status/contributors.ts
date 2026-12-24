/**
 * **各领域向状态显示台投影的纯函数** ✓
 *
 * 每个领域只把自己的事实投影为通用 `StatusItem`；`StatusBar` 本身不引入任何业务词表或状态类型。
 */

import {
  AUTO_SYNC_TEXTS,
  DRAFT_STATUS_TEXTS,
  SYNC_STATUS_TEXTS,
  SYNC_FAILURE_HINT,
  SYNC_FAILURE_RETRY,
  RESOURCE_STATUS_TEXTS,
  resourceReasonText,
} from '../messages';
import type {SyncStatus} from '../workspace/documentFileContext';
import type {StatusAction, StatusItem, StatusSegment} from './statusBoard';

/** 引用资源那一行的输入：与资产集 `latest` 的那一面同形（设计《本地资源支持》§9）。 */
export interface StatusBarResources {
  readonly pending: readonly string[];
  readonly unavailable: readonly {readonly source: string; readonly reason: string}[];
}

export interface PaginationStatusInput {
  readonly state: 'pending' | 'error' | 'ready';
  readonly total: number;
  readonly error?: string | undefined;
  readonly overflow?: readonly number[] | undefined;
}

/** **渲染诊断那一行的输入** ✓：与缓存工件里那份诊断同形 ✓（横幅不进 html ✓ ⇒⇒ 应用面聚合 ✓）。 */
export interface DiagnosticsStatusInput {
  readonly diagnostics?: readonly {readonly message: string}[] | undefined;
}

/** 渲染诊断状态（2026-12-23 设计）：聚合披露只住状态台与消息区 ✓，不进视口与导出 ✓。 */
export function diagnosticsStatusItem(
  diagnostics: DiagnosticsStatusInput['diagnostics'],
): StatusItem | null {
  if (!diagnostics?.length) return null;
  const count = diagnostics.length;
  const head = count === 1 ? (diagnostics[0]?.message ?? '') : `内容兼容性提示 ${count} 处`;
  return {
    id: 'preview.diagnostics',
    zone: 'right',
    order: 9,
    priority: 'essential',
    role: 'status',
    title: head,
    segments: [{text: head, tone: 'warning', truncate: true}],
  };
}

/** 哪一处、为什么（§9 提示文案）：悬停给逐条明细，最多列八条。 */
export function formatResourceDetail(resources: StatusBarResources): string {
  const lines = [
    ...resources.pending.map((source) => source + '：' + RESOURCE_STATUS_TEXTS.pendingHint),
    ...resources.unavailable.map((item) => item.source + '：' + resourceReasonText(item.reason)),
  ];
  return lines.length > 8 ? lines.slice(0, 8).join('\n') + '\n…' : lines.join('\n');
}

/** 左侧常驻说明：本地缓存 +（桌面壳）日志目录入口。 */
export function environmentStatusItems(input: {
  readonly onOpenLogs?: (() => void) | undefined;
}): readonly StatusItem[] {
  const items: StatusItem[] = [
    {
      id: 'env.cache',
      zone: 'left',
      order: 10,
      priority: 'compact',
      title: '草稿与文档缓存在这台设备上，不上传',
      segments: [
        {
          text: '本地缓存',
          icon: 'database',
          iconTone: 'accent',
          hideLabelBelow: 'sm',
        },
      ],
    },
  ];
  if (input.onOpenLogs) {
    items.push({
      id: 'env.logs',
      zone: 'left',
      order: 20,
      priority: 'compact',
      title: '打开日志目录：日志就在应用当前目录下的 log 子目录',
      trigger: input.onOpenLogs,
      segments: [
        {
          text: '日志',
          icon: 'file-text',
          iconTone: 'accent',
          hideLabelBelow: 'sm',
        },
      ],
    });
  }
  return items;
}

/** 草稿保存状态（设计 §8.4）：常驻状态，窄窗下不省略。 */
export function draftStatusItem(input: {readonly isDirty: boolean}): StatusItem {
  return {
    id: 'draft.state',
    zone: 'left',
    order: 30,
    priority: 'essential',
    segments: input.isDirty
      ? [{text: DRAFT_STATUS_TEXTS.updated, tone: 'warning'}]
      : [
          {
            text: DRAFT_STATUS_TEXTS.saved,
            tone: 'muted',
            icon: 'check-circle',
            iconTone: 'primary-bright',
          },
        ],
  };
}

/** 引用资源状态（设计《本地资源支持》§9、M6-2 / M6-3）：无未解析引用时不显示。 */
export function resourcesStatusItem(input: {
  readonly resources?: StatusBarResources | undefined;
  readonly onGrantDirectory?: (() => void) | undefined;
}): StatusItem | null {
  const {resources, onGrantDirectory} = input;
  if (!resources || (resources.pending.length === 0 && resources.unavailable.length === 0)) {
    return null;
  }

  const segments: StatusSegment[] = [];
  if (resources.pending.length > 0) {
    segments.push({
      text: `● 有 ${resources.pending.length} ${RESOURCE_STATUS_TEXTS.pending}`,
      tone: 'warning',
    });
  }
  if (resources.unavailable.length > 0) {
    segments.push({
      text: `有 ${resources.unavailable.length} ${RESOURCE_STATUS_TEXTS.unavailable}`,
      tone: 'danger',
      icon: 'alert-triangle',
    });
  }

  const actions: StatusAction[] = [];
  if (resources.pending.length > 0 && onGrantDirectory) {
    actions.push({
      label: '关联本地目录',
      onTrigger: onGrantDirectory,
      icon: 'folder-open',
      iconTone: 'accent',
      hideLabelBelow: 'lg',
      style: 'subtle',
      title:
        '授权文档所在目录，读取相对引用的本地图片：点击选目录，或把文件夹直接拖进预览（Chrome/Edge 支持）',
    });
  }

  return {
    id: 'workspace.resources',
    zone: 'left',
    order: 40,
    priority: 'essential',
    title: formatResourceDetail(resources),
    segments,
    ...(actions.length ? {actions} : {}),
  };
}

/** **草稿模式常驻项** ✓（`runtime-and-ui.md` §6.3 ✓）：沙盒里的人必须一直看得见 ✓。 */
export function draftModeStatusItem(active: boolean): StatusItem | null {
  if (!active) return null;
  return {
    id: 'workspace.draft-mode',
    zone: 'left',
    order: 49,
    priority: 'essential',
    segments: [{text: AUTO_SYNC_TEXTS.draftMode, tone: 'warning', icon: 'clock'}],
  };
}

/** 文件写回同步状态（设计 §8.4、§8.6）：没有同步目标时不显示，失败给常驻状态与重试入口。 */
export function syncStatusItem(input: {
  readonly syncStatus: SyncStatus;
  readonly onRetrySync?: (() => void) | undefined;
}): StatusItem | null {
  const {syncStatus, onRetrySync} = input;
  if (syncStatus === 'none') return null;

  if (syncStatus === 'synced') {
    return {
      id: 'workspace.sync',
      zone: 'left',
      order: 50,
      priority: 'essential',
      segments: [{text: SYNC_STATUS_TEXTS.synced, tone: 'accent', icon: 'check-circle'}],
    };
  }

  if (syncStatus === 'target-missing') {
    return {
      id: 'workspace.sync',
      zone: 'left',
      order: 50,
      priority: 'essential',
      segments: [
        {text: SYNC_STATUS_TEXTS['target-missing'], tone: 'danger', icon: 'alert-triangle'},
      ],
    };
  }

  if (syncStatus === 'failed') {
    return {
      id: 'workspace.sync',
      zone: 'left',
      order: 50,
      priority: 'essential',
      segments: [
        {text: SYNC_STATUS_TEXTS.failed, tone: 'danger', icon: 'alert-triangle'},
        {text: SYNC_FAILURE_HINT, tone: 'neutral'},
      ],
      ...(onRetrySync
        ? {
            actions: [
              {
                label: SYNC_FAILURE_RETRY,
                onTrigger: onRetrySync,
                style: 'underline',
              },
            ],
          }
        : {}),
    };
  }

  return {
    id: 'workspace.sync',
    zone: 'left',
    order: 50,
    priority: 'essential',
    segments: [{text: `● ${SYNC_STATUS_TEXTS.unsynced}`, tone: 'warning'}],
  };
}

/** 分页预览状态（2026-12-20 验收反馈）：页数、更新中、失败与溢出诊断同住状态显示台右区。 */
export function paginationStatusItem(
  pagination: PaginationStatusInput | undefined,
): StatusItem | null {
  if (!pagination) return null;
  const overflow = pagination.overflow ?? [];

  if (pagination.state === 'pending') {
    return {
      id: 'preview.pagination',
      zone: 'right',
      order: 10,
      priority: 'essential',
      role: 'status',
      title: '排版更新中',
      segments: [{text: '排版更新中', tone: 'warning'}],
    };
  }

  if (pagination.state === 'error') {
    const detail = '排版失败：' + (pagination.error ?? '');
    return {
      id: 'preview.pagination',
      zone: 'right',
      order: 10,
      priority: 'essential',
      role: 'status',
      title: detail,
      segments: [{text: detail, tone: 'danger', truncate: true}],
    };
  }

  const segments: StatusSegment[] = [{text: `共 ${pagination.total} 页`}];
  if (overflow.length) {
    segments.push({
      text: `第 ${overflow.join('、')} 页内容超出页框`,
      tone: 'warning',
    });
  }

  return {
    id: 'preview.pagination',
    zone: 'right',
    order: 10,
    priority: 'essential',
    role: 'status',
    dataAttributes: {'data-pagination-total': String(pagination.total)},
    title:
      '共 ' +
      pagination.total +
      ' 页' +
      (overflow.length ? '（第 ' + overflow.join('、') + ' 页内容超出页框）' : ''),
    segments,
  };
}

/** 文档度量与引擎信息：预估阅读时间（中区）、字符/词/行、公式模式、修订号（右区）。 */
export function documentStatusItems(input: {
  readonly charCount: number;
  readonly wordCount: number;
  readonly lineCount: number;
  readonly mathMode: 'mathml' | 'svg';
  readonly revision: number;
}): readonly StatusItem[] {
  const estimatedReadingMinutes = Math.max(Math.ceil(input.charCount / 400), 1);
  return [
    {
      id: 'document.reading-time',
      zone: 'center',
      order: 10,
      priority: 'ambient',
      segments: [
        {
          text: `预估阅读 ${estimatedReadingMinutes} 分钟`,
          tone: 'muted',
          icon: 'clock',
        },
      ],
    },
    {
      id: 'document.stats',
      zone: 'right',
      order: 20,
      priority: 'essential',
      title: `${input.charCount} 字符 · ${input.wordCount} 词 · ${input.lineCount} 行`,
      segments: [
        {text: `${input.charCount} 字符`},
        {text: `${input.wordCount} 词`, separator: '·'},
        {text: `${input.lineCount} 行`, separator: '·'},
      ],
    },
    {
      id: 'document.math-mode',
      zone: 'right',
      order: 30,
      priority: 'secondary',
      segments: [
        {
          text: input.mathMode === 'mathml' ? 'MathML 原生' : 'SVG 矢量',
          tone: 'accent',
          icon: 'cpu',
        },
      ],
    },
    {
      id: 'document.revision',
      zone: 'right',
      order: 40,
      priority: 'ambient',
      segments: [{text: `Rev ${input.revision} · UTF-8`, tone: 'muted'}],
    },
  ];
}

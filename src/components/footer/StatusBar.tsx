/**
 * **MarkFlow (墨流) 底部状态显示台** ✓
 *
 * 对应设计方案 §4.5.1 与工作台界面设计 §4 增补。
 * 职责：纯显示台——只按区位（左/中/右）、优先级、语义语气与声明式段/动作渲染 `StatusItem`，
 * 不认识草稿、同步、资源、分页或文档度量等任何业务领域。
 */

import React, {useMemo, useSyncExternalStore} from 'react';
import {AlertTriangle, CheckCircle, Clock, Cpu, Database, FileText, FolderOpen} from 'lucide-react';
import {
  layoutStatusItems,
  type StatusAction,
  type StatusBoard,
  type StatusBoardSnapshot,
  type StatusBreakpoint,
  type StatusIcon,
  type StatusIconTone,
  type StatusItem,
  type StatusPriority,
  type StatusSegment,
  type StatusTone,
} from '../../application/status/statusBoard';

export interface StatusBarProps {
  /** 可订阅的状态显示台实例：直连外部通道（如预览运行时或子树贡献）。 */
  readonly board?: StatusBoard | undefined;
  /** 声明式附加状态项：与 board 通道按 id 合并并按区位/顺序渲染。 */
  readonly items?: readonly StatusItem[] | undefined;
}

const EMPTY_SNAPSHOT: StatusBoardSnapshot = {
  leftCompact: [],
  leftEssential: [],
  center: [],
  right: [],
  all: [],
};

const NOOP_SUBSCRIBE = () => () => {};
const READ_EMPTY = () => EMPTY_SNAPSHOT;

const TONE_CLASS: Readonly<Record<StatusTone, string>> = {
  neutral: 'text-neutral-400',
  muted: 'text-neutral-500',
  accent: 'text-primary-ink',
  warning: 'text-amber-400',
  danger: 'text-red-400',
};

const ICON_TONE_CLASS: Readonly<Record<StatusIconTone, string>> = {
  ...TONE_CLASS,
  'primary-bright': 'text-primary-bright',
};

const HIDE_BELOW_CLASS: Readonly<Record<StatusBreakpoint, string>> = {
  sm: 'hidden sm:inline',
  md: 'hidden md:inline',
  lg: 'hidden lg:inline',
};

const PRIORITY_VISIBILITY_CLASS: Readonly<Record<StatusPriority, string>> = {
  essential: 'flex',
  compact: 'flex',
  secondary: 'hidden sm:flex',
  ambient: 'hidden md:flex',
};

const ICONS: Readonly<Record<StatusIcon, React.ComponentType<{className?: string}>>> = {
  database: Database,
  'file-text': FileText,
  'check-circle': CheckCircle,
  'alert-triangle': AlertTriangle,
  'folder-open': FolderOpen,
  clock: Clock,
  cpu: Cpu,
};

function renderIcon(icon: StatusIcon, tone?: StatusIconTone): React.ReactNode {
  const Icon = ICONS[icon];
  const color = tone ? ICON_TONE_CLASS[tone] : '';
  return <Icon className={`w-3 h-3 shrink-0 ${color}`.trim()} />;
}

function renderSegment(segment: StatusSegment, index: number): React.ReactNode {
  const toneClass = segment.tone ? TONE_CLASS[segment.tone] : '';
  const iconTone = segment.iconTone ?? segment.tone;
  const labelClass = [
    segment.hideLabelBelow ? HIDE_BELOW_CLASS[segment.hideLabelBelow] : '',
    segment.truncate ? 'max-w-64 truncate' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <React.Fragment key={index}>
      {segment.separator ? <span className="text-neutral-600">{segment.separator}</span> : null}
      <span
        className={`inline-flex items-center gap-1 min-w-0 ${toneClass} ${segment.truncate ? 'max-w-64' : ''}`.trim()}
      >
        {segment.icon ? renderIcon(segment.icon, iconTone) : null}
        <span className={labelClass || undefined}>{segment.text}</span>
      </span>
    </React.Fragment>
  );
}

function renderAction(action: StatusAction, index: number): React.ReactNode {
  const styleClass =
    action.style === 'underline'
      ? 'underline text-neutral-300 hover:text-neutral-100 shrink-0'
      : 'flex items-center gap-1 text-neutral-400 hover:text-neutral-200 shrink-0';
  return (
    <button
      key={index}
      type="button"
      onClick={action.onTrigger}
      className={`mf-button ${styleClass}`}
      title={action.title}
    >
      {action.icon ? renderIcon(action.icon, action.iconTone) : null}
      <span className={action.hideLabelBelow ? HIDE_BELOW_CLASS[action.hideLabelBelow] : undefined}>
        {action.label}
      </span>
    </button>
  );
}

function renderStatusItem(item: StatusItem, zone: StatusItem['zone']): React.ReactNode {
  const dataProps = item.dataAttributes ?? {};
  const visibility = zone === 'right' ? PRIORITY_VISIBILITY_CLASS[item.priority] : 'flex';
  const baseClass = `${visibility} items-center gap-1.5 whitespace-nowrap ${
    zone === 'left' && item.priority === 'compact' ? 'min-w-0' : 'shrink-0 min-w-0'
  }`;

  if (item.trigger) {
    return (
      <button
        key={item.id}
        type="button"
        onClick={item.trigger}
        className={`mf-button ${baseClass} text-neutral-400 hover:text-neutral-200`}
        title={item.title}
        role={item.role}
        data-status-item={item.id}
        {...dataProps}
      >
        {item.segments.map((segment, index) => renderSegment(segment, index))}
      </button>
    );
  }

  return (
    <div
      key={item.id}
      className={baseClass}
      title={item.title}
      role={item.role}
      data-status-item={item.id}
      {...dataProps}
    >
      {item.segments.map((segment, index) => renderSegment(segment, index))}
      {item.actions?.map((action, index) => renderAction(action, index))}
    </div>
  );
}

export const StatusBar: React.FC<StatusBarProps> = ({board, items}) => {
  const boardSnapshot = useSyncExternalStore(
    board ? board.subscribe : NOOP_SUBSCRIBE,
    board ? board.snapshot : READ_EMPTY,
  );

  const snapshot = useMemo(() => {
    if (!items || items.length === 0) return boardSnapshot;
    if (boardSnapshot.all.length === 0) return layoutStatusItems(items);
    return layoutStatusItems([...boardSnapshot.all, ...items]);
  }, [boardSnapshot, items]);

  return (
    <footer
      data-status-board="true"
      className="h-9 bg-neutral-950 border-t border-neutral-800/80 px-3 flex items-center justify-between gap-3 overflow-hidden text-[0.6875rem] text-neutral-400 font-mono select-none shrink-0 no-print"
    >
      {/*
       * 左侧区（工作台界面设计 §4 增补）：
       * 单行不折；`compact` 常驻说明放进可收缩子容器，窄窗先让位缩成图标，
       * `essential` 常驻状态（草稿 / 引用 / 同步）永不省略、不被 36px 底栏裁切。
       */}
      <div
        data-status-zone="left"
        className="flex items-center gap-x-3 min-w-0 shrink whitespace-nowrap"
      >
        {snapshot.leftCompact.length > 0 ? (
          <div className="flex items-center gap-x-3 min-w-0 shrink overflow-hidden">
            {snapshot.leftCompact.map((item) => renderStatusItem(item, 'left'))}
          </div>
        ) : null}
        {snapshot.leftEssential.map((item) => renderStatusItem(item, 'left'))}
      </div>

      {/* 中区：环境辅助信息（如预估阅读时间），窄窗自动隐去。 */}
      {snapshot.center.length > 0 ? (
        <div
          data-status-zone="center"
          className="hidden md:flex items-center gap-3 text-neutral-500 whitespace-nowrap"
        >
          {snapshot.center.map((item) => renderStatusItem(item, 'center'))}
        </div>
      ) : null}

      {/* 右区：文档与视图度量，按 priority 阶梯显隐，每项一行不折。 */}
      <div data-status-zone="right" className="flex items-center gap-3 text-neutral-400 shrink-0">
        {snapshot.right.map((item) => renderStatusItem(item, 'right'))}
      </div>
    </footer>
  );
};

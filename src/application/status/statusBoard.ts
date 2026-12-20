/**
 * **状态显示台（纯应用层模型）** ✓
 *
 * 模型：工作台底栏是一座**解耦的状态显示台**——显示台只认识区位（左/中/右）、优先级、
 * 语义语气、文本段与内联动作，不认识草稿、同步、资源、分页或任何业务领域；各领域通过
 * 具名通道（推送 `set` 或订阅外部源 `register`）把自己的状态投影成 `StatusItem` 送进来。
 *
 * 边界：零 React、零 DOM、零业务依赖；快照引用稳定，可直接接入 `useSyncExternalStore`。
 */

export type StatusZone = 'left' | 'center' | 'right';
export type StatusTone = 'neutral' | 'muted' | 'accent' | 'warning' | 'danger';
export type StatusIconTone = StatusTone | 'primary-bright';

/**
 * 响应优先级（工作台界面设计 §4 增补）：
 * - `essential`：常驻状态，窄窗下永不省略、不被裁切
 * - `compact`：常驻说明，窄窗下可先让位缩成图标
 * - `secondary`：次要信息，窄窗下隐藏（< sm）
 * - `ambient`：环境/辅助信息，更窄时隐藏（< md）
 */
export type StatusPriority = 'essential' | 'compact' | 'secondary' | 'ambient';

export type StatusIcon =
  | 'database'
  | 'file-text'
  | 'check-circle'
  | 'alert-triangle'
  | 'folder-open'
  | 'clock'
  | 'cpu';

export type StatusBreakpoint = 'sm' | 'md' | 'lg';

export interface StatusSegment {
  readonly text: string;
  readonly tone?: StatusTone | undefined;
  readonly icon?: StatusIcon | undefined;
  readonly iconTone?: StatusIconTone | undefined;
  readonly separator?: string | undefined;
  readonly hideLabelBelow?: StatusBreakpoint | undefined;
  readonly truncate?: boolean | undefined;
}

export interface StatusAction {
  readonly label: string;
  readonly onTrigger: () => void;
  readonly title?: string | undefined;
  readonly icon?: StatusIcon | undefined;
  readonly iconTone?: StatusIconTone | undefined;
  readonly hideLabelBelow?: StatusBreakpoint | undefined;
  readonly style?: 'subtle' | 'underline' | undefined;
}

export interface StatusItem {
  /** 稳定标识（如 `env.cache`、`draft.state`、`preview.pagination`），同区同序时作确定性排序键。 */
  readonly id: string;
  readonly zone: StatusZone;
  readonly order: number;
  readonly priority: StatusPriority;
  readonly title?: string | undefined;
  readonly role?: 'status' | undefined;
  /** 声明式 `data-*` 观测钩子，避免显示台感知具体业务字段。 */
  readonly dataAttributes?: Readonly<Record<string, string | undefined>> | undefined;
  /** 整项可点击时的动作（例如打开日志目录）。 */
  readonly trigger?: (() => void) | undefined;
  readonly segments: readonly StatusSegment[];
  readonly actions?: readonly StatusAction[] | undefined;
}

export type StatusContribution = StatusItem | readonly StatusItem[] | null | undefined;

export interface StatusBoardSnapshot {
  readonly leftCompact: readonly StatusItem[];
  readonly leftEssential: readonly StatusItem[];
  readonly center: readonly StatusItem[];
  readonly right: readonly StatusItem[];
  readonly all: readonly StatusItem[];
}

function normalizeContribution(contribution: StatusContribution): readonly StatusItem[] {
  if (!contribution) return [];
  return Array.isArray(contribution) ? [...contribution] : [contribution as StatusItem];
}

function recordsEqual(
  a: Readonly<Record<string, string | undefined>> | undefined,
  b: Readonly<Record<string, string | undefined>> | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function segmentEqual(a: StatusSegment, b: StatusSegment): boolean {
  return (
    a.text === b.text &&
    a.tone === b.tone &&
    a.icon === b.icon &&
    a.iconTone === b.iconTone &&
    a.separator === b.separator &&
    a.hideLabelBelow === b.hideLabelBelow &&
    a.truncate === b.truncate
  );
}

function actionEqual(a: StatusAction, b: StatusAction): boolean {
  return (
    a.label === b.label &&
    a.onTrigger === b.onTrigger &&
    a.title === b.title &&
    a.icon === b.icon &&
    a.iconTone === b.iconTone &&
    a.hideLabelBelow === b.hideLabelBelow &&
    a.style === b.style
  );
}

export function statusItemEqual(a: StatusItem, b: StatusItem): boolean {
  if (a === b) return true;
  if (
    a.id !== b.id ||
    a.zone !== b.zone ||
    a.order !== b.order ||
    a.priority !== b.priority ||
    a.title !== b.title ||
    a.role !== b.role ||
    a.trigger !== b.trigger ||
    !recordsEqual(a.dataAttributes, b.dataAttributes)
  )
    return false;
  if (a.segments.length !== b.segments.length) return false;
  for (let i = 0; i < a.segments.length; i++) {
    const left = a.segments[i];
    const right = b.segments[i];
    if (!left || !right || !segmentEqual(left, right)) return false;
  }
  const aActions = a.actions ?? [];
  const bActions = b.actions ?? [];
  if (aActions.length !== bActions.length) return false;
  for (let i = 0; i < aActions.length; i++) {
    const left = aActions[i];
    const right = bActions[i];
    if (!left || !right || !actionEqual(left, right)) return false;
  }
  return true;
}

export function statusItemsEqual(a: readonly StatusItem[], b: readonly StatusItem[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const left = a[i];
    const right = b[i];
    if (!left || !right || !statusItemEqual(left, right)) return false;
  }
  return true;
}

function compareItems(a: StatusItem, b: StatusItem): number {
  if (a.order !== b.order) return a.order - b.order;
  return a.id.localeCompare(b.id);
}

/**
 * 将一组状态项按区位与优先级归类排序，产出渲染直接消费的稳定分区快照。
 * 同 `id` 重复出现时后者覆盖前者，避免同一状态重复显示。
 */
export function layoutStatusItems(items: readonly StatusItem[]): StatusBoardSnapshot {
  const deduped = new Map<string, StatusItem>();
  for (const item of items) deduped.set(item.id, item);

  const leftCompact: StatusItem[] = [];
  const leftEssential: StatusItem[] = [];
  const center: StatusItem[] = [];
  const right: StatusItem[] = [];

  for (const item of deduped.values()) {
    if (item.zone === 'left') {
      if (item.priority === 'compact') leftCompact.push(item);
      else leftEssential.push(item);
    } else if (item.zone === 'center') {
      center.push(item);
    } else {
      right.push(item);
    }
  }

  leftCompact.sort(compareItems);
  leftEssential.sort(compareItems);
  center.sort(compareItems);
  right.sort(compareItems);

  return {
    leftCompact,
    leftEssential,
    center,
    right,
    all: [...leftCompact, ...leftEssential, ...center, ...right],
  };
}

interface ChannelEntry {
  items: readonly StatusItem[];
  read?: (() => StatusContribution) | undefined;
  unsubscribe?: (() => void) | undefined;
}

const EMPTY_SNAPSHOT: StatusBoardSnapshot = {
  leftCompact: [],
  leftEssential: [],
  center: [],
  right: [],
  all: [],
};

/**
 * **状态显示台通道注册表** ✓
 *
 * 支持两种解耦接入方式：
 * 1. `set(channelId, items)` / `remove(channelId)`：模块按通道推送或撤下状态项。
 * 2. `register(channelId, read, subscribe)`：直接挂载外部可订阅源（如预览运行时），
 *    源变化时按结构去重后再通知显示台重绘，无关通道变动零开销。
 */
export class StatusBoard {
  private readonly channels = new Map<string, ChannelEntry>();
  private readonly listeners = new Set<() => void>();
  private cached: StatusBoardSnapshot = EMPTY_SNAPSHOT;

  set(channelId: string, contribution: StatusContribution): void {
    const next = normalizeContribution(contribution);
    const existing = this.channels.get(channelId);
    if (existing && !existing.read && statusItemsEqual(existing.items, next)) return;
    existing?.unsubscribe?.();
    if (next.length === 0) {
      if (!existing) return;
      this.channels.delete(channelId);
    } else {
      this.channels.set(channelId, {items: next});
    }
    this.rebuildAndEmit();
  }

  register(
    channelId: string,
    read: () => StatusContribution,
    subscribe?: (notify: () => void) => () => void,
  ): () => void {
    const existing = this.channels.get(channelId);
    existing?.unsubscribe?.();

    const entry: ChannelEntry = {
      items: normalizeContribution(read()),
      read,
    };
    this.channels.set(channelId, entry);

    if (subscribe) {
      entry.unsubscribe = subscribe(() => {
        if (this.channels.get(channelId) !== entry) return;
        const next = normalizeContribution(read());
        if (statusItemsEqual(entry.items, next)) return;
        entry.items = next;
        this.rebuildAndEmit();
      });
    }

    if (!existing || !statusItemsEqual(existing.items, entry.items)) {
      this.rebuildAndEmit();
    }

    return () => {
      if (this.channels.get(channelId) !== entry) return;
      entry.unsubscribe?.();
      this.channels.delete(channelId);
      this.rebuildAndEmit();
    };
  }

  refresh(channelId?: string): void {
    let changed = false;
    const targets = channelId !== undefined ? [channelId] : [...this.channels.keys()];
    for (const id of targets) {
      const entry = this.channels.get(id);
      if (!entry?.read) continue;
      const next = normalizeContribution(entry.read());
      if (statusItemsEqual(entry.items, next)) continue;
      entry.items = next;
      changed = true;
    }
    if (changed) this.rebuildAndEmit();
  }

  remove(channelId: string): void {
    const existing = this.channels.get(channelId);
    if (!existing) return;
    existing.unsubscribe?.();
    this.channels.delete(channelId);
    this.rebuildAndEmit();
  }

  clear(): void {
    if (this.channels.size === 0) return;
    for (const entry of this.channels.values()) entry.unsubscribe?.();
    this.channels.clear();
    this.cached = EMPTY_SNAPSHOT;
    this.emit();
  }

  snapshot = (): StatusBoardSnapshot => this.cached;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private rebuildAndEmit(): void {
    const collected: StatusItem[] = [];
    for (const entry of this.channels.values()) {
      for (const item of entry.items) collected.push(item);
    }
    this.cached = collected.length ? layoutStatusItems(collected) : EMPTY_SNAPSHOT;
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

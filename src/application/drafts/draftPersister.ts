import type {DocumentRecord} from '../../core/model/document';

/**
 * **草稿落盘器** ✓ ⇒⇒ 每份文档至多一条"待落盘" ⇒⇒ ⇒④
 *
 * **它是什么** ⇒⇒ 编辑之后自动落盘的那个去抖计时器 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **与写回不接成一个流程** ⇒⇒ ⇒④（总体设计 §6.1 ✓）
 *
 * **为什么它是主人** ⇒⇒ **计时器自己会写** ⇒⇒ 独立写入者 ⇒⇒ 按分类规则是主人 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 原先它住在 App 的一个 ref 里 ⇒⇒ 那是"组件替主人记状态" ⇒⇒ ⇒④
 *
 * **落盘失败的那份不丢** ⇒⇒ 仍在会话里（脏标记还在）⇒⇒ 下次编辑再排 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §13.1 ⇒⇒ ⇒④
 */

/** **落盘器的端口** ✓ ⇒⇒ 落盘与计时都是端口 ⇒⇒ ⇒④
 *
 * **计时器的形状由外面定** ✓ ⇒⇒ 这一层不认浏览器的类型 ⇒⇒ ⇒④
 */
export interface DraftPorts<Timer = unknown> {
  /**
   * **落盘** ✓ ⇒⇒ 落哪一份由调用方给 ⇒⇒ ⇒④
   *
   * **它自己报错误** ⇒⇒ 这一层不吞也不抛 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 落盘失败的那一份仍在会话里 ⇒⇒ ⇒④
   *
   * **返回什么由落盘那边定** ⇒⇒ 这一层只等它 ⇒⇒ ⇒④
   */
  readonly persist: (doc: DocumentRecord) => unknown;
  /** **计时** ✓ ⇒⇒ 假时钟可测 ⇒⇒ ⇒④ */
  readonly schedule: (run: () => void, delayMs: number) => Timer;
  /** **撤掉计时** ✓ ⇒⇒ 与 `schedule` 成对 ⇒⇒ ⇒④ */
  readonly cancel: (timer: Timer) => void;
}

/** **一条待落盘** ✓ ⇒⇒ 计时器 ＋ 那一刻的快照 ⇒⇒ ⇒④ */
interface PendingDraft<Timer> {
  readonly timer: Timer;
  readonly doc: DocumentRecord;
}

/** **落盘器的出口** ✓ ⇒⇒ 界面与 App 都只调这几个 ⇒⇒ ⇒④ */
export interface DraftPersister {
  /**
   * **排一次** ✓ ⇒⇒ 同一份文档重排即重置计时 ⇒⇒ ⇒④
   *
   * **为什么重排即重置** ⇒⇒ 编辑是连续的 ⇒⇒ 停下来才落 ⇒⇒ ⇒④
   */
  queue(doc: DocumentRecord): void;
  /**
   * **立刻落** ✓ ⇒⇒ 去抖不等了 ⇒⇒ ⇒④
   *
   * **落传入的那一份** ✓ ⇒⇒ 不是快照 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 快照是排队那一刻的内容 ⇒⇒ 落它会丢掉排队之后又改的那些 ⇒⇒ ⇒④
   */
  flush(doc: DocumentRecord): Promise<void>;
  /**
   * **撤掉待落的那条** ✓ ⇒⇒ 不落 ⇒⇒ ⇒④
   *
   * **什么时候用** ⇒⇒ 桌面端 Ctrl+S（写回那一步会落）⇒⇒ 删除 ⇒⇒ ⇒④
   */
  drop(id: string): void;
  /** **有没有待落的** ✓ ⇒⇒ 离开页面前的提醒读它 ⇒⇒ ⇒④ */
  hasPending(): boolean;
  /** **订阅** ✓ ⇒⇒ 状态变了要能知道 ⇒⇒ ⇒④ */
  subscribe(listener: () => void): () => void;
  /** **收摊** ✓ ⇒⇒ 卸载时撤掉还没落的那几条计时 ⇒⇒ ⇒④ */
  dispose(): void;
}

/** **去抖多久** ✓ ⇒⇒ 编辑停下来才落 ⇒⇒ ⇒④ */
export const DRAFT_DEBOUNCE_MS = 700;

/**
 * **造一个落盘器** ✓ ⇒⇒ 主人只有一份 ⇒⇒ ⇒④
 *
 * **端口是给定的** ✓ ⇒⇒ 落盘与计时都从外面来 ⇒⇒ ⇒④
 */
export function createDraftPersister<Timer>(
  ports: DraftPorts<Timer>,
  options: {readonly debounceMs?: number} = {},
): DraftPersister {
  const debounceMs = options.debounceMs ?? DRAFT_DEBOUNCE_MS;
  const pending = new Map<string, PendingDraft<Timer>>();
  const listeners = new Set<() => void>();

  /** **变了才说** ✓ ⇒⇒ 订阅者按这个判断要不要重画 ⇒⇒ ⇒④ */
  const publish = () => {
    for (const listener of [...listeners]) listener();
  };

  const remove = (id: string): PendingDraft<Timer> | undefined => {
    const entry = pending.get(id);
    if (!entry) return undefined;
    pending.delete(id);
    ports.cancel(entry.timer);
    return entry;
  };

  return {
    queue(doc) {
      /** **重排即重置** ⇒⇒ 同一份文档只留一条 ⇒⇒ ⇒④ */
      remove(doc.id);
      const timer = ports.schedule(() => {
        /** **到点了就落** ⇒⇒ 落的是排队那一刻的那一份 ⇒⇒ ⇒④ */
        pending.delete(doc.id);
        void ports.persist(doc);
        publish();
      }, debounceMs);
      pending.set(doc.id, {timer, doc});
      publish();
    },
    async flush(doc) {
      /** **去抖不等了** ⇒⇒ 计时撤掉、只落这一次 ⇒⇒ ⇒④ */
      remove(doc.id);
      await ports.persist(doc);
      publish();
    },
    drop(id) {
      if (!remove(id)) return;
      publish();
    },
    hasPending: () => pending.size > 0,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      for (const entry of [...pending.values()]) ports.cancel(entry.timer);
      pending.clear();
      publish();
    },
  };
}

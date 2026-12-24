/**
 * **自动同步的排程器** ✓（2026-12-24 自动同步设计 ✓）：编辑落定后防抖写回磁盘 ✓，
 * 让"进后台时文件基线一致"成立 ✓ ⇒⇒ 回到前台只剩同步、没有冲突裁决 ✓。
 *
 * **为什么在应用层** ✓：它只排程与冲刷，不碰磁盘也不碰编辑器 ✓ ⇒⇒ 纯的、可单测的 ✓；
 * 计时器从端口注入 ✓ ⇒⇒ 测试给手动钟（`TaskClock` 同款纪律 ✓）。
 *
 * **防抖取 3 秒** ✓：状态台感知得到（"未同步"那几秒看得见 ✓）⇒⇒ 又不至于每个字符碰磁盘 ✓。
 *
 * **输入法组合中推迟** ✓：组合里落盘会把半截拼音写成正文 ✓ ⇒⇒ 组合落定那一次输入会重新排程 ✓。
 */

/** **防抖时长** ✓：3s（2-5s 区间中值 ✓，与预览防抖 300ms 拉开 ✓）。 */
export const AUTO_SYNC_DEBOUNCE_MS = 3000;

/** **组合中重探的间隔** ✓：不是精度要求 ✓ ⇒⇒ 只要不疯狂空转即可 ✓。 */
export const COMPOSING_RETRY_MS = 1000;

export interface AutoSyncPorts {
  /** **这份文档有没有磁盘绑定** ✓ ⇒⇒ 没有就不排程（Web 草稿那套照旧 ✓）。 */
  readonly isBound: (documentId: string) => boolean;
  /** **编辑器此刻在输入法组合中吗** ✓ ⇒⇒ 组合中把那一发往后推 ✓。 */
  readonly isComposing: () => boolean;
  /** **计时器** ✓ ⇒⇒ 返回撤销函数（与 `TaskClock.schedule` 同形 ✓）。 */
  readonly arm: (ms: number, fire: () => void) => () => void;
}

export interface AutoSyncController {
  /** **这一份编辑过了** ✓ ⇒⇒ 绑定的文档重新计时 ✓（同一文档连续编辑只保留最后一发 ✓）。 */
  schedule(documentId: string): void;
  /** **把欠着的都写掉** ✓ ⇒⇒ 聚焦回归与关窗前的"先冲刷" ✓。 */
  flushPending(): Promise<void>;
  /** **现在欠着哪些** ✓（测试与巡检看 ✓）。 */
  pending(): readonly string[];
  dispose(): void;
}

export function createAutoSync(
  ports: AutoSyncPorts,
  onSave: (documentId: string) => Promise<void>,
): AutoSyncController {
  const timers = new Map<string, () => void>();
  const queued = new Set<string>();

  const clear = (documentId: string) => {
    const cancel = timers.get(documentId);
    if (cancel) cancel();
    timers.delete(documentId);
  };

  const fire = (documentId: string) => {
    // **组合中不发** ✓ ⇒⇒ 半截拼音不是内容 ✓ ⇒⇒ 落定后重新排程 ✓。
    if (ports.isComposing()) {
      clear(documentId);
      timers.set(
        documentId,
        ports.arm(COMPOSING_RETRY_MS, () => fire(documentId)),
      );
      return;
    }
    clear(documentId);
    queued.delete(documentId);
    void onSave(documentId);
  };

  return {
    schedule(documentId) {
      if (!ports.isBound(documentId)) return;
      clear(documentId);
      queued.add(documentId);
      timers.set(
        documentId,
        ports.arm(AUTO_SYNC_DEBOUNCE_MS, () => fire(documentId)),
      );
    },
    async flushPending() {
      const ids = [...new Set([...timers.keys(), ...queued])];
      for (const id of ids) clear(id);
      queued.clear();
      await Promise.all(ids.map((id) => onSave(id)));
    },
    pending() {
      return [...new Set([...timers.keys(), ...queued])];
    },
    dispose() {
      for (const id of [...timers.keys()]) clear(id);
      queued.clear();
    },
  };
}

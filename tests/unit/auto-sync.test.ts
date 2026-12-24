import {describe, expect, it} from 'vitest';
import {
  AUTO_SYNC_DEBOUNCE_MS,
  COMPOSING_RETRY_MS,
  createAutoSync,
  type AutoSyncPorts,
} from '../../src/application/workspace/autoSync';

/**
 * **自动同步排程器** ✓（`runtime-and-ui.md` §6.1 ✓）：
 * 编辑落定 3s 防抖 ✓ ⇒⇒ 同文档收敛为一发 ✓ ⇒⇒ 组合中推迟 ✓ ⇒⇒ 草稿模式（未绑定）不排程 ✓。
 * 计时器是手动钟 ✓：不真的等 3 秒 ✓。
 */
function harness(
  options: {bound: (id: string) => boolean; composing?: () => boolean} = {
    bound: () => true,
  },
) {
  const saved: string[] = [];
  const armed: {ms: number; fire: () => void; cancelled: boolean}[] = [];
  const ports: AutoSyncPorts = {
    isBound: options.bound,
    isComposing: options.composing ?? (() => false),
    arm: (ms, fire) => {
      const entry = {ms, fire, cancelled: false};
      armed.push(entry);
      return () => {
        entry.cancelled = true;
      };
    },
  };
  const controller = createAutoSync(ports, async (id) => {
    saved.push(id);
  });
  const due = (ms: number) => {
    for (const entry of armed) if (entry.ms === ms && !entry.cancelled) entry.fire();
  };
  return {controller, saved, armed, due};
}

describe('auto-sync scheduler', () => {
  it('fires once after the debounce and coalesces rapid edits of the same document', () => {
    const h = harness();
    h.controller.schedule('a');
    h.controller.schedule('a');
    h.controller.schedule('a');
    // **只欠一发** ✓：三个计时里前面那些已被撤销 ✓。
    expect(h.armed.filter((entry) => !entry.cancelled)).toHaveLength(1);
    expect(h.armed[0]!.ms).toBe(AUTO_SYNC_DEBOUNCE_MS);
    expect(h.saved).toEqual([]);
    h.due(AUTO_SYNC_DEBOUNCE_MS);
    expect(h.saved).toEqual(['a']);
    expect(h.controller.pending()).toEqual([]);
  });

  it('keeps separate timers for different documents and flushes all on demand', () => {
    const h = harness();
    h.controller.schedule('a');
    h.controller.schedule('b');
    expect([...h.controller.pending()].sort()).toEqual(['a', 'b']);
    // **冲刷不落计时** ✓：到点的那一发不再发生 ✓。
    void h.controller.flushPending();
    expect(h.saved.slice().sort()).toEqual(['a', 'b']);
    h.due(AUTO_SYNC_DEBOUNCE_MS);
    expect(h.saved.sort()).toEqual(['a', 'b']);
  });

  it('postpones while the editor is composing and fires after composition settles', () => {
    let composing = true;
    const h = harness({bound: () => true, composing: () => composing});
    h.controller.schedule('a');
    h.due(AUTO_SYNC_DEBOUNCE_MS);
    // **组合中不发** ✓：改排一个短钟 ✓。
    expect(h.saved).toEqual([]);
    expect(h.armed.some((entry) => entry.ms === COMPOSING_RETRY_MS)).toBe(true);
    composing = false;
    h.due(COMPOSING_RETRY_MS);
    expect(h.saved).toEqual(['a']);
  });

  it('never schedules unbound documents (draft-mode sandbox or the web)', () => {
    const h = harness({bound: (id) => id !== 'sandbox'});
    h.controller.schedule('sandbox');
    h.controller.schedule('bound');
    h.due(AUTO_SYNC_DEBOUNCE_MS);
    expect(h.saved).toEqual(['bound']);
  });

  it('dispose cancels every pending timer', () => {
    const h = harness();
    h.controller.schedule('a');
    h.controller.schedule('b');
    h.controller.dispose();
    h.due(AUTO_SYNC_DEBOUNCE_MS);
    expect(h.saved).toEqual([]);
    expect(h.controller.pending()).toEqual([]);
  });
});

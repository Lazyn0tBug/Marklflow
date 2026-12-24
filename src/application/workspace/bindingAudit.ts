import type {TargetStatus} from './targetStatus';

/**
 * **聚焦回归的绑定巡检** ✓（2026-12-24 自动同步设计 ✓）：回到前台那一刻 ✓，
 * 对每个绑定文档按"磁盘是什么状态 + 这里有没有没写回的草稿"给出一个动作 ✓。
 *
 * **为什么裁决这么窄** ✓：自动同步让进后台时基线一致 ✓ ⇒⇒ 脏文档只剩"冲刷失败"那一种 ✓
 * ⇒⇒ **外部版与草稿不是并行的两条工作线** ✓（双端同时编辑不存在 ✓）⇒⇒ 不需要合并 ✓
 * ⇒⇒ 只需要排序 ✓：干净 ⇒⇒ 拉入外部版 ✓；脏 ⇒⇒ 保留我的 ✓（写回守卫仍会兜底 ✓）。
 */

/** **巡检的读数** ✓：状态由原生侧 `detect` 给 ✓，脏由会话的草稿事实给 ✓。 */
export interface AuditReading {
  readonly documentId: string;
  readonly target: TargetStatus;
  readonly dirty: boolean;
}

/** **巡检的动作** ✓：调用方按动作执行，裁决只有这一处 ✓。 */
export type AuditAction =
  | /** **干净且外部已改** ✓ ⇒⇒ 读文件拉入草稿 ✓（无可失去的东西 ✓）。 */ 'reload'
  | /** **脏且外部已改** ✓ ⇒⇒ 保留我的，提示一句 ✓（写回前守卫再确认 ✓）。 */ 'keep'
  | /** **绑定的文件没了** ✓ ⇒⇒ 提示一句 ✓（内容照常可编辑，另存为是出口 ✓）。 */ 'missing'
  | /** **就绪/写不进去/失效** ✓ ⇒⇒ 巡检无事可做 ✓。 */ 'none';

export function auditBinding(reading: AuditReading): AuditAction {
  if (reading.target === 'changed') return reading.dirty ? 'keep' : 'reload';
  if (reading.target === 'missing') return 'missing';
  return 'none';
}

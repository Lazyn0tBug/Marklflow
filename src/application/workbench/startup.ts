import type {DocumentRecord} from '@marklflow/engine/model';

import {planStartupSessionRestore, type WorkspaceSessionSnapshot} from './sessionPort';
import type {WorkbenchOperation} from './state';

/**
 * 启动流程：加载文档、进库、按会话快照恢复多标签与预览档位（无有效会话时回退第一份）、
 * 查可恢复备份、一次性结算（工作台模型 §15.9、§14.1；数据与存储规格 §4.2）。
 * 只有流程；引擎起停与落盘器释放是生命周期，留在 App。
 * 端口都是窄的，不收容器与会话本身，单测用假端口比对调用序列（`INV-WB-21`）。
 */

/** 启动只发这三类操作。 */
export type StartupOperation = Extract<
  WorkbenchOperation,
  | {readonly type: 'library.loaded'}
  | {readonly type: 'mode.set'}
  | {readonly type: 'startup.settled'}
>;

export interface StartupPorts {
  load(): Promise<{
    readonly documents: readonly DocumentRecord[];
    readonly warnings: readonly string[];
  }>;
  /** 可恢复备份有几份。 */
  recoveries(): Promise<number>;
  dispatch(operation: StartupOperation): void;
  /** 把文档放进会话。 */
  open(record: DocumentRecord): void;
  /** 多标签恢复后切换回上次激活的文档。 */
  activate?(id: string): void;
  /** 上次退出前保存的工作区会话快照；缺省或全部失效时平滑回退打开第一份文档。 */
  readonly session?: WorkspaceSessionSnapshot;
  report(failure: {
    readonly category: 'storage-unreadable';
    readonly detail: string;
    readonly cause: unknown;
  }): void;
  /**
   * **启动降级警告进日志** ✓（2026-12-16 审计 ✓）：横幅只在界面上 ⇒⇒ 这里每条补一次上报
   * ⇒⇒ 警告在日志里也有对应条目 ✓。与 `report` 同款：**已拿到的**警告在卸载后仍照发（`INV-WB-21` ✓）。
   */
  warn(warning: string): void;
}

export interface StartupRun {
  /** 卸载时调：之后不再写容器与会话，上报照发（`INV-WB-21`）。 */
  cancel(): void;
  /** 流程走完；只给单测等。 */
  readonly settled: Promise<void>;
}

export function startWorkbench(ports: StartupPorts): StartupRun {
  let active = true;
  let warnings: readonly string[] = [];
  let error: string | undefined;
  // 链的形状照搬原 effect：进库或打开抛了，也落进同一个 catch（只搬、不改，§15.9）。
  const settled = ports
    .load()
    .then(({documents, warnings: loaded}) => {
      if (!active) return;
      warnings = loaded;
      ports.dispatch({type: 'library.loaded', documents});
      const plan = planStartupSessionRestore(documents, ports.session);
      for (const record of plan.documentsToOpen) ports.open(record);
      if (
        plan.activeDocumentId !== undefined &&
        plan.documentsToOpen.length > 1 &&
        plan.documentsToOpen.at(-1)?.id !== plan.activeDocumentId
      ) {
        ports.activate?.(plan.activeDocumentId);
      }
      for (const entry of plan.previewModes) {
        ports.dispatch({type: 'mode.set', id: entry.id, mode: entry.mode});
      }
    })
    .catch((cause: unknown) => {
      error = String(cause);
      ports.report({category: 'storage-unreadable', detail: String(cause), cause});
    })
    .finally(async () => {
      let recoveryCount = 0;
      try {
        recoveryCount = await ports.recoveries();
      } catch (cause) {
        // 之前已有错误就保留那一句（§15.9）。
        error = error ?? String(cause);
        ports.report({category: 'storage-unreadable', detail: String(cause), cause});
      }
      // 警告每条补一次上报（接口注释 ✓）：横幅之外日志里也有 ⇒⇒ 放在 dispatch 之前 ⇒⇒
      // 日志顺序与用户看到的先后一致（先降级事实、后"起成了"）。
      for (const warning of warnings) ports.warn(warning);
      if (!active) return;
      ports.dispatch({
        type: 'startup.settled',
        status: error === undefined ? 'ready' : 'failed',
        error,
        warnings,
        recoveryCount,
      });
    });
  return {
    cancel: () => {
      active = false;
    },
    settled,
  };
}

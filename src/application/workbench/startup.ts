import type {DocumentRecord} from '@marklflow/engine/src/model/document';
import type {WorkbenchOperation} from './state';

/**
 * 启动流程：加载文档、进库、打开第一份、查可恢复备份、一次性结算（工作台模型 §15.9、§14.1）。
 * 只有流程；引擎起停与落盘器释放是生命周期，留在 App。
 * 端口都是窄的，不收容器与会话本身，单测用假端口比对调用序列（`INV-WB-21`）。
 */

/** 启动只发这两个操作。 */
export type StartupOperation = Extract<
  WorkbenchOperation,
  {readonly type: 'library.loaded'} | {readonly type: 'startup.settled'}
>;

export interface StartupPorts {
  load(): Promise<{
    readonly documents: readonly DocumentRecord[];
    readonly warnings: readonly string[];
  }>;
  /** 可恢复备份有几份。 */
  recoveries(): Promise<number>;
  dispatch(operation: StartupOperation): void;
  /** 把第一份放进会话。 */
  open(record: DocumentRecord): void;
  report(failure: {
    readonly category: 'storage-unreadable';
    readonly detail: string;
    readonly cause: unknown;
  }): void;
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
      const first = documents[0];
      if (first) ports.open(first);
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

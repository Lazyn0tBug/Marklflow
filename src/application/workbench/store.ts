import {
  checkWorkbenchInvariants,
  initialWorkbenchState,
  reduceWorkbench,
  type WorkbenchOperation,
  type WorkbenchState,
} from './state';
import type {LayoutState} from './layout';
import type {PreferenceState} from './preferences';

/**
 * **工作台容器：A 阶段的机制** ✓ ⇒⇒ 纯模块 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §6.2 ⇒⇒ ⇒④
 *
 * **三样** ⇒⇒ 读状态、订阅、派发 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 派发之后查不变量 ⇒⇒ 破了说出来 ⇒⇒ ⇒④
 */

/** **容器的出口** ✓ ⇒⇒ ⇒④ */
export interface WorkbenchStore {
  /** **当下的状态** ✓ ⇒⇒ ⇒④ */
  getState(): WorkbenchState;
  /** **订阅变动** ⇒⇒ 返回退订 ⇒⇒ ⇒④ */
  subscribe(listener: () => void): () => void;
  /** **派发一个操作** ⇒⇒ 状态只经由它改变 ⇒⇒ ⇒④ */
  dispatch(operation: WorkbenchOperation): void;
}

/** **容器的装配** ✓ ⇒⇒ ⇒④ */
export interface WorkbenchStoreOptions {
  /**
   * **打开了哪些文档** ⇒⇒ 会话的事 ⇒⇒ 从外面给 ⇒⇒ ⇒④
   *
   * **为什么不在容器里问会话** ⇒⇒ 容器不引会话 ⇒⇒ 两层互不引用 ⇒⇒ ⇒④
   */
  readonly opened?: () => readonly string[];
  /**
   * **不变量破了怎么办** ⇒⇒ 说出来 ⇒⇒ ⇒④
   *
   * **为什么是回调** ⇒⇒ 容器不知道自己在开发还是测试构建 ⇒⇒ ⇒④
   */
  readonly onViolation?: (failures: readonly string[]) => void;
  /**
   * **布局的初值** ⇒⇒ 从外面给 ⇒⇒ ⇒④
   *
   * **为什么不给整个状态** ⇒⇒ 那样外面能塞进一份不合规矩的布局 ⇒⇒ ⇒④
   */
  readonly initialLayout?: Partial<LayoutState>;
  /**
   * **偏好的初值** ⇒⇒ 存着的偏好从外面给 ⇒⇒ ⇒④
   *
   * **为什么容器不读存储** ⇒⇒ 容器是纯的 ⇒⇒ 存储是端口的事 ⇒⇒ ⇒④
   */
  readonly initialPreferences?: Partial<PreferenceState>;
}

/**
 * **造一个容器** ✓ ⇒⇒ ⇒④
 *
 * **状态只有一份** ✓ ⇒⇒ 派发时换掉 ⇒⇒ ⇒④
 */
export function createWorkbenchStore(options: WorkbenchStoreOptions = {}): WorkbenchStore {
  const initial = initialWorkbenchState();
  let state: WorkbenchState = {
    ...initial,
    layout: {...initial.layout, ...options.initialLayout},
    preferences: {...initial.preferences, ...options.initialPreferences},
  };
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch(operation: WorkbenchOperation) {
      state = reduceWorkbench(state, operation);
      const failures = checkWorkbenchInvariants(state, options.opened?.() ?? []);
      if (failures.length) options.onViolation?.(failures);
      for (const listener of [...listeners]) listener();
    },
  };
}

import type {DocumentRecord} from '../../core/model/document';

/**
 * **工作台容器：A 阶段的状态与操作** ✓ ⇒⇒ 纯模块 ⇒⇒ 可单测 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §6 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 容器只管**文档库**与**档位表** ⇒⇒ 布局与流程是 B 阶段的事 ⇒⇒ ⇒④
 *
 * **状态的两类** ⇒⇒ ⇒④
 * ⇒⇒ **文档库** ⇒⇒ 存储里有哪些文档、侧栏的顺序 ⇒⇒ 存储的镜像 ⇒⇒ ⇒④
 * ⇒⇒ **档位表** ⇒⇒ 每份已打开文档的预览档位 ⇒⇒ 缺省 `flow` ⇒⇒ ⇒④
 */

/** **预览的档位** ✓ ⇒⇒ ⇒④ */
export type PreviewMode = 'flow' | 'a4';

/** **容器的状态** ✓ ⇒⇒ ⇒④ */
export interface WorkbenchState {
  /** **文档库** ⇒⇒ 存储里有哪些文档、侧栏的顺序 ⇒⇒ 存储的镜像 ⇒⇒ ⇒④ */
  readonly library: readonly DocumentRecord[];
  /** **档位表** ⇒⇒ 每份已打开文档的预览档位 ⇒⇒ 缺省 `flow` ⇒⇒ ⇒④ */
  readonly previewModes: ReadonlyMap<string, PreviewMode>;
}

/**
 * **容器的操作** ✓ ⇒⇒ 有限的集合 ⇒⇒ 状态只经由它们改变 ⇒⇒ ⇒④
 *
 * **为什么不是任意 setter** ⇒⇒ 那样状态就又有多个写入点 ⇒⇒ ⇒④
 */
export type WorkbenchOperation =
  /** **文档库整个换掉** ⇒⇒ 存储的结果到了 ⇒⇒ ⇒④ */
  | {readonly type: 'library.loaded'; readonly documents: readonly DocumentRecord[]}
  /** **新打开了一份** ⇒⇒ 移到最前（已有则先去掉）⇒⇒ ⇒④ */
  | {readonly type: 'library.opened'; readonly doc: DocumentRecord}
  /** **存下去了** ⇒⇒ 原位替换那一条 ⇒⇒ ⇒④ */
  | {readonly type: 'library.stored'; readonly doc: DocumentRecord}
  /** **删掉了** ⇒⇒ 去掉那一条 ⇒⇒ ⇒④ */
  | {readonly type: 'library.removed'; readonly id: string}
  /** **改档位** ⇒⇒ 档位表[docId] = mode ⇒⇒ ⇒④ */
  | {readonly type: 'mode.set'; readonly id: string; readonly mode: PreviewMode}
  /** **关掉了** ⇒⇒ 去掉档位表[docId] ⇒⇒ ⇒④ */
  | {readonly type: 'mode.dropped'; readonly id: string};

/** **空容器** ✓ ⇒⇒ ⇒④ */
export function initialWorkbenchState(): WorkbenchState {
  return {library: [], previewModes: new Map()};
}

/**
 * **一次操作后的状态** ✓ ⇒⇒ 纯的 ⇒⇒ ⇒④
 *
 * **它没有副作用** ⇒⇒ 端口的事留给 B 阶段的流程 ⇒⇒ ⇒④
 */
export function reduceWorkbench(
  state: WorkbenchState,
  operation: WorkbenchOperation,
): WorkbenchState {
  switch (operation.type) {
    case 'library.loaded':
      return {...state, library: [...operation.documents]};
    case 'library.opened':
      return {
        ...state,
        library: [operation.doc, ...state.library.filter((entry) => entry.id !== operation.doc.id)],
      };
    case 'library.stored':
      return {
        ...state,
        library: state.library.map((entry) =>
          entry.id === operation.doc.id ? operation.doc : entry,
        ),
      };
    case 'library.removed':
      return {...state, library: state.library.filter((entry) => entry.id !== operation.id)};
    case 'mode.set': {
      const modes = new Map(state.previewModes);
      modes.set(operation.id, operation.mode);
      return {...state, previewModes: modes};
    }
    case 'mode.dropped': {
      const modes = new Map(state.previewModes);
      modes.delete(operation.id);
      return {...state, previewModes: modes};
    }
  }
}

/**
 * **容器的不变量** ✓ ⇒⇒ 查出来的是**说法**，不是异常 ⇒⇒ ⇒④
 *
 * **为什么返回说法** ⇒⇒ 违反时要说得清是哪一条 ⇒⇒ ⇒④
 *
 * **打开了哪些文档由外面给** ⇒⇒ 那是会话的事 ⇒⇒ ⇒④
 */
export function checkWorkbenchInvariants(
  state: WorkbenchState,
  opened: readonly string[],
): readonly string[] {
  const failures: string[] = [];
  const seen = new Set<string>();
  for (const entry of state.library) {
    if (seen.has(entry.id)) failures.push(`文档库里有两份 ${entry.id}`);
    seen.add(entry.id);
  }
  for (const [id, mode] of state.previewModes) {
    if (!opened.includes(id)) failures.push(`档位表里有没打开的文档 ${id}`);
    if (mode !== 'flow' && mode !== 'a4') failures.push(`档位表里 ${id} 的档位不对`);
  }
  /**
   * **打开着的文档都要在库里** ⇒⇒ 侧栏的列表是"库逐条" ⇒⇒ 不在库的会被藏掉 ⇒⇒ ⇒④
   */
  for (const id of opened) if (!seen.has(id)) failures.push(`打开着的文档 ${id} 不在库里`);
  return failures;
}

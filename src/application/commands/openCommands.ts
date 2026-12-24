import type {DocumentRecord} from '@marklflow/engine/model';

import type {FlowDialogRequest, FlowEntry} from '../flows/flowEntry';
import type {FlowState} from '../flows/flowRunner';
import type {DocumentSessions} from '../sessions/documentSessions';
import type {WorkbenchStore} from '../workbench/store';
import type {ImportFile, ImportResult, OpenResult} from '../workspace/sourceImport';
import type {CommandLibrary, CommandResults, CommandView} from './ports';

/**
 * 打开与导入：切到某文档、打开进工作台、打开、新建、网页导入、打开（本机）（工作台模型 §12.4、§15；U14b）
 * 模型：三个步骤（`selectDocument`、`openIntoWorkbench`、`openDocument`）被别的流程与导入服务复用，三个入口（新建、导入、打开（本机））各调一次 `runFlow`，两个步骤的第一步都是 `view.capturePosition()`，视图端口仍只有这一个方法（§15.3）
 * 必须成立："导入在跑"在调用时读命令盒的状态（`INV-WB-20`），不读渲染期的派生值，三个入口每次按下都各算各的，命令盒的 target 用本会话里唯一的计数，不会被合并。
 * 不归它管：选文件的对话框、原生拖放的监听（平台，留在 App，§15.5），它只管"拿到一批文件之后怎么打开"。
 */

/** 导入族的流程名："导入在跑"看这两个，App 渲染时的派生也用它。 */
export const IMPORT_FLOW_NAMES: readonly string[] = ['导入', '打开（本机）'];

/** 导入在跑或在盒子里等：纯函数，命令层调用时读、App 渲染时派生，同一个判据。 */
export function importBusy(state: FlowState): boolean {
  return (
    (state.current !== undefined && IMPORT_FLOW_NAMES.includes(state.current)) ||
    (state.waiting !== undefined && IMPORT_FLOW_NAMES.includes(state.waiting))
  );
}

/** 一次导入的执行者：网页端、本机端各一个，只认这两样。 */
export interface ImportRun<F extends ImportFile> {
  readonly busy: boolean;
  run(files: readonly F[]): Promise<ImportResult>;
}

/** 本机选来的一个文件：带原生侧的凭据。 */
export type NativeImportFile = ImportFile & {readonly key: string};

export interface OpenCommandDeps {
  readonly sessions: DocumentSessions;
  readonly workbench: WorkbenchStore;
  readonly flows: {state(): FlowState};
  readonly runFlow: FlowEntry<FlowDialogRequest, boolean>;
  readonly results: CommandResults;
  readonly view: CommandView;
  readonly library: CommandLibrary;
  readonly imports: {
    readonly web: ImportRun<ImportFile> | undefined;
    readonly native: ImportRun<NativeImportFile> | undefined;
  };
  /** 本机文件没人接手时放掉凭据（原 `releaseNativeFile`，平台层），原生侧不留无主的凭据（§5.1） */
  readonly releaseNativeFile: (key: string) => Promise<void>;
  /** 从侧栏重新打开未在会话中的文档后通知宿主恢复/巡检其持久化本地文件关联。 */
  readonly onDocumentSelected?: (documentId: string) => void;
}

export interface OpenCommands {
  /** 步骤：切到某文档，标签、侧栏、导入结果、关闭后的下一个都用。 */
  selectDocument(id: string): void;
  /** 步骤：打开进工作台，另存为成功后也用。 */
  openIntoWorkbench(doc: DocumentRecord): void;
  /** 步骤：打开，已在工作台或库里就切过去，否则存下来再打开，导入服务也用。 */
  openDocument(doc: DocumentRecord): Promise<OpenResult>;
  /** 入口：新建。 */
  createDocument(): Promise<void>;
  /** 入口：网页导入。 */
  importFiles(files: readonly ImportFile[]): Promise<void>;
  /** 入口：打开（本机），选来的、拖进来的都走这里。 */
  openNative(files: readonly NativeImportFile[]): Promise<void>;
}

/** 同时打开的上限：与原来一致。 */
const OPEN_LIMIT = 32;

export function createOpenCommands(deps: OpenCommandDeps): OpenCommands {
  const {sessions, workbench, flows, runFlow, results, view, library, imports} = deps;
  /** 每次按下各算各的：原来用随机串，只要本会话里唯一，计数就够。 */
  let presses = 0;
  const press = () => 'press-' + ++presses;

  const selectDocument: OpenCommands['selectDocument'] = (id) => {
    view.capturePosition();
    const alreadyOpen = sessions.documentIds.includes(id);
    const doc = alreadyOpen
      ? sessions.read(id).document
      : workbench.getState().library.find((value) => value.id === id);
    if (!doc) return;
    try {
      sessions.open(doc);
      if (!alreadyOpen) deps.onDocumentSelected?.(id);
    } catch (error) {
      results.actionError('这个文档没能打开：' + String(error));
      void results.failure({category: 'document-open-failed', detail: String(error), cause: error});
    }
  };

  const openIntoWorkbench: OpenCommands['openIntoWorkbench'] = (doc) => {
    view.capturePosition();
    sessions.open(doc);
    workbench.dispatch({type: 'library.opened', doc});
    workbench.dispatch({type: 'mode.set', id: doc.id, mode: 'flow'});
  };

  const openDocument: OpenCommands['openDocument'] = async (doc) => {
    const inSession = sessions.documentIds.includes(doc.id);
    const existing = inSession
      ? sessions.read(doc.id).document
      : workbench.getState().library.find((value) => value.id === doc.id);
    if (inSession || existing) {
      selectDocument(doc.id);
      return {status: 'focused', existing};
    }
    if (sessions.documentIds.length >= OPEN_LIMIT)
      throw new Error('最多同时打开32个文档，请先关闭一个标签页。');
    await library.save(doc);
    openIntoWorkbench(doc);
    return {status: 'opened'};
  };

  const createDocument: OpenCommands['createDocument'] = async () => {
    // 导入在跑：不新建，调用时读命令盒（`INV-WB-20`）
    if (importBusy(flows.state())) return;
    results.actionError('');
    await runFlow(
      '新建',
      async () => {
        try {
          await openDocument(library.create('新建 Markdown 文档'));
        } catch (error) {
          results.actionError('操作失败，原文档与编辑内容已保留：' + String(error));
          void results.failure({
            category: 'storage-write-failed',
            detail: String(error),
            cause: error,
          });
        }
      },
      press(),
    );
  };

  /**
   * **逐项失败进日志** ✓（2026-12-16 审计 ✓）：结果列表只在界面上 ⇒⇒ 每个失败项补一条
   * `import-rejected` ⇒⇒ "用户看到了、日志里没有"不成立 ✓。列表自己展示 ⇒⇒ 该类别不进通知面 ⇒⇒ 不双报 ✓。
   */
  const reportFailedItems = (items: readonly {name: string; status: string; message: string}[]) => {
    for (const item of items)
      if (item.status === 'failed')
        void results.failure({
          category: 'import-rejected',
          source: (item.name + ':' + item.message).slice(0, 200),
          detail: item.message,
        });
  };
  /**
   * **忙拒收的那批要说一声** ✓（2026-12-16 审计遗留 ✓）：导入器在跑 ⇒⇒ 那批文件被它自己放掉
   * （凭据已弃 ✓）⇒⇒ 不说就是无声丢文件 ⇒⇒ 结果列表给一句 + 日志一条（纪律 ✓）。
   */
  const reportBusyBatch = (label: string, files: readonly {readonly name: string}[]) => {
    results.importResults([
      {name: label, status: 'failed', message: '导入正在进行中，这批文件未被打开，请稍后再试'},
    ]);
    void results.failure({
      category: 'import-rejected',
      source: ('busy:' + files.map((file) => file.name).join(',')).slice(0, 200),
      detail: '导入器忙，拒收 ' + files.length + ' 个文件',
    });
  };
  /**
   * **导入结果的统一中继** ✓：completed ⇒⇒ 列表 + 逐项失败日志，答回那批项；busy ⇒⇒ 忙拒收那句。
   * 三个调用面（导入、打开的预检分支与流内）走同一处 ⇒⇒ 忙的说法只有一份事实 ✓。
   */
  const relayImportOutcome = (
    label: string,
    result: ImportResult,
    files: readonly {readonly name: string}[],
  ): readonly {status: string; documentId?: string}[] => {
    if (result.status === 'completed') {
      results.importResults(result.items);
      reportFailedItems(result.items);
      return result.items;
    }
    reportBusyBatch(label, files);
    return [];
  };
  /** 已在的那几份切过去（focused / changed / missing ✓）。 */
  const focusFromItems = (items: readonly {status: string; documentId?: string}[]) => {
    for (const item of items)
      if (
        (item.status === 'focused' || item.status === 'changed' || item.status === 'missing') &&
        item.documentId
      )
        selectDocument(item.documentId);
  };

  const importFiles: OpenCommands['importFiles'] = async (files) => {
    const service = imports.web;
    if (!service) return;
    await runFlow(
      '导入',
      async () => {
        results.importResults([]);
        try {
          const result = await service.run(files);
          relayImportOutcome('导入', result, files);
        } catch (error) {
          results.importResults([{name: '导入', status: 'failed', message: String(error)}]);
          void results.failure({category: 'import-rejected', detail: String(error), cause: error});
        }
      },
      press(),
    );
  };

  const openNative: OpenCommands['openNative'] = async (files) => {
    const service = imports.native;
    if (!service) {
      // 没人接手：放掉凭据（§5.1）
      for (const file of files) void deps.releaseNativeFile(file.key).catch(() => {});
      return;
    }
    // 导入器自己在跑：它自己答"忙"，不再进盒子。答完照常中继——
    // 检查与执行之间它若恰好收工，这一批就真的导入了，不能当忙丢掉。
    if (service.busy) {
      focusFromItems(relayImportOutcome('打开', await service.run(files), files));
      return;
    }
    await runFlow(
      '打开（本机）',
      async () => {
        results.importResults([]);
        try {
          const result = await service.run(files);
          focusFromItems(relayImportOutcome('打开', result, files));
        } catch (error) {
          results.importResults([{name: '打开', status: 'failed', message: String(error)}]);
          void results.failure({category: 'import-rejected', detail: String(error), cause: error});
        }
      },
      press(),
    );
  };

  return {selectDocument, openIntoWorkbench, openDocument, createDocument, importFiles, openNative};
}

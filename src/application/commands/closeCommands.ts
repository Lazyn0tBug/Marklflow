import type {DocumentRecord} from '@marklflow/engine/model';

import type {DraftPersister} from '../drafts/draftPersister';
import type {FlowDialogRequest, FlowEntry} from '../flows/flowEntry';
import type {FlowOutcome} from '../flows/flowRunner';
import {CLOSE_TAB_TEXTS, CONFIRM_TEXTS, type MessageCategory} from '../messages';
import type {DocumentSessions} from '../sessions/documentSessions';
import type {WorkbenchStore} from '../workbench/store';
import {closeTabBeforeClose} from '../workspace/closeTab';
import {nextDocumentAfterDeletion} from '../workspace/documentDeletion';
import {
  type DocumentFileContexts,
  releaseDocumentFileContext,
  syncStatus,
} from '../workspace/documentFileContext';
import {documentList} from '../workspace/documentList';
import {saveSource} from '../workspace/sourceSave';
import type {CommandLibrary, CommandPreview, CommandResults, CommandView} from './ports';
import type {WriteBackCommands} from './writeBackCommands';

/**
 * 关闭、删除、落盘（工作台模型 §13.1、§13.5、§15；U14c）
 * 模型：两个入口（关闭标签页、删除文档）各调一次 `runFlow`，两个步骤被别处复用：落盘（草稿落盘器的 `persist` 端口调用时取它），移出工作台（关闭、删除都用）
 * 必须成立：前提在开始时重判，在盒子里等着的时候那个标签页可能已经关了、那一份可能已经不在库里了（§13.5），关闭先落盘（撤掉去抖那一次、落当下这一份），删除先撤掉去抖那一次（`INV-WB-18`），关得掉，写不进去也关，标签页不会被困住（§16）
 * 不归它管：关之前那几步的规则（`closeTabBeforeClose`），写回（写回族的步骤），显示（结果端口）
 */

export interface CloseCommandDeps {
  readonly sessions: DocumentSessions;
  readonly workbench: WorkbenchStore;
  readonly drafts: DraftPersister;
  readonly contexts: DocumentFileContexts;
  readonly runFlow: FlowEntry<FlowDialogRequest, boolean>;
  readonly results: CommandResults;
  readonly view: CommandView;
  readonly preview: CommandPreview;
  readonly library: CommandLibrary;
  readonly releaseNativeFile: (key: string) => Promise<void>;
  /** 永久删除文档时同步移除原生侧持久化的本地文件关联（关闭标签页不调它，便于重开或重启恢复）。 */
  readonly removeNativeBinding?: (documentId: string) => Promise<void>;
  /** 永久删除文档时同步移除对应的 Web 目录授权（关闭标签页不调它）。 */
  readonly removeDirectoryGrant?: (documentId: string) => Promise<void>;
  /**
   * 是否支持把文件移入系统回收站（调用时读，同 `INV-WB-20`）。
   * 删除确认框据此决定"移入回收站"那个勾选是可勾还是灰掉（灰掉必须带原因，UI 语义不缺失）。
   */
  readonly supportsTrash: () => boolean;
  /** 写回这一份：写回族的步骤，在 `createCommands` 里接上。 */
  readonly writeBackDocument: WriteBackCommands['writeBackDocument'];
  /** 切到某文档：打开族的步骤，删掉当前那一份之后切到下一个。 */
  readonly selectDocument: (id: string) => void;
}

export interface CloseCommands {
  /** 步骤：草稿落盘，草稿落盘器的 `persist`、关闭前的落盘都用，存住返回 true。 */
  persist(doc: DocumentRecord): Promise<boolean>;
  /** 步骤：移出工作台，会话、预览、档位、凭据，关闭、删除都用。 */
  removeSession(id: string): void;
  /** 入口：关闭标签页。 */
  closeTab(id: string): Promise<void>;
  /** 入口：删除文档，不向外抛。 */
  deleteDocument(id: string): Promise<void>;
}

export function createCloseCommands(deps: CloseCommandDeps): CloseCommands {
  const {sessions, workbench, drafts, contexts, runFlow, results, view, preview, library} = deps;

  /** 流程本身抛了：上报，原来 App 的 `reportFlowFailure` */
  const reportFlowFailure = (outcome: FlowOutcome, category: MessageCategory) => {
    if (outcome.status !== 'failed') return;
    void results.failure({category, detail: String(outcome.error), cause: outcome.error});
  };

  const persist: CloseCommands['persist'] = async (doc) => {
    try {
      await saveSource(sessions, doc, (value) => library.save(value));
      // 库是存储的镜像：存下去了，库里那一条跟上去，未打开的文档在侧栏里显示的就是存盘的那一份。
      workbench.dispatch({type: 'library.stored', doc});
      return true;
    } catch (error) {
      // 草稿没存住：落 IndexedDB 失败，报 `storage-write-failed`，不是"保存失败"（"保存"指写回文件，§6.4）
      await results.failure({
        category: 'storage-write-failed',
        message:
          '这次改动没能存下来（' + doc.meta.title + '，Rev ' + doc.revision + '），内容仍在工作区',
        detail: String(error),
        cause: error,
      });
      return false;
    }
  };

  const removeSession: CloseCommands['removeSession'] = (id) => {
    if (sessions.documentIds.includes(id)) sessions.close(id, true);
    preview.forget(id);
    workbench.dispatch({type: 'mode.dropped', id});
    if (!sessions.documentIds.length) preview.clear();
    // 关掉：句柄放掉，原生侧不留可用的凭据（M4-8），没有绑定的文档这一步是空的。
    void releaseDocumentFileContext(contexts, id, deps.releaseNativeFile).catch(() => {});
  };

  const closeTab: CloseCommands['closeTab'] = async (id) => {
    const outcome = await runFlow(
      '关闭',
      async (ports) => {
        // 前提重判：还在才继续（§13.5）
        if (!sessions.documentIds.includes(id)) return;
        const value = sessions.read(id);
        await closeTabBeforeClose(
          value.document,
          syncStatus(contexts.read(id), value.document.revision),
          {
            // 问一句：说清关掉会怎样。
            confirm: async (reason) =>
              ports.ask({
                title: CONFIRM_TEXTS.closeTab.title,
                description: CLOSE_TAB_TEXTS[reason],
                subject: undefined,
                confirmLabel: CONFIRM_TEXTS.closeTab.confirm,
                cancelLabel: CONFIRM_TEXTS.cancel,
              }),
            persist: async (doc) => {
              // 去抖里那一次不等了：落盘落的是当下这一份。
              drafts.drop(doc.id);
              return persist(doc);
            },
            // 写回是步骤：步骤里不调盒子（§13.3）
            writeBack: (doc) => deps.writeBackDocument(doc),
          },
        );
        // 关得掉：写不进去也关（§16）
        if (sessions.activeDocumentId === id) view.capturePosition();
        removeSession(id);
      },
      // 动的是哪一个标签页：关两个标签页不是同一件事。
      id,
    );
    reportFlowFailure(outcome, 'app-internal-failed');
  };

  const deleteFlow = async (id: string) => {
    const outcome = await runFlow(
      '删除',
      async (ports) => {
        // 库在开始时读：在盒子里等着的时候库里可能已经变了（§13.4）
        const list = documentList(workbench.getState().library, sessions.openedDocuments());
        // 前提重判：还在库里才继续（§13.5）
        const doc = list.find((value) => value.id === id);
        if (!doc) return;
        // 回收站是勾出来的选择：能力在问之前判好，勾选状态由回调收着。
        // 关联源文件的路径归原生侧按文档 ID 解析（账本管绑定的事实），前端只说"要不要回收站"。
        // 勾不了的也给选项（灰掉加原因）：两端语义一致，用户知道这个选项存在。
        // 灰掉的选项不该有答案：即便回调被误触发，能力判定也在这里守住。
        const trashAvailable = deps.supportsTrash();
        let toTrash = false;
        const confirmed = await ports.ask({
          title: CONFIRM_TEXTS.delete.title,
          description: CONFIRM_TEXTS.delete.description,
          subject: doc.meta.title,
          confirmLabel: CONFIRM_TEXTS.delete.confirm,
          cancelLabel: CONFIRM_TEXTS.cancel,
          checkbox: {
            label: CONFIRM_TEXTS.delete.trashLabel,
            disabledReason: trashAvailable ? undefined : CONFIRM_TEXTS.delete.trashUnavailable,
            onChange: (checked) => {
              toTrash = trashAvailable && checked;
            },
          },
        });
        if (!confirmed) return;
        results.actionError('');
        drafts.drop(id);
        await library.remove(id, toTrash ? {toTrash: true} : undefined);
        removeSession(id);
        void deps.removeNativeBinding?.(id).catch(() => {});
        void deps.removeDirectoryGrant?.(id).catch(() => {});
        workbench.dispatch({type: 'library.removed', id});
        // 删掉的正是当前那一份：工作区不能空着，打开列表里的下一个，还有别的会话开着，落点已经切过去了。
        if (sessions.activeDocumentId) return;
        const next = nextDocumentAfterDeletion(list, id);
        if (next) deps.selectDocument(next.id);
      },
      // 动的是哪一份：删两份不是同一件事。
      id,
    );
    if (outcome.status === 'failed')
      results.actionError('操作失败，原文档与编辑内容已保留：' + String(outcome.error));
    reportFlowFailure(outcome, 'storage-write-failed');
  };

  /** 不向外抛：界面调用它不会变成一次未处理的拒绝，失败是失败，不是崩溃。 */
  const deleteDocument: CloseCommands['deleteDocument'] = async (id) => {
    try {
      await deleteFlow(id);
    } catch (error) {
      results.actionError('操作失败，原文档与编辑内容已保留：' + String(error));
      void results.failure({category: 'storage-write-failed', detail: String(error), cause: error});
    }
  };

  return {persist, removeSession, closeTab, deleteDocument};
}

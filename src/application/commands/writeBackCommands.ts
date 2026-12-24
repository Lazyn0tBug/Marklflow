import type {DocumentRecord} from '@marklflow/engine/model';

import type {DraftPersister} from '../drafts/draftPersister';
import {exportFile} from '../exports/exportFile';
import type {FlowDialogRequest, FlowEntry} from '../flows/flowEntry';
import {SAVE_AS_TEXTS, SAVE_TO_TEXTS, SYNC_FEEDBACK_TEXTS, SYNC_FEEDBACK_TONES} from '../messages';
import type {DocumentSessions} from '../sessions/documentSessions';
import type {DocumentFileContexts} from '../workspace/documentFileContext';
import type {SourceBytes} from '../workspace/sourceBytes';
import {syncFeedback} from '../workspace/syncFeedback';
import type {WriteBackServices} from '../workspace/writeBackServices';
import type {CommandResults} from './ports';

/**
 * 写回族：写回、写到新目标、另存为、Ctrl+S（工作台模型 §13.3、§13.5、§15；U14a）
 * 模型：入口调一次 `runFlow`，步骤是普通的 async 函数、流程之间复用（关闭也用"写回"这一步），入口在按下时从会话取目标那一份的 id（意图），步骤在开始时按 id 重读那一份（`INV-WB-20`），在盒子里等过之后那一份已经关了，什么也不做。
 * 顺序：另存为切换之前写回已经结束（M5-11），由命令盒保证（同一时刻一条），这里不再等"在飞的那一次"。
 * 失败就地上报：每处直接调 `results.failure`，不包一层帮手，App 按调用栈取定位串，定位落在这里的那一行。
 * 不归它管：选目标、冲突、跨目录确认（写回族服务与对话框端口），文案以外的显示（结果端口）
 */
export interface WriteBackCommandDeps {
  readonly sessions: DocumentSessions;
  /** 当前宿主是否支持本地文件写回（调用时由宿主能力端口读取，`INV-WB-20`）。 */
  readonly supportsDiskWriteBack: () => boolean;
  readonly drafts: DraftPersister;
  readonly contexts: DocumentFileContexts;
  readonly sourceBytes: SourceBytes;
  readonly services: WriteBackServices;
  readonly runFlow: FlowEntry<FlowDialogRequest, boolean>;
  readonly results: CommandResults;
  /** 打开进工作台：另存为成功后切到新文档，命令层"打开"那一步（U14b） */
  readonly openIntoWorkbench: (doc: DocumentRecord) => void;
  /**
   * **草稿模式里另存成功的收尾** ✓（`runtime-and-ui.md` §6.3 ✓）：草稿已落进新文件 ✓
   * ⇒⇒ 原文档的沙盒随之作废 ✓ ⇒⇒ 回退到绑定文件的磁盘基线 ✓。
   * 组合根自己查"是否在草稿模式" ✓：非草稿模式什么都不做 ✓ ⇒⇒ 今天的另存行为保持不变 ✓。
   */
  readonly exitDraftSandbox: (documentId: string) => Promise<void>;
}

export interface WriteBackCommands {
  /** 入口：写回按钮、桌面端 Ctrl+S、重试同步。 */
  writeBack(): Promise<void>;
  /** 入口：另存为。 */
  saveAs(): Promise<void>;
  /**
   * **自动同步的那一发** ✓（2026-12-24 ✓）：编辑落定后防抖到期的静默写回 ✓。
   *
   * **静默** ✓：状态台说话（"未同步"→"已同步" ✓）⇒⇒ 消息区不报成功 ✓ ⇒⇒
   * 失败才由调用方去重提示（连败只报头一次 ✓）。没有绑定就无事可做 ✓（Web 草稿那套照旧 ✓）。
   */
  autoSyncDocument(doc: DocumentRecord): Promise<'ok' | 'failed'>;
  /** 入口：Ctrl+S，桌面端写回、网页端立即落盘（§6.3、§8.2） */
  shortcutSave(): Promise<void>;
  /** 步骤：写回这一份，关闭标签那条流程也用，没有同步目标返回 undefined。 */
  writeBackDocument(
    doc: DocumentRecord,
  ): Promise<Awaited<ReturnType<WriteBackServices['syncer']['save']>>['writeBack'] | undefined>;
}

export function createWriteBackCommands(deps: WriteBackCommandDeps): WriteBackCommands {
  const {sessions, supportsDiskWriteBack, drafts, contexts, sourceBytes, runFlow, results} = deps,
    {syncer, saver, saveTo} = deps.services;

  /** 按 id 重读那一份：已经不在工作台里，undefined。 */
  const openDocument = (id: string | undefined) =>
    id !== undefined && sessions.documentIds.includes(id) ? sessions.read(id).document : undefined;

  const writeBackDocument: WriteBackCommands['writeBackDocument'] = async (doc) => {
    const context = contexts.read(doc.id);
    // 没有同步目标：入口已经灰掉，走不到这一步（§8.2）
    if (context === undefined) return undefined;
    let bytes: Uint8Array;
    try {
      // 待写字节随源格式而异：冻结的那一份（§6.1）
      bytes = await sourceBytes.bytesFor(doc, context.file.sourceFormat);
    } catch (error) {
      await results.failure({category: 'save-failed', detail: String(error), cause: error});
      return undefined;
    }
    const outcome = await syncer.save({document: doc, bytes});
    // 写回失败：报保存文件错误，草稿不动，状态区那一行说现在是什么状态（§9）
    if (outcome.writeBack.kind === 'failed')
      await results.failure({
        category: 'save-failed',
        detail: String(outcome.writeBack.error),
        cause: outcome.writeBack.error,
      });
    // 反馈说"刚才那一次"：常驻行说"现在是什么状态"，不重复（§6.1）
    const feedback = syncFeedback(outcome);
    if (feedback)
      results.notice({
        tone: SYNC_FEEDBACK_TONES[feedback.kind],
        message: SYNC_FEEDBACK_TEXTS[feedback.kind],
      });
    return outcome.writeBack;
  };

  /** 写到新目标（§8.2），关联为空时那一次保存，写成功即建立关联，草稿一个字不动。 */
  const saveToNewTarget = async (doc: DocumentRecord) => {
    // 没有绑定：载荷类型按 Markdown 算，那是应用里新建的那一份。
    const suggestion = exportFile(doc.meta.title || doc.id, 'markdown');
    let bytes: Uint8Array;
    try {
      bytes = await sourceBytes.bytesFor(doc, 'markdown');
    } catch (error) {
      await results.failure({category: 'save-failed', detail: String(error), cause: error});
      return;
    }
    const result = await saveTo.saveTo({document: doc, bytes, suggestedName: suggestion.name});
    // 取消不是失败：一句告知（§9）；写出去但读没有确认，关联不成立（§8.5）
    if (result.kind === 'cancelled')
      results.notice({tone: 'info', message: SAVE_TO_TEXTS.cancelled});
    else if (result.kind === 'already-bound')
      results.notice({tone: 'warning', message: SAVE_TO_TEXTS.alreadyBound});
    else if (result.kind === 'unconfirmed')
      results.notice({tone: 'warning', message: SAVE_TO_TEXTS.unconfirmed});
    else if (result.kind === 'failed')
      await results.failure({
        category: 'save-failed',
        detail: String(result.error),
        cause: result.error,
      });
    else results.notice({tone: 'success', message: SAVE_TO_TEXTS.saved});
  };

  /**
   * **自动同步的那一发** ✓：与手动写回同一条 `syncer.save` ✓ ⇒⇒ 守卫、冲突、簿记一字不差 ✓；
   * 差别只有反馈的音量 ✓（成功不说话 ✓，失败只回答案 ✓）。
   */
  const autoSyncDocument: WriteBackCommands['autoSyncDocument'] = async (doc) => {
    const context = contexts.read(doc.id);
    // 没有同步目标：自动同步不适用（排程器也不会为它排程 ✓）
    if (context === undefined) return 'ok';
    let bytes: Uint8Array;
    try {
      bytes = await sourceBytes.bytesFor(doc, context.file.sourceFormat);
    } catch {
      // 编不出字节：静默失败 ✓ ⇒⇒ 状态台那一行会亮 ✓（连败去重由调用方管 ✓）。
      return 'failed';
    }
    const outcome = await syncer.save({document: doc, bytes});
    // 'cancelled' 是冲突对话框里用户选了保留 ⇒⇒ 不是失败 ✓ ⇒⇒ 守卫已在那一刻兜底 ✓。
    return outcome.writeBack.kind === 'failed' ? 'failed' : 'ok';
  };

  const writeBack: WriteBackCommands['writeBack'] = async () => {
    const id = sessions.activeDocumentId;
    if (id === undefined) return;
    await runFlow('写回', async () => {
      const doc = openDocument(id);
      if (!doc) return;
      // 去抖里那一次不等了：写回那一步会落。
      drafts.drop(doc.id);
      // 关联为空：这一次是"写到新目标"（§8.2）
      if (contexts.read(doc.id) === undefined) await saveToNewTarget(doc);
      else await writeBackDocument(doc);
    });
  };

  /** 另存为（§6.2），产生另一个文档，旧文档不受影响。 */
  const saveAs: WriteBackCommands['saveAs'] = async () => {
    const id = sessions.activeDocumentId;
    if (id === undefined) return;
    await runFlow('另存为', async () => {
      const doc = openDocument(id);
      if (!doc) return;
      await drafts.flush(doc);
      // 载荷类型随这份文档：建议的文件名复用导出契约（§6.2）
      const format = contexts.read(doc.id)?.file.sourceFormat ?? 'markdown';
      const suggestion = exportFile(doc.meta.title || doc.id, format);
      let bytes: Uint8Array;
      try {
        bytes = await sourceBytes.bytesFor(doc, format);
      } catch (error) {
        await results.failure({category: 'save-failed', detail: String(error), cause: error});
        return;
      }
      const result = await saver.saveAs({document: doc, bytes, suggestedName: suggestion.name});
      if (result.kind === 'cancelled')
        results.notice({tone: 'info', message: SAVE_AS_TEXTS.cancelled});
      else if (result.kind === 'already-bound')
        results.notice({tone: 'warning', message: SAVE_AS_TEXTS.alreadyBound});
      else if (result.kind === 'unconfirmed')
        results.notice({tone: 'warning', message: SAVE_AS_TEXTS.unconfirmed});
      else if (result.kind === 'failed')
        await results.failure({
          category: 'save-failed',
          detail: String(result.error),
          cause: result.error,
        });
      else {
        // 成功：新文档初始即已同步，切过去（§6.2）
        deps.openIntoWorkbench(result.document);
        // **草稿模式里另存** ✓：草稿已落进新文件 ✓ ⇒⇒ 原文档沙盒作废、回退磁盘基线 ✓；
        // 非草稿模式那一次收尾什么都不做 ✓ ⇒⇒ "旧文档一个字不动"照旧成立 ✓。
        await deps.exitDraftSandbox(id);
        results.notice({tone: 'success', message: SAVE_AS_TEXTS.saved});
      }
    });
  };

  const shortcutSave: WriteBackCommands['shortcutSave'] = async () => {
    // 支持写回的宿主：与按钮完全相同的动作（§6.3），能力在按下时读取（`INV-WB-20`）
    if (supportsDiskWriteBack()) {
      await writeBack();
      return;
    }
    const id = sessions.activeDocumentId;
    if (id === undefined) return;
    // 无本地写回能力：立即落盘（§8.2）
    await runFlow('保存', async () => {
      const doc = openDocument(id);
      if (doc) await drafts.flush(doc);
    });
  };

  return {writeBack, saveAs, shortcutSave, writeBackDocument, autoSyncDocument};
}

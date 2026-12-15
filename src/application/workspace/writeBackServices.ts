import type {DocumentRecord, SourceFormat} from '@marklflow/engine/src/model/document';
import type {DiskPorts} from './diskPorts';
import type {DocumentFileContexts} from './documentFileContext';
import {DocumentSaveAs} from './documentSaveAs';
import {DocumentSaveTo} from './documentSaveTo';
import {DocumentSyncer, type DocumentSyncPorts} from './documentSyncer';
import type {SourceBytes} from './sourceBytes';

/**
 * **写回族的装配** ✓ ⇒⇒ 同步、另存为、写到新目标一次建好 ⇒⇒⇒④
 *
 * **它是什么** ⇒⇒ **协作对象的实例** ⇒⇒ 不是状态 ⇒⇒ 不进容器 ⇒⇒⇒④
 *
 * **为什么在这层** ⇒⇒ 装配函数住在它装配的规则旁边 ⇒⇒⇒④（工作台模型 §13.4 ✓）
 *
 * **运行环境调用时读** ⇒⇒ `desktop` 在 U12 之前还是 App 的状态 ⇒⇒⇒④
 * ⇒⇒ **所以端口是一个读取函数** ⇒⇒ 不是一份快照 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §13.4 ⇒⇒⇒④
 */

/** **写回族的端口** ✓ ⇒⇒⇒④ */
export interface WriteBackPorts {
  /** **文件上下文** ✓ ⇒⇒ 绑定与状态都在那儿 ⇒⇒⇒④ */
  readonly contexts: DocumentFileContexts;
  /**
   * **当下的运行环境** ✓ ⇒⇒ **调用时读** ⇒⇒⇒④
   *
   * **为什么不是一份快照** ⇒⇒ `desktop` 启动后才测得 ⇒⇒⇒④
   */
  readonly diskPorts: () => DiskPorts;
  /** **冲突那一次提问** ✓ ⇒⇒ 三个选择 ⇒⇒⇒④ */
  readonly decide: DocumentSyncPorts['decide'];
  /** **门没过时问一次** ✓ ⇒⇒ 只答是/否 ⇒⇒⇒④ */
  readonly askGate: DocumentSyncPorts['askGate'];
  /** **跨目录问一句** ✓ ⇒⇒⇒④ */
  readonly confirmCrossDirectory: () => Promise<boolean>;
  /**
   * **拉入草稿** ✓ ⇒⇒ **稳定操作** ⇒⇒⇒④
   *
   * **为什么不是 ref** ⇒⇒ 它不追渲染里的值 ⇒⇒⇒④（§13.4 ✓）
   */
  readonly applyPulled: (documentId: string, markdown: string) => number;
  /** **待写字节从哪来** ✓ ⇒⇒ 按源格式而异 ⇒⇒⇒④ */
  readonly sourceBytes: Pick<SourceBytes, 'bytesFor'>;
  /** **建一份新文档** ✓ ⇒⇒⇒④ */
  readonly createDocument: (title: string) => DocumentRecord;
  /** **把它存下去** ✓ ⇒⇒⇒④ */
  readonly saveDocument: (doc: DocumentRecord) => Promise<void>;
  /** **当下是哪一份文档** ✓ ⇒⇒ 选目标时要知道拿哪一份比 ⇒⇒⇒④ */
  readonly currentDocumentId: () => string | undefined;
  /** **建议的文件名** ✓ ⇒⇒ 复用导出契约 ⇒⇒⇒④ */
  readonly suggestName: (title: string, format: SourceFormat) => string;
}

/** **写回族的那三个** ✓ ⇒⇒⇒④ */
export interface WriteBackServices {
  readonly syncer: DocumentSyncer;
  readonly saver: DocumentSaveAs;
  readonly saveTo: DocumentSaveTo;
}

/**
 * **装一次** ✓ ⇒⇒ 三个协作对象 ⇒⇒⇒④
 *
 * **端口是稳的** ⇒⇒ 端口闭包里的东西在**调用时**读 ⇒⇒⇒④
 */
export function createWriteBackServices(ports: WriteBackPorts): WriteBackServices {
  /**
   * **选一个新目标** ✓ ⇒⇒ **两条流程共用它** ✓ ⇒⇒ 规则只有一处 ⇒⇒⇒④
   *
   * **用户说不 ⇒⇒ 当没有目标** ✓ ⇒⇒ 不写、不建立关联 ⇒⇒⇒④
   */
  const selectSaveTarget = async (suggestedName: string) => {
    const target = await ports.diskPorts().saveAs.selectTarget(suggestedName);
    if (target === undefined) return undefined;
    const source = ports.contexts.read(ports.currentDocumentId() ?? '')?.file.handle;
    // **没有原文件 ⇒⇒ 谈不上跨目录** ✓ ⇒⇒ 不问 ✓。
    if (source === undefined) return target;
    // **同目录由原生侧答** ✓ ⇒⇒ 路径不出原生侧 ✓（§3.4 ✓）。
    if (await ports.diskPorts().sameDirectory(source, target.handle)) return target;
    if (await ports.confirmCrossDirectory()) return target;
    // **不要了 ⇒⇒ 放掉这次的授权** ✓ ⇒⇒ 原生侧不留无主的凭据 ✓（§5.1 ✓）。
    await ports
      .diskPorts()
      .saveAs.releaseHandle(target.handle)
      .catch(() => {});
    return undefined;
  };

  /** **写到新目标** ✓ ⇒⇒ 关联为空时那一次保存 ✓ ⇒⇒⇒④ */
  const saveTo = new DocumentSaveTo(ports.contexts, {
    selectTarget: selectSaveTarget,
    write: (handle, bytes) => ports.diskPorts().saveAs.write(handle, bytes),
    releaseHandle: (handle) => ports.diskPorts().saveAs.releaseHandle(handle),
    targetPresent: (handle) => ports.diskPorts().saveAs.targetPresent(handle),
  });

  /** **另存为** ✓ ⇒⇒ 产生另一个文档 ✓ ⇒⇒⇒④ */
  const saver = new DocumentSaveAs(ports.contexts, {
    selectTarget: selectSaveTarget,
    write: (handle, bytes) => ports.diskPorts().saveAs.write(handle, bytes),
    releaseHandle: (handle) => ports.diskPorts().saveAs.releaseHandle(handle),
    targetPresent: (handle) => ports.diskPorts().saveAs.targetPresent(handle),
    createDocument: async (source) => {
      const created = ports.createDocument(source.meta.title || source.id);
      await ports.saveDocument(created);
      // **行尾那一款也带过去** ✓ ⇒⇒ 另存出来的那份与原来一样 ✓ ⇒⇒⇒④
      return {
        ...created,
        markdown: source.markdown,
        ...(source.lineEnding === undefined ? {} : {lineEnding: source.lineEnding}),
      };
    },
  });

  /** **同步** ✓ ⇒⇒ 写回、冲突、拉入都在它那儿 ⇒⇒⇒④ */
  const syncer = new DocumentSyncer(ports.contexts, {
    detect: (handle) => ports.diskPorts().sync.detect(handle),
    targetPresent: (handle) => ports.diskPorts().sync.targetPresent(handle),
    write: (handle, bytes, intent) => ports.diskPorts().sync.write(handle, bytes, intent),
    read: (handle, format) => ports.diskPorts().sync.read(handle, format),
    decide: ports.decide,
    applyPulled: async (documentId, markdown) => ports.applyPulled(documentId, markdown),
    askGate: ports.askGate,
    /**
     * **换目标** ✓ ⇒⇒ 宿主把这一份写到新目标 ✓ ⇒⇒ 那边再过一次门 ✓ ⇒⇒⇒④
     */
    saveElsewhere: async ({document: doc, bytes}) => {
      const format = ports.contexts.read(doc.id)?.file.sourceFormat ?? 'markdown';
      const suggestion = ports.suggestName(doc.meta.title || doc.id, format);
      const result = await saveTo.saveTo({
        document: doc,
        bytes,
        suggestedName: suggestion,
      });
      if (result.kind === 'saved') return {kind: 'written', revision: result.revision};
      // **用户取消 ⇒⇒ 那边没成** ✓ ⇒⇒ **不是失败** ✓ ⇒⇒ 两边都不动 ✓。
      if (result.kind === 'cancelled') return {kind: 'cancelled'};
      return {kind: 'failed', error: new Error('换到新目标也没写成')};
    },
  });

  return {syncer, saver, saveTo};
}

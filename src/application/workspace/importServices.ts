import type {DocumentRecord} from '../../core/model/document';
import type {DocumentFileContexts, FileReference} from './documentFileContext';
import {DocumentOpener} from './documentOpen';
import type {BoundSelection, ImportFile, OpenResult} from './sourceImport';
import type {TargetStatus} from './targetStatus';

/**
 * **导入那几个协作对象的一次装配** ✓ ⇒⇒ 普通函数 ⇒⇒ 不进容器 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §12.2 ⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 装配**不是状态** ⇒⇒ 建一次就够 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **端口必须稳** ⇒⇒ 端口闭包里的东西要在**调用时**读 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ ⇒⇒ 库与会话都能在调用时读到 ⇒⇒ ⇒④
 *
 * **为什么平台差异是端口** ⇒⇒ 网页端与本机端各一套导入器 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 差别落在**实现**上 ⇒⇒ 装配这一层不关心 ⇒⇒ ⇒④
 */

/** **装配要的端口** ✓ ⇒⇒ ⇒④ */
export interface ImportServicePorts<F extends ImportFile> {
  /** **文件上下文** ⇒⇒ 绑定归它 ⇒⇒ ⇒④ */
  readonly contexts: DocumentFileContexts;
  /**
   * **打开一份文档** ✓ ⇒⇒ **稳的** ⇒⇒ 装配时收下、调用时用 ⇒⇒ ⇒④
   */
  readonly open: (doc: DocumentRecord) => Promise<OpenResult>;
  /** **这一份的引用** ⇒⇒ ⇒④ */
  readonly reference: (file: F) => FileReference;
  /** **它绑在哪个文档上** ⇒⇒ ⇒④ */
  readonly boundDocument: (reference: string) => string | undefined;
  /** **那个目标现在是什么状态** ⇒⇒ ⇒④ */
  readonly detect: (handle: string) => Promise<TargetStatus>;
  /** **放掉这一次的句柄** ⇒⇒ ⇒④ */
  readonly releaseHandle: (handle: string) => Promise<void>;
}

/** **两个导入器怎么造** ✓ ⇒⇒ 平台差异 ⇒⇒ 端口给 ⇒⇒ ⇒④ */
export interface ImportServiceFactories<F extends ImportFile, W, N> {
  /** **网页端那一个** ⇒⇒ ⇒④ */
  readonly web: (open: (doc: DocumentRecord) => Promise<OpenResult>) => W;
  /** **本机端那一个** ⇒⇒ ⇒④ */
  readonly native: (ports: {
    readonly boundSelection: (file: F) => Promise<BoundSelection | undefined>;
    readonly open: (doc: DocumentRecord, file: F) => Promise<OpenResult>;
  }) => N;
}

/** **装配出来的那几个** ✓ ⇒⇒ ⇒④ */
export interface ImportServices<F extends ImportFile, W, N> {
  /** **网页端那一个** ⇒⇒ ⇒④ */
  readonly web: W;
  /** **本机端那一个** ⇒⇒ ⇒④ */
  readonly native: N;
  /** **打开与绑定那一个** ⇒⇒ 本机端导入器靠它 ⇒⇒ ⇒④ */
  readonly nativeOpener: DocumentOpener<F>;
}

/**
 * **一次装配** ✓ ⇒⇒ ⇒④
 *
 * **打开与绑定是同一件事** ⇒⇒ ⇒④（§4.3 ✓）
 * ⇒⇒ ⇒⇒ **本机端导入器与那个打开器是一对** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ ⇒⇒ 绑定已在那份上 ⇒⇒ 导入器就知道该聚焦哪一份 ⇒⇒ ⇒④
 */
export function createImportServices<F extends ImportFile, W, N>(
  ports: ImportServicePorts<F>,
  factories: ImportServiceFactories<F, W, N>,
): ImportServices<F, W, N> {
  const nativeOpener = new DocumentOpener<F>(ports.contexts, {
    open: (doc) => ports.open(doc),
    reference: ports.reference,
    boundDocument: ports.boundDocument,
    detect: ports.detect,
    releaseHandle: ports.releaseHandle,
  });
  return {
    web: factories.web((doc) => ports.open(doc)),
    native: factories.native({
      boundSelection: (file) => nativeOpener.bound(file),
      open: (doc, file) => nativeOpener.open(doc, file),
    }),
    nativeOpener,
  };
}

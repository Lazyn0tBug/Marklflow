/**
 * **文档存储编排（宿主侧）** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) §6.1 ✓）。
 *
 * **模型**：IndexedDB 仓库（`documentRepository` ✓）是平台机制 ✓ ⇒⇒ 编排
 * （首开初始化、落盘时间戳、删除、恢复列表）留在宿主侧 ✓；
 * **纯编码**（新建文档模板、源载荷编解码）在引擎（`engine/src/storage/storage` ✓）
 * ⇒⇒ 这里只做"仓库 × 引擎纯编码"的粘合 ✓，不再经引擎绕行平台 ✓。
 * **不归它管** ✓：载荷编解码（引擎 ✓）、恢复记录的结构（`recoveryEncoding` ✓）。
 */
import {webDocumentRepository, recoveryJson} from './documentRepository';
import {takeStartupRead} from './startupRead';
import {createInitialDocument} from '@marklflow/engine';
import type {DocumentRecord} from '@marklflow/engine/model';

export {recoveryJson};

export async function loadDocuments() {
  // 启动那一次拿主入口提早开始的那次读 ✓（《启动与加载》§4）⇒⇒ 之后照常读 ✓。
  const loaded = await (takeStartupRead() ?? webDocumentRepository.load());
  if (loaded.canInitialize) {
    const doc = createInitialDocument();
    await saveDocument(doc);
    return {...loaded, documents: [doc]};
  }
  return loaded;
}
export async function getAllDocuments(): Promise<DocumentRecord[]> {
  return (await loadDocuments()).documents;
}
export async function saveDocument(doc: DocumentRecord): Promise<void> {
  await webDocumentRepository.save({
    ...doc,
    meta: {...doc.meta, updatedAt: new Date().toISOString()},
  });
}
export async function deleteDocument(id: string): Promise<void> {
  await webDocumentRepository.delete(id);
}
export function getStorageRecoveries() {
  return webDocumentRepository.recoveries();
}

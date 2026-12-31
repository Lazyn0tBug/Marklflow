/**
 * **文档存储 Web 适配** ✓ ⇒⇒
 *
 * 编排逻辑（首开初始化、落盘时间戳、恢复清单序列化）已上提至纯应用层
 * `src/application/workspace/documentStorePort.ts`；本模块仅将 Web 侧 IndexedDB/localStorage
 * 仓库（`webDocumentRepository`）与启动预读槽（`takeStartupRead`）装配成 `DocumentStorePort` ✓。
 */
import {createInitialDocument} from '@marklflow/engine';
import type {DocumentDeleteOptions, DocumentRecord} from '@marklflow/engine/model';
import {
  createDocumentStore,
  type DocumentStorePort,
} from '../../application/workspace/documentStorePort';
import {recoveryJson, webDocumentRepository} from './documentRepository';
import {takeStartupRead} from './startupRead';

export {recoveryJson};

export const webDocumentStore: DocumentStorePort = createDocumentStore(webDocumentRepository, {
  createInitial: createInitialDocument,
  takeStartupRead,
});

export async function loadDocuments() {
  return webDocumentStore.loadDocuments();
}
export async function getAllDocuments(): Promise<DocumentRecord[]> {
  return webDocumentStore.getAllDocuments();
}
export async function saveDocument(doc: DocumentRecord): Promise<void> {
  return webDocumentStore.saveDocument(doc);
}
export async function deleteDocument(id: string, options?: DocumentDeleteOptions): Promise<void> {
  return webDocumentStore.deleteDocument(id, options);
}
export function getStorageRecoveries() {
  return webDocumentStore.getStorageRecoveries();
}
export function clearStorageRecoveries(): Promise<void> {
  return webDocumentStore.clearStorageRecoveries();
}

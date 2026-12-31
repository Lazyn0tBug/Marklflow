import type {DocumentStorePort} from '../application/workspace/documentStorePort';
import {isDesktopRuntime} from './tauri/runtime';
import {hasNativeWorkspaceBootstrap, nativeDocumentStore} from './tauri/workspaceStore';
import {recoveryJson, webDocumentStore} from './web/documentStore';

/**
 * **共享平台层的文档存储入口** ✓ ⇒⇒
 *
 * - 桌面端（Tauri）：由原生工作区存储 `nativeDocumentStore`（`<app_local_data_dir>/workspace/`）承接，
 *   并在首次升级时幂等导入旧 WebView IndexedDB / `localStorage` 存量；
 * - Web 端：保持 `webDocumentStore`（IndexedDB / `localStorage` + `takeStartupRead` 预热）不变 ✓。
 */

export type {DocumentStorePort};
export {recoveryJson};

async function resolveDocumentStore(): Promise<DocumentStorePort> {
  if (hasNativeWorkspaceBootstrap()) return nativeDocumentStore;
  return (await isDesktopRuntime()) ? nativeDocumentStore : webDocumentStore;
}

export const defaultDocumentStore: DocumentStorePort = {
  loadDocuments: async () => (await resolveDocumentStore()).loadDocuments(),
  getAllDocuments: async () => (await resolveDocumentStore()).getAllDocuments(),
  saveDocument: async (doc) => (await resolveDocumentStore()).saveDocument(doc),
  deleteDocument: async (id, options) => (await resolveDocumentStore()).deleteDocument(id, options),
  getStorageRecoveries: async () => (await resolveDocumentStore()).getStorageRecoveries(),
  clearStorageRecoveries: async () => (await resolveDocumentStore()).clearStorageRecoveries(),
  serializeRecoveries: (payload) => recoveryJson(payload),
};

import type {DocumentStorePort} from '../application/workspace/documentStorePort';
import {recoveryJson, webDocumentStore} from './web/documentStore';

/**
 * **共享平台层的文档存储入口** ✓ ⇒⇒
 *
 * 当前默认后端为 Web 侧 IndexedDB/localStorage 仓库（`webDocumentStore`），
 * 为桌面端后续存储后端决策（架构设计 §8）预留单一替换落点 ✓。
 */

export type {DocumentStorePort};
export {recoveryJson};

export const defaultDocumentStore: DocumentStorePort = webDocumentStore;

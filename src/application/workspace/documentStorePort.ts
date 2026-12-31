import {
  assertDocumentWrite,
  documentSchema,
  recoveryJson,
  type DocumentDeleteOptions,
  type DocumentLoadResult,
  type DocumentRecord,
  type DocumentRepository,
  type RecoveryEntry,
} from '@marklflow/engine/model';

/**
 * **文档持久化应用端口与纯编排** ✓ ⇒⇒
 *
 * **模型**：把"首开初始化、落盘时间戳、删除、恢复清单、恢复备份序列化"收敛为平台无关的
 * `DocumentStorePort`；底层存储机制（Web IndexedDB/localStorage、未来原生 SQLite/FS）
 * 仅需实现 `DocumentRepository` 或整个 `DocumentStorePort` ✓。
 * **边界**：纯层且 WebWorker 安全（只依赖 `@marklflow/engine/model`），不引 React、不碰 DOM、不依赖平台实现 ✓。
 */

export interface DocumentStorePort {
  loadDocuments(): Promise<DocumentLoadResult>;
  getAllDocuments(): Promise<DocumentRecord[]>;
  saveDocument(doc: DocumentRecord): Promise<void>;
  deleteDocument(id: string, options?: DocumentDeleteOptions): Promise<void>;
  getStorageRecoveries(): Promise<RecoveryEntry[]>;
  clearStorageRecoveries(): Promise<void>;
  serializeRecoveries(payload: unknown): string;
}

export interface DocumentStoreOptions {
  /** 空库允许初始化时用于创建首个默认文档的工厂。 */
  createInitial: () => DocumentRecord;
  /** 启动阶段提早发起的一次性读库结果（如主入口预热）；存在时仅由首次 `loadDocuments` 消费。 */
  takeStartupRead?: () => Promise<DocumentLoadResult> | undefined;
  /** 落盘时间戳生成器（可注入以便测试与确定性回放）。 */
  now?: () => string;
}

/** 将任意 `DocumentRepository` 装配为完整的 `DocumentStorePort`。 */
export function createDocumentStore(
  repository: DocumentRepository,
  options: DocumentStoreOptions,
): DocumentStorePort {
  const now = options.now ?? (() => new Date().toISOString());

  const saveDocument = async (doc: DocumentRecord): Promise<void> => {
    await repository.save({
      ...doc,
      meta: {...doc.meta, updatedAt: now()},
    });
  };

  const loadDocuments = async (): Promise<DocumentLoadResult> => {
    const loaded = await (options.takeStartupRead?.() ?? repository.load());
    if (loaded.canInitialize) {
      const doc = options.createInitial();
      const stamped: DocumentRecord = {
        ...doc,
        meta: {...doc.meta, updatedAt: now()},
      };
      await repository.save(stamped);
      return {...loaded, documents: [stamped]};
    }
    return loaded;
  };

  return {
    loadDocuments,
    getAllDocuments: async () => (await loadDocuments()).documents,
    saveDocument,
    deleteDocument: (id, options) => repository.delete(id, options),
    getStorageRecoveries: () => repository.recoveries(),
    clearStorageRecoveries: () => repository.clearRecoveries(),
    serializeRecoveries: (payload) => recoveryJson(payload),
  };
}

/**
 * **纯内存文档仓储桩** ✓：供无浏览器环境的单测与契约验证使用，
 * 同样遵守 `documentSchema` 校验与 `assertDocumentWrite` 修订单调约束。
 */
export function createMemoryDocumentRepository(
  initial: readonly DocumentRecord[] = [],
  initialRecoveries: readonly RecoveryEntry[] = [],
): DocumentRepository {
  const records = new Map<string, DocumentRecord>();
  for (const item of initial) {
    const parsed = documentSchema.parse(item);
    records.set(parsed.id, parsed);
  }
  const recoveries = [...initialRecoveries];

  return {
    async load(): Promise<DocumentLoadResult> {
      const documents = [...records.values()];
      return {
        documents,
        canInitialize: documents.length === 0,
        warnings: [],
      };
    },
    async save(doc: DocumentRecord): Promise<void> {
      const parsed = documentSchema.parse(doc);
      assertDocumentWrite(records.get(parsed.id), parsed);
      records.set(parsed.id, parsed);
    },
    async delete(id: string): Promise<void> {
      records.delete(id);
    },
    async recoveries(): Promise<RecoveryEntry[]> {
      return [...recoveries];
    },
    async clearRecoveries(): Promise<void> {
      recoveries.length = 0;
    },
  };
}

/** 构造纯内存 `DocumentStorePort`，便于在脱离 IndexedDB/localStorage 的环境下测试工作台。 */
export function createMemoryDocumentStore(
  initial: readonly DocumentRecord[],
  options: DocumentStoreOptions & {recoveries?: readonly RecoveryEntry[]},
): DocumentStorePort {
  const repository = createMemoryDocumentRepository(initial, options.recoveries);
  return createDocumentStore(repository, options);
}

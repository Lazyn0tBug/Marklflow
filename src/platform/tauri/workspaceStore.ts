import {z} from 'zod';
import {createInitialDocument} from '@marklflow/engine';
import {
  assertDocumentWrite,
  documentSchema,
  recoverySchema,
  type DocumentLoadResult,
  type DocumentRecord,
  type DocumentRepository,
  type RecoveryEntry,
} from '@marklflow/engine/model';
import {
  parseWorkbenchPreferences,
  serializeWorkbenchPreferences,
  type ContentMaxWidth,
  type EditorThemePreference,
  type PreferencesPort,
  type ThemePreference,
  type TypographyPreferences,
  type WorkbenchPreferencesSnapshot,
} from '@/src/application/workbench/preferencesPort';
import {
  parseWorkspaceSession,
  serializeWorkspaceSession,
  type WorkspaceSessionPort,
  type WorkspaceSessionSnapshot,
} from '@/src/application/workbench/sessionPort';
import {
  createDocumentStore,
  type DocumentStorePort,
} from '@/src/application/workspace/documentStorePort';
import {createRenderNonce} from '../crypto';
import {FileFailure} from '../fileFailure';
import {webDocumentRepository} from '../web/documentRepository';
import {
  LEGACY_EDITOR_PREFERENCES_KEY,
  LEGACY_SPLIT_PREFERENCES_KEY,
  LEGACY_SPLIT_RATIO_KEY,
  LEGACY_THEME_PREFERENCES_KEY,
  WORKBENCH_PREFERENCES_KEY,
  webWorkbenchPreferencesPort,
} from '../web/workbenchPreferences';
import {WORKSPACE_SESSION_KEY, webWorkspaceSessionPort} from '../web/workspaceSession';
import {tauriMessagePort} from './messages';

/**
 * **Tauri 桌面端原生工作区存储适配** ✓ ⇒⇒
 *
 * 将桌面端的文档库、损坏恢复槽、偏好快照与工作区会话统一接入原生
 * `<app_local_data_dir>/workspace/`（见 `docs/specs/data-and-storage.md` §3.1、§4.5）：
 * - 启动建窗时通过 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__` 首帧同步读取偏好与会话，零闪烁；
 * - 首次启动若原生目录尚未完成迁移（`migrated === false`），幂等从旧 WebView IndexedDB /
 *   `localStorage` 迁移存量文档、恢复槽、偏好与会话，且不覆盖原生侧已有文档；
 * - 删除文档通过单一受保护原生命令 `delete_native_document` 同步移除文档文件与本地文件绑定账本。
 */

/** 原生侧在页面脚本之前挂上的只读引导快照全局名（与 `workspace_store.rs` 的 `PAGE_GLOBAL` 一致）。 */
export const WORKSPACE_BOOTSTRAP_GLOBAL = '__MARKFLOW_WORKSPACE_BOOTSTRAP__';

const workspaceBootstrapSchema = z
  .object({
    preferences: z.string().nullable(),
    session: z.string().nullable(),
  })
  .strict();

export type WorkspaceBootstrapSnapshot = z.infer<typeof workspaceBootstrapSchema>;

const nativeFailureSchema = z
  .object({code: z.string().min(1), limitBytes: z.number().int().nonnegative().optional()})
  .strict();

const nativeWorkspaceLoadSchema = z
  .object({
    documents: z.array(z.unknown()),
    migrated: z.boolean(),
    warnings: z.array(z.string()),
  })
  .strict();

export type NativeWorkspaceLoadPayload = z.infer<typeof nativeWorkspaceLoadSchema>;

export interface ImportNativeWorkspacePayload {
  documents: DocumentRecord[];
  recoveries: RecoveryEntry[];
  preferencesJson: string | null;
  sessionJson: string | null;
}

export interface NativeWorkspaceBridge {
  loadWorkspace(): Promise<NativeWorkspaceLoadPayload>;
  saveDocument(document: DocumentRecord): Promise<void>;
  deleteDocument(documentId: string): Promise<void>;
  listRecoveries(): Promise<unknown[]>;
  clearRecoveries(): Promise<void>;
  importWorkspace(payload: ImportNativeWorkspacePayload): Promise<boolean>;
  writeKv(key: 'preferences' | 'session', valueJson: string): Promise<void>;
}

/** 同步读取原生启动脚本注入的首帧工作区引导快照；纯 Web 环境返回 `undefined`。 */
export function readWorkspaceBootstrap(): WorkspaceBootstrapSnapshot | undefined {
  const parsed = workspaceBootstrapSchema.safeParse(
    Reflect.get(globalThis, WORKSPACE_BOOTSTRAP_GLOBAL),
  );
  return parsed.success ? parsed.data : undefined;
}

/** 判断当前主文档是否由桌面原生壳注入了工作区引导快照（用于同步切换桌面端存储端口）。 */
export function hasNativeWorkspaceBootstrap(): boolean {
  return readWorkspaceBootstrap() !== undefined;
}

async function callNativeWorkspace<T>(
  command: string,
  args: Record<string, unknown> | undefined,
  decode: (value: unknown) => T,
): Promise<T> {
  const native = await import('@tauri-apps/api/core');
  if (!native.isTauri()) throw new Error('原生工作区存储仅在桌面应用中可用');
  let callId: string | undefined;
  try {
    callId = createRenderNonce();
  } catch {
    /* Correlation ID is diagnostic only. */
  }
  const port = tauriMessagePort;
  const started = port
    .event({kind: 'call_started', command, ...(callId === undefined ? {} : {callId})})
    .catch(() => {});
  let result = 'error';
  try {
    const value = decode(
      await native.invoke(command, {...args, ...(callId === undefined ? {} : {callId})}),
    );
    result = 'ok';
    return value;
  } catch (error) {
    const failure = nativeFailureSchema.safeParse(error);
    if (failure.success) {
      if (failure.data.code === 'native-source-denied') result = 'denied';
      throw new FileFailure(failure.data.code, {limitBytes: failure.data.limitBytes});
    }
    throw error;
  } finally {
    void started
      .then(() =>
        port.event({
          kind: 'call_finished',
          command,
          result,
          ...(callId === undefined ? {} : {callId}),
        }),
      )
      .catch(() => {});
  }
}

export const tauriWorkspaceBridge: NativeWorkspaceBridge = {
  loadWorkspace: () =>
    callNativeWorkspace('load_native_workspace', undefined, (value) =>
      nativeWorkspaceLoadSchema.parse(value),
    ),
  saveDocument: async (document) => {
    await callNativeWorkspace('save_native_document', {document}, () => undefined);
  },
  deleteDocument: async (documentId) => {
    await callNativeWorkspace('delete_native_document', {documentId}, () => undefined);
  },
  listRecoveries: () =>
    callNativeWorkspace('list_native_recoveries', undefined, (value) =>
      z.array(z.unknown()).parse(value),
    ),
  clearRecoveries: async () => {
    await callNativeWorkspace('clear_native_recoveries', undefined, () => undefined);
  },
  importWorkspace: (payload) =>
    callNativeWorkspace(
      'import_native_workspace',
      {
        documents: payload.documents,
        recoveries: payload.recoveries,
        preferencesJson: payload.preferencesJson,
        sessionJson: payload.sessionJson,
      },
      (value) => z.boolean().parse(value),
    ),
  writeKv: async (key, valueJson) => {
    await callNativeWorkspace('write_native_workspace_kv', {key, valueJson}, () => undefined);
  },
};

function readLegacyPreferencesJson(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const hasAny =
      localStorage.getItem(WORKBENCH_PREFERENCES_KEY) !== null ||
      localStorage.getItem(LEGACY_EDITOR_PREFERENCES_KEY) !== null ||
      localStorage.getItem(LEGACY_SPLIT_PREFERENCES_KEY) !== null ||
      localStorage.getItem(LEGACY_SPLIT_RATIO_KEY) !== null ||
      localStorage.getItem(LEGACY_THEME_PREFERENCES_KEY) !== null;
    if (!hasAny) return null;
    return serializeWorkbenchPreferences(webWorkbenchPreferencesPort.readAll());
  } catch {
    return null;
  }
}

function readLegacySessionJson(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    if (localStorage.getItem(WORKSPACE_SESSION_KEY) === null) return null;
    return serializeWorkspaceSession(webWorkspaceSessionPort.read());
  } catch {
    return null;
  }
}

export interface NativeDocumentRepositoryOptions {
  bridge?: NativeWorkspaceBridge;
  legacyRepository?: DocumentRepository;
  readLegacyPreferences?: () => string | null;
  readLegacySession?: () => string | null;
}

/**
 * 构造基于桌面原生 `<app_local_data_dir>/workspace/` 的 `DocumentRepository`。
 *
 * 首次加载若原生目录尚未落盘迁移标记，将幂等导入旧 WebView IndexedDB / localStorage 存量；
 * 迁移期间旧源不可读不会阻断应用启动。
 */
export function createNativeDocumentRepository(
  options: NativeDocumentRepositoryOptions = {},
): DocumentRepository {
  const bridge = options.bridge ?? tauriWorkspaceBridge;
  const legacyRepository = options.legacyRepository ?? webDocumentRepository;
  const readLegacyPreferences = options.readLegacyPreferences ?? readLegacyPreferencesJson;
  const readLegacySession = options.readLegacySession ?? readLegacySessionJson;

  const known = new Map<string, DocumentRecord>();
  let migrationInFlight: Promise<void> | undefined;

  async function runFirstRunMigration(): Promise<void> {
    if (!migrationInFlight) {
      migrationInFlight = (async () => {
        let legacyDocs: DocumentRecord[] = [];
        let legacyRecoveries: RecoveryEntry[] = [];
        try {
          const loaded = await legacyRepository.load();
          legacyDocs = loaded.documents;
        } catch {
          /* Legacy WebView storage may be empty or restricted; continue safely. */
        }
        try {
          legacyRecoveries = await legacyRepository.recoveries();
        } catch {
          /* Best-effort recovery migration only. */
        }
        await bridge.importWorkspace({
          documents: legacyDocs,
          recoveries: legacyRecoveries,
          preferencesJson: readLegacyPreferences(),
          sessionJson: readLegacySession(),
        });
      })();
    }
    try {
      await migrationInFlight;
    } finally {
      migrationInFlight = undefined;
    }
  }

  return {
    async load(): Promise<DocumentLoadResult> {
      let payload = await bridge.loadWorkspace();
      if (!payload.migrated) {
        await runFirstRunMigration();
        payload = await bridge.loadWorkspace();
      }
      const documents: DocumentRecord[] = [];
      const warnings = [...payload.warnings];
      known.clear();
      for (const raw of payload.documents) {
        const parsed = documentSchema.safeParse(raw);
        if (parsed.success) {
          documents.push(parsed.data);
          known.set(parsed.data.id, parsed.data);
        } else {
          warnings.push('检测到结构不兼容的原生文档记录，已跳过且保留磁盘原件');
        }
      }
      return {
        documents,
        canInitialize: documents.length === 0 && warnings.length === 0,
        warnings,
      };
    },

    async save(doc: DocumentRecord): Promise<void> {
      const parsed = documentSchema.parse(doc);
      assertDocumentWrite(known.get(parsed.id), parsed);
      await bridge.saveDocument(parsed);
      known.set(parsed.id, parsed);
    },

    async delete(id: string): Promise<void> {
      await bridge.deleteDocument(id);
      known.delete(id);
    },

    async recoveries(): Promise<RecoveryEntry[]> {
      const rawEntries = await bridge.listRecoveries();
      const entries: RecoveryEntry[] = [];
      for (const item of rawEntries) {
        const parsed = recoverySchema.safeParse(item);
        if (parsed.success) entries.push(parsed.data);
      }
      return entries;
    },

    async clearRecoveries(): Promise<void> {
      await bridge.clearRecoveries();
    },
  };
}

export const nativeDocumentRepository: DocumentRepository = createNativeDocumentRepository();

export const nativeDocumentStore: DocumentStorePort = createDocumentStore(
  nativeDocumentRepository,
  {
    createInitial: createInitialDocument,
  },
);

export interface DesktopPreferencesPortOptions {
  readBootstrap?: () => WorkspaceBootstrapSnapshot | undefined;
  fallbackPort?: PreferencesPort;
  mirrorSerialized?: (serialized: string) => void;
  writeNativeKv?: (valueJson: string) => Promise<void>;
}

function mirrorPreferencesToLocalStorage(serialized: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WORKBENCH_PREFERENCES_KEY, serialized);
    }
  } catch {
    /* Best-effort localStorage mirror only. */
  }
}

/**
 * 桌面端工作台偏好端口：
 * - 首帧同步读取原生注入的 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__.preferences`（零闪烁）；
 * - 若首次升级尚未写入原生偏好文件，则平滑回退到旧 `localStorage` 偏好；
 * - 写入时同步更新内存缓存与 `localStorage` 镜像，并异步原子落盘至 `<app_local_data_dir>/workspace/preferences.json`。
 */
export function createDesktopPreferencesPort(
  options: DesktopPreferencesPortOptions = {},
): PreferencesPort {
  const readBootstrap = options.readBootstrap ?? readWorkspaceBootstrap;
  const fallbackPort = options.fallbackPort ?? webWorkbenchPreferencesPort;
  const mirrorSerialized = options.mirrorSerialized ?? mirrorPreferencesToLocalStorage;
  const writeNativeKv =
    options.writeNativeKv ??
    ((valueJson: string) => tauriWorkspaceBridge.writeKv('preferences', valueJson));

  let cached: WorkbenchPreferencesSnapshot | undefined;
  let lastBootstrapIdentity: unknown;

  function syncBootstrapIdentity(): WorkspaceBootstrapSnapshot | undefined {
    const rawGlobal = Reflect.get(globalThis, WORKSPACE_BOOTSTRAP_GLOBAL);
    if (rawGlobal !== lastBootstrapIdentity) {
      lastBootstrapIdentity = rawGlobal;
      cached = undefined;
    }
    return readBootstrap();
  }

  function readAll(): WorkbenchPreferencesSnapshot {
    const bootstrap = syncBootstrapIdentity();
    if (cached !== undefined) return cached;
    if (bootstrap?.preferences !== null && bootstrap?.preferences !== undefined) {
      cached = parseWorkbenchPreferences(bootstrap.preferences);
      return cached;
    }
    return fallbackPort.readAll();
  }

  function writePatch(patch: Partial<Omit<WorkbenchPreferencesSnapshot, 'version'>>): void {
    const current = readAll();
    const next: WorkbenchPreferencesSnapshot = {
      version: 1,
      softWrap: patch.softWrap ?? current.softWrap,
      contentMaxWidth: patch.contentMaxWidth ?? current.contentMaxWidth,
      syncScroll: patch.syncScroll ?? current.syncScroll,
      splitRatio: patch.splitRatio ?? current.splitRatio,
      theme: patch.theme ?? current.theme,
      editorTheme: patch.editorTheme ?? current.editorTheme,
      typography: patch.typography ?? current.typography,
    };
    const serialized = serializeWorkbenchPreferences(next);
    cached = parseWorkbenchPreferences(serialized);
    mirrorSerialized(serialized);
    void writeNativeKv(serialized).catch(() => {});
  }

  return {
    readAll,
    readSoftWrap: () => readAll().softWrap,
    writeSoftWrap: (softWrap: boolean) => writePatch({softWrap}),
    readContentMaxWidth: () => readAll().contentMaxWidth,
    writeContentMaxWidth: (contentMaxWidth: ContentMaxWidth) => writePatch({contentMaxWidth}),
    readSyncScroll: () => readAll().syncScroll,
    writeSyncScroll: (syncScroll: boolean) => writePatch({syncScroll}),
    readSplitRatio: () => readAll().splitRatio,
    writeSplitRatio: (splitRatio: number) => writePatch({splitRatio}),
    readTheme: () => readAll().theme,
    writeTheme: (theme: ThemePreference) => writePatch({theme}),
    readEditorTheme: () => readAll().editorTheme,
    writeEditorTheme: (editorTheme: EditorThemePreference) => writePatch({editorTheme}),
    readTypography: () => readAll().typography,
    writeTypography: (typography: TypographyPreferences) => writePatch({typography}),
  };
}

export const desktopPreferencesPort: PreferencesPort = createDesktopPreferencesPort();

export interface DesktopWorkspaceSessionPortOptions {
  readBootstrap?: () => WorkspaceBootstrapSnapshot | undefined;
  fallbackPort?: WorkspaceSessionPort;
  writeNativeKv?: (valueJson: string) => Promise<void>;
}

/**
 * 桌面端工作区会话端口：
 * - 首帧同步读取原生注入的 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__.session`；
 * - 若原生侧尚未落盘会话文件，则回退旧 `localStorage` 会话；
 * - 写入时同步更新内存缓存与 `localStorage` 镜像，并异步原子落盘至 `<app_local_data_dir>/workspace/session.json`。
 */
export function createDesktopWorkspaceSessionPort(
  options: DesktopWorkspaceSessionPortOptions = {},
): WorkspaceSessionPort {
  const readBootstrap = options.readBootstrap ?? readWorkspaceBootstrap;
  const fallbackPort = options.fallbackPort ?? webWorkspaceSessionPort;
  const writeNativeKv =
    options.writeNativeKv ??
    ((valueJson: string) => tauriWorkspaceBridge.writeKv('session', valueJson));

  let cached: WorkspaceSessionSnapshot | undefined;
  let lastBootstrapIdentity: unknown;

  function syncBootstrapIdentity(): WorkspaceBootstrapSnapshot | undefined {
    const rawGlobal = Reflect.get(globalThis, WORKSPACE_BOOTSTRAP_GLOBAL);
    if (rawGlobal !== lastBootstrapIdentity) {
      lastBootstrapIdentity = rawGlobal;
      cached = undefined;
    }
    return readBootstrap();
  }

  return {
    read(): WorkspaceSessionSnapshot {
      const bootstrap = syncBootstrapIdentity();
      if (cached !== undefined) return cached;
      if (bootstrap?.session !== null && bootstrap?.session !== undefined) {
        cached = parseWorkspaceSession(bootstrap.session);
        return cached;
      }
      return fallbackPort.read();
    },
    write(snapshot: WorkspaceSessionSnapshot): void {
      syncBootstrapIdentity();
      const serialized = serializeWorkspaceSession(snapshot);
      const normalized = parseWorkspaceSession(serialized);
      cached = normalized;
      fallbackPort.write(normalized);
      void writeNativeKv(serialized).catch(() => {});
    },
  };
}

export const desktopWorkspaceSessionPort: WorkspaceSessionPort =
  createDesktopWorkspaceSessionPort();

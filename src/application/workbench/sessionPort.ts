import type {DocumentRecord} from '@marklflow/engine/model';
import {z} from 'zod';

/**
 * **工作区会话快照纯契约、编解码与启动恢复规划** ✓ ⇒⇒
 *
 * **模型**：持久化轻量、可丢弃、非破坏性的工作台现场（已打开标签页列表、当前激活文档、
 * 每篇预览档位 `flow/a4`、宽屏侧栏展开状态），用于跨重启连续性恢复 ✓。
 * **边界**：纯层，不引 React、不碰 DOM、不访问 `localStorage` ✓。
 */

export type SessionPreviewMode = 'flow' | 'a4';

/** 与 `DocumentSessions` 并发打开上限对齐，避免异常会话撑爆会话槽。 */
export const MAX_OPEN_DOCUMENTS = 32;
export const SESSION_ID_MAX_LEN = 128;
export const WORKSPACE_SESSION_RAW_MAX_LEN = 8192;

export interface WorkspaceSessionSnapshot {
  readonly version: 1;
  readonly openDocumentIds: readonly string[];
  readonly activeDocumentId: string | null;
  readonly previewModes: Readonly<Record<string, SessionPreviewMode>>;
  readonly sidebarOpen: boolean;
  /** **工具坞的位置** ✓（缘 + 缘上偏移 ✓）：缺省 = 坞自己的默认（右缘、视口 0.35 高 ✓）。 */
  readonly dock?: SessionDockPlacement | undefined;
}

/** **坞的停靠位置** ✓：吸附后的那条缘 ✓ 偏移沿缘计 ✓（钳制在消费方做 ✓）。
 * 与 `src/application/workspace/dockStore.ts` 的同名接口是**结构孪生** ✓（纯层互不引用 ✓）。 */
export interface SessionDockPlacement {
  readonly edge: 'right' | 'bottom';
  readonly offset: number;
}

export const DEFAULT_WORKSPACE_SESSION: WorkspaceSessionSnapshot = {
  version: 1,
  openDocumentIds: [],
  activeDocumentId: null,
  previewModes: {},
  sidebarOpen: true,
};

const sessionIdSchema = z.string().min(1).max(SESSION_ID_MAX_LEN);
const sessionPreviewModeSchema = z.enum(['flow', 'a4']);
const sessionDockSchema = z.object({
  edge: z.enum(['right', 'bottom']),
  // **有限数** ✓：与 normalize 的 `Number.isFinite` 同一把尺 ⇒⇒ 解析与规范化不分裂 ✓。
  offset: z.number().finite(),
});

export const workspaceSessionSchema = z
  .object({
    version: z.literal(1),
    openDocumentIds: z.array(sessionIdSchema).max(MAX_OPEN_DOCUMENTS),
    activeDocumentId: sessionIdSchema.nullable(),
    previewModes: z.record(sessionIdSchema, sessionPreviewModeSchema),
    sidebarOpen: z.boolean(),
    dock: sessionDockSchema.optional(),
  })
  .strict();

function normalizeOpenIds(rawIds: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const candidate of rawIds) {
    const parsed = sessionIdSchema.safeParse(candidate);
    if (!parsed.success || seen.has(parsed.data)) continue;
    seen.add(parsed.data);
    ids.push(parsed.data);
    if (ids.length >= MAX_OPEN_DOCUMENTS) break;
  }
  return ids;
}

/** 规范化一份会话快照：去重截断标签上限、确保激活文档与档位表键均属于已打开列表。 */
export function normalizeWorkspaceSession(
  input: Omit<WorkspaceSessionSnapshot, 'version'>,
): WorkspaceSessionSnapshot {
  const openDocumentIds = normalizeOpenIds(input.openDocumentIds);
  const openSet = new Set(openDocumentIds);
  const activeDocumentId =
    input.activeDocumentId !== null && openSet.has(input.activeDocumentId)
      ? input.activeDocumentId
      : (openDocumentIds[0] ?? null);
  const previewModes: Record<string, SessionPreviewMode> = {};
  for (const [id, mode] of Object.entries(input.previewModes)) {
    if (openSet.has(id) && (mode === 'flow' || mode === 'a4')) previewModes[id] = mode;
  }
  const dock =
    input.dock &&
    (input.dock.edge === 'right' || input.dock.edge === 'bottom') &&
    Number.isFinite(input.dock.offset)
      ? {edge: input.dock.edge, offset: input.dock.offset}
      : undefined;
  return {
    version: 1,
    openDocumentIds,
    activeDocumentId,
    previewModes,
    sidebarOpen: Boolean(input.sidebarOpen),
    ...(dock ? {dock} : {}),
  };
}

/**
 * 解析工作区会话快照：
 * - 缺失、超长、非 JSON 或版本不匹配时回落缺省空会话；
 * - 版本为 1 时逐字段宽容校验，单字段损坏不拖累其余有效现场。
 */
export function parseWorkspaceSession(raw: string | null): WorkspaceSessionSnapshot {
  if (!raw || raw.length > WORKSPACE_SESSION_RAW_MAX_LEN) return DEFAULT_WORKSPACE_SESSION;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_WORKSPACE_SESSION;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return DEFAULT_WORKSPACE_SESSION;
  }
  const record = parsed as Record<string, unknown>;
  if (record.version !== 1) return DEFAULT_WORKSPACE_SESSION;

  const openDocumentIds = Array.isArray(record.openDocumentIds)
    ? normalizeOpenIds(record.openDocumentIds)
    : [];
  const openSet = new Set(openDocumentIds);

  const parsedActive = sessionIdSchema.safeParse(record.activeDocumentId);
  const activeDocumentId =
    parsedActive.success && openSet.has(parsedActive.data)
      ? parsedActive.data
      : (openDocumentIds[0] ?? null);

  const previewModes: Record<string, SessionPreviewMode> = {};
  if (
    record.previewModes !== null &&
    typeof record.previewModes === 'object' &&
    !Array.isArray(record.previewModes)
  ) {
    for (const [id, value] of Object.entries(record.previewModes as Record<string, unknown>)) {
      if (!openSet.has(id)) continue;
      const mode = sessionPreviewModeSchema.safeParse(value);
      if (mode.success) previewModes[id] = mode.data;
    }
  }

  const sidebar = z.boolean().safeParse(record.sidebarOpen);
  const dockRecord =
    record.dock !== null && typeof record.dock === 'object' && !Array.isArray(record.dock)
      ? sessionDockSchema.safeParse(record.dock)
      : null;
  return {
    version: 1,
    openDocumentIds,
    activeDocumentId,
    previewModes,
    sidebarOpen: sidebar.success ? sidebar.data : DEFAULT_WORKSPACE_SESSION.sidebarOpen,
    // **单字段损坏不拖累其余现场** ✓：坞位置坏了就回落组件默认 ✓。
    ...(dockRecord?.success ? {dock: dockRecord.data} : {}),
  };
}

export function serializeWorkspaceSession(snapshot: WorkspaceSessionSnapshot): string {
  const normalized = normalizeWorkspaceSession(snapshot);
  const validated = workspaceSessionSchema.parse(normalized);
  return JSON.stringify(validated);
}

/** 启动恢复计划：给定文档库与历史会话快照，得出应打开的文档顺序、最终激活文档与各篇预览档位。 */
export interface StartupRestorePlan {
  readonly documentsToOpen: readonly DocumentRecord[];
  readonly activeDocumentId: string | undefined;
  readonly previewModes: readonly {readonly id: string; readonly mode: SessionPreviewMode}[];
}

/**
 * 计算启动恢复计划：
 * - 仅恢复仍存在于 `documents` 中的历史标签（去重并受 `MAX_OPEN_DOCUMENTS` 限制）；
 * - 若历史会话为空或全部已失效，平滑回退现行行为（打开 `documents[0]`）。
 */
export function planStartupSessionRestore(
  documents: readonly DocumentRecord[],
  session?: WorkspaceSessionSnapshot,
): StartupRestorePlan {
  if (documents.length === 0) {
    return {documentsToOpen: [], activeDocumentId: undefined, previewModes: []};
  }
  if (session && session.openDocumentIds.length > 0) {
    const byId = new Map<string, DocumentRecord>();
    for (const doc of documents) byId.set(doc.id, doc);

    const matched: DocumentRecord[] = [];
    const seen = new Set<string>();
    for (const id of session.openDocumentIds) {
      if (seen.has(id)) continue;
      const found = byId.get(id);
      if (!found) continue;
      seen.add(id);
      matched.push(found);
      if (matched.length >= MAX_OPEN_DOCUMENTS) break;
    }
    if (matched.length > 0) {
      const activeDocumentId =
        session.activeDocumentId !== null && seen.has(session.activeDocumentId)
          ? session.activeDocumentId
          : matched[0]?.id;
      const previewModes: {readonly id: string; readonly mode: SessionPreviewMode}[] = [];
      for (const doc of matched) {
        const mode = session.previewModes[doc.id];
        if (mode === 'flow' || mode === 'a4') previewModes.push({id: doc.id, mode});
      }
      return {
        documentsToOpen: matched,
        activeDocumentId,
        previewModes,
      };
    }
  }
  const first = documents[0]!;
  return {
    documentsToOpen: [first],
    activeDocumentId: first.id,
    previewModes: [],
  };
}

/** 工作区会话快照持久化端口。 */
export interface WorkspaceSessionPort {
  read(): WorkspaceSessionSnapshot;
  write(snapshot: WorkspaceSessionSnapshot): void;
}

/** 纯内存工作区会话桩：用于单测或无持久化环境，读写遵守同样规范化约束。 */
export function createMemoryWorkspaceSessionPort(
  initial?: Partial<Omit<WorkspaceSessionSnapshot, 'version'>>,
): WorkspaceSessionPort {
  let current = normalizeWorkspaceSession({
    openDocumentIds: initial?.openDocumentIds ?? DEFAULT_WORKSPACE_SESSION.openDocumentIds,
    activeDocumentId: initial?.activeDocumentId ?? DEFAULT_WORKSPACE_SESSION.activeDocumentId,
    previewModes: initial?.previewModes ?? DEFAULT_WORKSPACE_SESSION.previewModes,
    sidebarOpen: initial?.sidebarOpen ?? DEFAULT_WORKSPACE_SESSION.sidebarOpen,
  });

  return {
    read: () => ({
      ...current,
      openDocumentIds: [...current.openDocumentIds],
      previewModes: {...current.previewModes},
    }),
    write: (snapshot) => {
      current = workspaceSessionSchema.parse(normalizeWorkspaceSession(snapshot));
    },
  };
}

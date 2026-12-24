import {
  DEFAULT_WORKSPACE_SESSION,
  parseWorkspaceSession,
  serializeWorkspaceSession,
  type WorkspaceSessionPort,
  type WorkspaceSessionSnapshot,
} from '@/src/application/workbench/sessionPort';

/**
 * **Web 端工作区会话快照存储适配** ✓ ⇒⇒
 *
 * 将轻量、可丢弃的工作台现场（已开标签、激活文档、预览档位、侧栏展开状态）
 * 持久化于受界版本化键 `markflow_session_v1`；存储不可用时静默回退内存态，不阻断工作台 ✓。
 */

export const WORKSPACE_SESSION_KEY = 'markflow_session_v1';

export function readWorkspaceSession(): WorkspaceSessionSnapshot {
  try {
    return parseWorkspaceSession(localStorage.getItem(WORKSPACE_SESSION_KEY));
  } catch {
    return DEFAULT_WORKSPACE_SESSION;
  }
}

export function writeWorkspaceSession(snapshot: WorkspaceSessionSnapshot): void {
  const serialized = serializeWorkspaceSession(snapshot);
  try {
    localStorage.setItem(WORKSPACE_SESSION_KEY, serialized);
  } catch {
    /* Session persistence is best-effort when storage is unavailable. */
  }
}

export const webWorkspaceSessionPort: WorkspaceSessionPort = {
  read: readWorkspaceSession,
  write: writeWorkspaceSession,
};

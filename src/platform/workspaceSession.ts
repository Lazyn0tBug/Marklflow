import type {
  SessionPreviewMode,
  WorkspaceSessionPort,
  WorkspaceSessionSnapshot,
} from '@/src/application/workbench/sessionPort';
import {desktopWorkspaceSessionPort, hasNativeWorkspaceBootstrap} from './tauri/workspaceStore';
import {webWorkspaceSessionPort} from './web/workspaceSession';

/**
 * **共享平台层的工作区会话入口** ✓ ⇒⇒
 *
 * - 桌面端（存在原生首帧引导快照）：由 `desktopWorkspaceSessionPort` 承接，首帧同步读取
 *   `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__.session`，写入同步落盘原生 `session.json`；
 * - Web 端：由 `webWorkspaceSessionPort`（`markflow_session_v1`）承接 ✓。
 */

export type {SessionPreviewMode, WorkspaceSessionPort, WorkspaceSessionSnapshot};

function activeWorkspaceSessionPort(): WorkspaceSessionPort {
  return hasNativeWorkspaceBootstrap() ? desktopWorkspaceSessionPort : webWorkspaceSessionPort;
}

export const defaultWorkspaceSessionPort: WorkspaceSessionPort = {
  read: () => activeWorkspaceSessionPort().read(),
  write: (snapshot) => activeWorkspaceSessionPort().write(snapshot),
};

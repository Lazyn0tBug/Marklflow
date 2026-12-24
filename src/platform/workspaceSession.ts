import type {
  SessionPreviewMode,
  WorkspaceSessionPort,
  WorkspaceSessionSnapshot,
} from '@/src/application/workbench/sessionPort';
import {webWorkspaceSessionPort} from './web/workspaceSession';

/**
 * **共享平台层的工作区会话入口** ✓ ⇒⇒
 *
 * 当前默认由 Web 侧 `markflow_session_v1` 适配承接；后续桌面端迁入 `workspace.db`
 * 时仅需在此入口切换实现，UI 与应用层零改动 ✓。
 */

export type {SessionPreviewMode, WorkspaceSessionPort, WorkspaceSessionSnapshot};

export const defaultWorkspaceSessionPort: WorkspaceSessionPort = webWorkspaceSessionPort;

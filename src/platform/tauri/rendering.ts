import type {EnginePorts} from '@marklflow/engine/ports';
import type {PreviewRendererPort, PreviewRuntime} from '../../application/rendering';
import type {DocumentSessions} from '../../application/sessions/documentSessions';
import type {DocumentFileContexts} from '../../application/workspace/documentFileContext';
import {createSharedEnginePorts, installSharedEnginePorts} from '../enginePorts';
import {
  createEnginePreviewRenderer,
  createWorkbenchPreviewRuntime,
  type ResourceSetProvider,
  type SharedPreviewRuntimeOptions,
} from '../rendering';
import {WorkspaceResourceSets} from '../workspaceResourceSets';
import {nativeDiskPorts} from './filePorts';

/**
 * **原生端（Tauri）渲染组合根** ✓。
 *
 * **模型**：与 Web 端共用同一份 `PreviewRuntime`、`createEnginePreviewRenderer` 与 `createSharedEnginePorts` ✓，
 * 唯一平台差异收敛在本地资产读取端口（`nativeDiskPorts`，无需浏览器目录授权回退 ✓）与可选宿主覆写上 ✓。
 */

/** **原生端引擎端口表** ✓：复用共享 WebView DOM/MathJax/SharedDom 端口，支持原生能力覆写 ✓。 */
export function nativeEnginePorts(overrides: Partial<EnginePorts> = {}): EnginePorts {
  return createSharedEnginePorts(overrides);
}

/** **装配原生端引擎端口** ✓。 */
export function installNativeEnginePorts(overrides: Partial<EnginePorts> = {}): void {
  installSharedEnginePorts(overrides);
}

/** **原生端资产集之家** ✓：直连原生磁盘资源读取端口（`nativeDiskPorts` ✓）。 */
export function createNativeResourceSets(contexts: DocumentFileContexts): WorkspaceResourceSets {
  return new WorkspaceResourceSets(contexts, nativeDiskPorts);
}

/** **原生端渲染器** ✓：与 Web 端同源的 `@marklflow/engine` 流式/A4 渲染管线 ✓。 */
export function createNativePreviewRenderer(
  resourceSets?: ResourceSetProvider,
): PreviewRendererPort {
  return createEnginePreviewRenderer(resourceSets);
}

/** **原生端预览运行时** ✓：与 Web 端共用 `PreviewRuntime` 编排壳与双角色调度器 ✓。 */
export function createNativePreviewRuntime(
  sessions: DocumentSessions,
  options: SharedPreviewRuntimeOptions = {},
): PreviewRuntime {
  return createWorkbenchPreviewRuntime(sessions, options);
}

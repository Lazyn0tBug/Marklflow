import type {ExportService} from '../application/exports/exportService';
import {resolveExportRoot, type ExportRootChoice} from './exportRoot';
import {nativeExportService} from './tauri/exportService';
import {webExportService} from './web/exportService';

/**
 * **统一导出服务平台入口** ✓ ⇒⇒
 *
 * UI 组件只消费这里的已解析导出会话（`defaultExportSession` / `resolveExportSession`），
 * 不再直接导入 `platform/web/exportService` 或 `platform/tauri/exportService`，
 * 也不在 UI 中按运行环境分支路由导出根 ✓。
 */
export interface ResolvedExportSession {
  choice: ExportRootChoice;
  service: ExportService;
}

export function defaultExportSession(): ResolvedExportSession {
  return {
    choice: {root: 'web', nativePdfAvailable: false},
    service: webExportService,
  };
}

export async function resolveExportSession(): Promise<ResolvedExportSession> {
  const choice = await resolveExportRoot();
  return {
    choice,
    service: choice.root === 'native' ? nativeExportService : webExportService,
  };
}

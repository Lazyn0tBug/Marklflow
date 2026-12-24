/**
 * 中立平台启动预读入口：主入口第二个导入即触发默认存储后端的并行启动读取。
 * 桌面原生外壳注入 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__` 后由原生工作区存储接管，
 * 不再于启动阶段无谓预开 WebView IndexedDB。
 */
import {hasNativeWorkspaceBootstrap} from './tauri/workspaceStore';
import {beginStartupRead} from './web/startupRead';

if (!hasNativeWorkspaceBootstrap()) {
  beginStartupRead();
}

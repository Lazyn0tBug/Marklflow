import {openNativeLogDirectory} from './tauri/logDirectory';

/**
 * **日志目录** ✓ ⇒⇒ 平台那一层 ✓ ⇒⇒ 浏览器里没有这个能力 ✓ ⇒⇒⇒④
 *
 * **模型**：一个本机入口 ✓ ⇒⇒ 桌面外壳把目录交给文件管理器 ✓ ⇒⇒ 并把路径答回来 ✓ ⇒⇒⇒④
 * **边界**：**不决定日志写哪儿** ✓ ⇒⇒ 那是原生侧的事 ✓ ⇒⇒ 这里是**取**它 ✓ ⇒⇒⇒④
 * **端口类型在应用层** ✓ ⇒⇒ `application/workspace/logDirectoryEntry.ts` ✓ ⇒⇒ 那边说了算 ✓ ⇒⇒⇒④
 */
export const logDirectory = {
  /** **打开日志目录并给出它的路径** ✓ ⇒⇒ 没有就说没有 ✓ ⇒⇒⇒④ */
  open: openNativeLogDirectory,
};

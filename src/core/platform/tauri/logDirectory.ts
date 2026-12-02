import {z} from 'zod';

/**
 * **打开日志目录** ✓ ⇒⇒ 那是本机入口 ✓ ⇒⇒ 路径只在这里露一次 ✓ ⇒⇒ ⇒④
 *
 * **日志在应用当前目录下** ✓ ⇒⇒ 小工具的定位 ✓ ⇒⇒ 换地方就换应用所在目录 ✓ ⇒⇒ ⇒④
 */
const logDirectorySchema = z.string().min(1).max(1024);

/**
 * 打开日志目录 ✓ ⇒⇒ 桌面外壳才有这个能力 ✓ ⇒⇒ 浏览器里答"没有" ✓ ⇒⇒ ⇒④
 *
 * **它只报应用自己的目录** ✓ ⇒⇒ 不碰文件 ✓ 不铸授权 ✓ ⇒⇒ ⇒④
 */
export async function openNativeLogDirectory(): Promise<string | undefined> {
  if (typeof window === 'undefined') return undefined;
  const {isTauri, invoke} = await import('@tauri-apps/api/core');
  if (!isTauri()) return undefined;
  const value: unknown = await invoke('open_log_directory');
  return logDirectorySchema.parse(value);
}

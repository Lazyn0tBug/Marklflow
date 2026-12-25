import {z} from 'zod';
import {sanitizeCustomFontFamily} from '@/src/application/theme/typography';

/**
 * 桌面原生受控系统字体枚举前端适配器（`list_system_fonts`）。
 *
 * - Web 端或调用失败时安全返回空数组，不抛错、不阻断设置面板；
 * - 对原生侧返回的每个字体家族名再次执行前端字符白名单清洗与去重（纵深防御）；
 * - 单次成功枚举后在会话内缓存，避免重复打开设置弹窗时重复跨 IPC 枚举。
 */

const systemFontListSchema = z.array(z.string()).max(1024);

export type SystemFontsInvoker = () => Promise<unknown>;

let cachedFonts: readonly string[] | null = null;

/** 清洗并去重系统字体家族名列表（纯函数，供桌面适配器与单测共用）。 */
export function sanitizeSystemFontList(raw: unknown): readonly string[] {
  const parsed = systemFontListSchema.safeParse(raw);
  if (!parsed.success) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of parsed.data) {
    const safe = sanitizeCustomFontFamily(item);
    if (!safe) continue;
    const key = safe.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(safe);
  }
  return out;
}

/** 调用桌面端受保护命令 `list_system_fonts` 获取本机已安装字体家族名列表。 */
export async function listNativeSystemFonts(
  invoker?: SystemFontsInvoker,
): Promise<readonly string[]> {
  if (!invoker && cachedFonts !== null) {
    return cachedFonts;
  }

  try {
    let raw: unknown;
    if (invoker) {
      raw = await invoker();
    } else {
      if (typeof window === 'undefined') return [];
      const {isTauri, invoke} = await import('@tauri-apps/api/core');
      if (!isTauri()) return [];
      raw = await invoke('list_system_fonts');
    }
    const sanitized = sanitizeSystemFontList(raw);
    if (!invoker) {
      cachedFonts = sanitized;
    }
    return sanitized;
  } catch {
    return [];
  }
}

/** 重置内存缓存（仅用于单元测试隔离）。 */
export function resetSystemFontsCacheForTest(): void {
  cachedFonts = null;
}

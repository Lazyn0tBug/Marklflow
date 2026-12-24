import {z} from 'zod';
import {windowChromeModeSchema, windowStyleSchema} from '../../application/workbench/windowChrome';

const platformInfoSchema = z
  .object({
    os: z.enum(['windows', 'macos', 'linux']),
    arch: z.string().min(1).max(64),
    version: z.string().min(1).max(64),
    windowLabel: z.string().min(1).max(256),
    webviewLabel: z.string().min(1).max(64),
    /**
     * **窗口外框的模式** ✓：原生侧那处判断的结果 ✓ ⇒⇒ 页面照它画 ✓ ⇒⇒
     * ⇒⇒ 三个词与原生侧那三个词一一对应 ✓ ⇒⇒（`chrome.rs` ✓ ⇒⇒ 《自绘窗口外框》§3.1 ✓）
     */
    windowChrome: windowChromeModeSchema,
    /**
     * **窗口用哪套样式** ✓：应用自己的 ✓、还是 Windows 惯例 ✓ ⇒⇒
     * ⇒⇒ **配置说了算** ✓ ⇒⇒ 页面只照着画 ✓ ⇒⇒
     * ⇒⇒ 两个词与原生侧那两个词一一对应 ✓ ⇒⇒（`config.rs` ✓ ⇒⇒ 《自绘窗口外框》§4.2 ✓）
     */
    windowStyle: windowStyleSchema,
  })
  .strict();
export type TauriPlatformInfo = z.infer<typeof platformInfoSchema>;

const nativeDiagramPrefsSchema = z
  .object({
    enabled: z.boolean(),
    plantuml: z.boolean(),
    graphviz: z.boolean(),
  })
  .strict();
export type NativeDiagramPrefs = z.infer<typeof nativeDiagramPrefsSchema>;

const runtimePrefsSchema = z
  .object({
    exportRoot: z.enum(['web', 'native']),
    nativePdfAvailable: z.boolean(),
    logCallTimeoutMs: z.number().int().min(10).max(2000).default(200),
    nativeDiagrams: nativeDiagramPrefsSchema.default({
      enabled: false,
      plantuml: false,
      graphviz: false,
    }),
  })
  .strict();
export type RuntimePrefs = z.infer<typeof runtimePrefsSchema>;

/**
 * 运行期配置里应用侧需要的导出能力与日志接收等待值。
 *
 * 非桌面应用（纯网页 ✓）没有这个能力 ✓ ⇒ 返回 undefined ✓ ✓。
 */
export async function readRuntimePrefs(): Promise<RuntimePrefs | undefined> {
  if (typeof window === 'undefined') return undefined;
  const {isTauri, invoke} = await import('@tauri-apps/api/core');
  if (!isTauri()) return undefined;
  const value: unknown = await invoke('get_runtime_prefs');
  return runtimePrefsSchema.parse(value);
}

/**
 * 是不是桌面外壳 ✓（浏览器里没有原生能力 ✓ ⇒ 返回 false ✓）。
 * 平台层的组合点靠它选实现 ✓ ⇒⇒ 原生 SDK 只留在这一层 ✓。
 */
export async function isDesktopRuntime(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const {isTauri} = await import('@tauri-apps/api/core');
  return isTauri();
}

/** Optional shell capability only; no application state, filesystem, or export ownership.
    The label pair is the caller's identity as the native side reports it (D1a-6). */
export async function readTauriPlatformInfo(): Promise<TauriPlatformInfo | undefined> {
  if (typeof window === 'undefined') return undefined;
  const {isTauri, invoke} = await import('@tauri-apps/api/core');
  if (!isTauri()) return undefined;
  const value: unknown = await invoke('get_platform_info');
  return platformInfoSchema.parse(value);
}

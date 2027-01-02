/**
 * **全局快捷键的注册表** ✓（规格：`docs/specs/global-shortcuts.md` ✓）。
 *
 * **只收敛全局组合键** ✓：编辑器内键归 CodeMirror 6 的 keymap ✓、局部 Escape 归各自焦点域 ✓
 * ——这两类的所有权在语义上就不该搬进来（规格"核心原则" ✓）。
 *
 * **键的匹配只在这里** ✓（INV-SHORT-4 ✓）：处理器只表达"命中后做什么" ✓
 * ⇒⇒ 每加一个全局键 = 注册表一行声明 + 处理器一个函数 ✓ 不再各自手写监听器 ✓。
 *
 * **这份注册表是同一份事实源** ✓：单测行为表、e2e 枚举与文档都吃它 ✓（INV-SHORT-2 ✓）。
 */

/** **键盘事件的最小面** ✓：分发与谓词需要的字段 ✓（DOM `KeyboardEvent` 的结构子集 ✓ 可测 ✓）。 */
export interface ShortcutEvent {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/**
 * **宿主** ✓：键位集按它各归各 ✓（调用时的事实 ✓ `INV-WB-20` ✓）。
 * Web 认浏览器惯例那份 ✓；桌面（OS）认系统惯例那份 ✓、macOS 与 Windows/Linux 各认各的键 ✓。
 */
export type ShortcutHost = 'web' | 'desktop-mac' | 'desktop-other';

/** **分发时的模态快照** ✓：`matches` 与 `enabled` 只看这些 ✓（按当下读 ✓ 不捕渲染期闭包 ✓）。 */
export interface ShortcutContext {
  /** **宿主是谁** ✓：键位集按它取 ✓（退出这类门也按它 ✓ 单一事实 ✓）。 */
  readonly host: ShortcutHost;
  /** 导出模态开着 ✓（保存不在这时候偷偷落盘 ✓）。 */
  readonly exportModalOpen: boolean;
  /** 有打开的文档 ✓（没有可查找的对象时不开查找条 ✓）。 */
  readonly hasDocument: boolean;
  /** **全屏中** ✓：Esc 的退出门按它开 ✓（不在全屏时 Esc 完全穿透 ✓ 2027-01-02 ✓）。 */
  readonly fullscreen: boolean;
}

/**
 * **一条全局组合键** ✓：`matches` 认键（键位各随各的宿主 ✓）✓ `enabled` 管模态 ✓
 * `capture` 管相位 ✓ `description` 是文档与测试共用的事实源 ✓。
 */
export interface GlobalShortcut {
  readonly id: 'save' | 'quit' | 'find' | 'fullscreen' | 'exit-fullscreen';
  readonly matches: (event: ShortcutEvent, context: ShortcutContext) => boolean;
  readonly enabled: (context: ShortcutContext) => boolean;
  /** **必须截在宿主（浏览器查找等）之前的键** 才置真 ✓（INV-SHORT-3 ✓）。 */
  readonly capture: boolean;
  readonly description: string;
}

/**
 * **`Ctrl/Cmd+S`** ✓：两端同一个键 ✓ 不区分大小写键名（按住 Shift 时 `e.key` 是大写 ✓）。
 */
export function isSaveShortcut(event: ShortcutEvent): boolean {
  if (!event.metaKey && !event.ctrlKey) return false;
  return event.key === 's' || event.key === 'S';
}

/**
 * **`Ctrl/Cmd+Q`** ✓：桌面端退出 ✓ 与窗口 X 同一扇门 ✓；**Web 不拦** ✓（退出的语义不属于页面 ✓）。
 */
export function isQuitShortcut(event: ShortcutEvent): boolean {
  if (!event.metaKey && !event.ctrlKey) return false;
  return event.key === 'q' || event.key === 'Q';
}

/**
 * **`Ctrl/Cmd+F`** ✓：打开应用自己的查找 ✓。
 * **双修饰键不认** ✓（`Ctrl+Cmd+F` ✓）：那是 macOS 桌面的全屏键 ✓
 * ——查找排在注册表前面 ✓ 不排除就会先认领 ✓ 全屏键就到不了全屏 ✓。
 */
export function isFindShortcut(event: ShortcutEvent): boolean {
  if (event.metaKey && event.ctrlKey) return false;
  if (!event.metaKey && !event.ctrlKey) return false;
  return event.key === 'f' || event.key === 'F';
}

/**
 * **`F11`** ✓：全屏键位集里的 Windows/Linux 与 Web 那一份 ✓。
 * **不带修饰键** ✓——它与保存/退出/查找不同族 ✓：这是宿主与终端世界让给全屏的那个键 ✓。
 */
export function isFullscreenShortcut(event: ShortcutEvent): boolean {
  if (event.metaKey || event.ctrlKey) return false;
  return event.key === 'F11';
}

/**
 * **`Ctrl+Cmd+F`** ✓：全屏键位集里的 macOS 桌面那一份 ✓（系统惯例 ✓）。
 * F11 在 macOS 默认给"显示桌面"（Mission Control ✓）⇒⇒ 不进键位集 ✓。
 */
export function isMacFullscreenShortcut(event: ShortcutEvent): boolean {
  if (!event.metaKey || !event.ctrlKey) return false;
  return event.key === 'f' || event.key === 'F';
}

/**
 * **`Esc`** ✓：全屏中的退出门 ✓（Windows 边框全屏没有原生 Esc 退出 ✓ 2027-01-02 ✓）。
 * **只在全屏中认领** ✓（`matches` 带 `context.fullscreen` ✓）⇒⇒ 不在全屏时 Esc 完全穿透 ✓
 * ——局部焦点域（对话框/查找条/编辑器 ✓）的 Esc 语义不受影响 ✓。
 */
export function isExitFullscreenShortcut(event: ShortcutEvent): boolean {
  return event.key === 'Escape';
}

/**
 * **全屏键位集** ✓：**OS、Web 各自维护一份** ✓（功能语义一致 ✓ 键位各随各的宿主 ✓）。
 * Web 认浏览器惯例（F11 ✓ 两个 OS 同键 ✓）；桌面认系统惯例 ✓
 * （macOS = Ctrl+Cmd+F ✓ Windows/Linux = F11 ✓）。
 * **语义不在这里** ✓：动作与模态门共用一份注册表 ✓ ⇒⇒ 键位分开长、语义不分家 ✓。
 */
const FULLSCREEN_KEY_SETS: Readonly<Record<ShortcutHost, (event: ShortcutEvent) => boolean>> = {
  web: isFullscreenShortcut,
  'desktop-mac': isMacFullscreenShortcut,
  'desktop-other': isFullscreenShortcut,
};

/** **全局组合键注册表** ✓：数组顺序 = 优先级 ✓（首个 `matches && enabled` 命中即派发 ✓）。 */
export const GLOBAL_SHORTCUTS: readonly GlobalShortcut[] = [
  {
    id: 'find',
    matches: isFindShortcut,
    enabled: (context) => context.hasDocument,
    capture: true,
    description: '打开应用自己的查找（截在宿主浏览器查找之前；只翻开关，保留已输入的会话）',
  },
  {
    id: 'save',
    matches: isSaveShortcut,
    enabled: (context) => !context.exportModalOpen,
    capture: false,
    description: '保存：写回文件或落盘，与保存按钮完全同一动作（导出模态开着时不触发）',
  },
  {
    id: 'quit',
    matches: isQuitShortcut,
    enabled: (context) => context.host !== 'web',
    capture: false,
    description: '退出（桌面端）：与窗口 X 同一扇门；Web 端不拦（退出的语义不属于页面）',
  },
  {
    id: 'fullscreen',
    // **键位各随各的宿主** ✓（键位集 ✓）：Web 与 Windows/Linux = F11 ✓ macOS 桌面 = Ctrl+Cmd+F ✓。
    matches: (event, context) => FULLSCREEN_KEY_SETS[context.host](event),
    enabled: () => true,
    capture: true,
    description:
      '全屏切换：Web 与 Windows/Linux = F11、macOS 桌面 = Ctrl+Cmd+F，截在宿主默认键之前（规格见 command-dock.md）',
  },
  {
    id: 'exit-fullscreen',
    // **认领带全屏事实** ✓：不在全屏时 Esc 完全穿透 ✓（局部焦点域优先 ✓ 规格既有原则 ✓）；
    // **冒泡相位** ✓：对话框在 capture 相位先吃 Esc ✓ 注册表只接没人接的那一记 ✓。
    matches: (event, context) => context.fullscreen && isExitFullscreenShortcut(event),
    enabled: () => true,
    capture: false,
    description: '退出全屏：全屏中按 Esc；对话框与焦点域开着时先归它们（规格见 command-dock.md）',
  },
];

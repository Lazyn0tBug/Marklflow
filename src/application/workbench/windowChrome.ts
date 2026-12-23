import {z} from 'zod';

/**
 * **窗口外框纯契约与布局计算** ✓ ⇒⇒
 *
 * **模型** ✓：原生侧决定的外框形状（`custom` / `overlay` / `native`）与配置决定的样式（`app` / `windows`）
 * 映射到页面要绘制的四个布尔开关（拖拽区、窗口按钮、左侧红绿灯留位、四周浅灰边框）与按钮样式 ✓。
 * **边界**：纯层，不引 React、不碰 DOM、不依赖平台层与 Tauri SDK ✓（`INV-CHROME-1` / `INV-CHROME-2` / `INV-CHROME-3`）。
 */

/** 外框形状：与原生侧 `chrome.rs` 同名。 */
export const windowChromeModeSchema = z.enum(['custom', 'overlay', 'native']);
export type WindowChromeMode = z.infer<typeof windowChromeModeSchema>;

/** 按钮样式：与原生侧 `config.rs` 同名。 */
export const windowStyleSchema = z.enum(['app', 'windows']);
export type WindowStyle = z.infer<typeof windowStyleSchema>;

/** 外框配置快照（形状 + 样式）。 */
export const windowChromeConfigSchema = z.object({
  mode: windowChromeModeSchema,
  style: windowStyleSchema,
});
export type WindowChromeConfig = z.infer<typeof windowChromeConfigSchema>;

/** Web 端与回退时的默认外框配置：交给系统外框，页面不自绘按钮与边框。 */
export const DEFAULT_WINDOW_CHROME: WindowChromeConfig = {
  mode: 'native',
  style: 'app',
};

/** 校验并解析外框配置对象；格式不合法时返回 undefined。 */
export function parseWindowChromeConfig(value: unknown): WindowChromeConfig | undefined {
  if (value === undefined) return undefined;
  const parsed = windowChromeConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** 页面这一侧该怎么画：四个布尔决定 + 按钮样式。 */
export interface ChromeLayout {
  /** 顶栏是不是拖拽区（无系统标题栏时靠顶栏拖动窗口）。 */
  readonly drag: boolean;
  /** 画不画最小化/最大化/关闭三个窗口按钮（仅自绘模式）。 */
  readonly buttons: boolean;
  /** 左侧给不给系统红绿灯留位（仅覆盖模式）。 */
  readonly reserveStart: boolean;
  /** 四周画不画浅灰边框（应用自绘或覆盖外框时绘制，原生外框不重复画）。 */
  readonly border: boolean;
  /** 按钮配色样式（`app` 或 `windows`）。 */
  readonly style: WindowStyle;
}

/**
 * **模式 ＋ 样式 ⇒⇒ 界面该怎么画** ✓ ⇒⇒ 纯函数 ✓ ⇒⇒ 三种模式各一个答案 ✓ ⇒⇒
 * ⇒⇒ 与原生侧那三种模式一一对应 ✓ ⇒⇒（`INV-CHROME-2` ✓ ⇒⇒ 《自绘窗口外框》§4 ✓）
 */
export function chromeLayout(mode: WindowChromeMode, style: WindowStyle): ChromeLayout {
  switch (mode) {
    // 自绘：无系统外框 ⇒⇒ 顶栏即标题栏（拖拽区 + 三个按钮 + 边框）。
    case 'custom':
      return {drag: true, buttons: true, reserveStart: false, border: true, style};
    // 覆盖：系统保留红绿灯 ⇒⇒ 不画自绘按钮、左侧让位，仍保留拖拽区与边框（INV-CHROME-3）。
    case 'overlay':
      return {drag: true, buttons: false, reserveStart: true, border: true, style};
    // 原生：系统提供完整外框与按钮 ⇒⇒ 页面不自绘。
    default:
      return {drag: false, buttons: false, reserveStart: false, border: false, style};
  }
}

/** 窗口控制动作端口：由宿主平台实现（桌面端走 Tauri 窗口 IPC，Web 端给只读默认实现）。 */
export interface WindowChromeActions {
  /** 最小化。 */
  minimize(): Promise<void>;
  /** 最大化 / 还原来回切换。 */
  toggleMaximize(): Promise<void>;
  /** 关闭窗口。 */
  close(): Promise<void>;
  /** 查询当前是否最大化。 */
  isMaximized(): Promise<boolean>;
  /** 开始拖动窗口。 */
  startDragging(): Promise<void>;
  /** 监听窗口尺寸变化以刷新最大化图标，返回取消监听函数。 */
  onResized(work: () => void): Promise<() => void>;
}

/** 窗口外框读取与动作装配的平台无关端口契约。 */
export interface WindowChromePort {
  readInjected(): WindowChromeConfig | undefined;
  readConfig(): Promise<WindowChromeConfig>;
  loadActions(): Promise<WindowChromeActions>;
}

/** 标准 #rrggbb 十六进制色值校验（与原生侧 `chrome::parse_rgb_hex` 同口径）。 */
export const windowAppearanceSpecSchema = z.object({
  scheme: z.enum(['light', 'dark']),
  backgroundHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  roundedCorners: z.boolean(),
});

/** 窗口外观同步规约（《原生执行器端口与双端演进契约》§2.2）。 */
export interface WindowAppearanceSpec {
  readonly scheme: 'light' | 'dark';
  /** 与当前工作台画布底色一致的标准 #rrggbb 十六进制色值。 */
  readonly backgroundHex: string;
  /** 非最大化状态下请求 OS 级圆角外框（仅在支持的桌面平台生效）。 */
  readonly roundedCorners: boolean;
}

/** 校验并解析窗口外观同步规约；不合法时返回 undefined。 */
export function parseWindowAppearanceSpec(value: unknown): WindowAppearanceSpec | undefined {
  if (value === undefined) return undefined;
  const parsed = windowAppearanceSpecSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** 窗口外观与主题同步端口（Web 端更新 theme-color，桌面端转发至原生 `sync_window_theme`）。 */
export interface WindowAppearancePort {
  syncAppearance(spec: WindowAppearanceSpec): Promise<void>;
}

import {z} from 'zod';
import {reportFailure} from '../failures';
import {readTauriPlatformInfo} from './runtime';

/**
 * **窗口外框** ✓：页面这一侧只画原生侧已经决定好的那一种 ✓ ⇒⇒ 两边对不上就不会发生 ✓ ⇒⇒
 *
 * **模型** ✓：原生侧那处判断的结果（`custom` / `overlay` / `native`）✓ 是**外框的形状** ✓；
 * 配置说了算的那一套（`app` / `windows`）✓ 是**外框的样子** ✓ ⇒⇒ 两件不同的事，分开两个字段 ✓ ⇒⇒
 * ⇒⇒ 页面据此答四个问题 ✓：顶栏是不是拖拽区 ✓、画不画窗口按钮 ✓、
 * 左侧给不给系统红绿灯留位 ✓、四周画不画那条浅灰边框 ✓ ⇒⇒ 那四个答案是**纯的** ✓ ⇒⇒ 单测不用碰原生 ✓。
 *
 * **它管什么** ✓：外框的形状与样子 ✓ ⇒⇒
 * **不归它管** ✓：按钮长什么样 ✓ ⇒⇒ 那是界面层的事 ✓ ⇒⇒
 * （`INV-CHROME-1` ✓ ⇒⇒ 《自绘窗口外框》§3.1 ✓ ⇒⇒ §4 ✓）
 */

/** 页面认识的那三个词 ✓ ⇒⇒ 与原生侧那三个词同名 ✓ ⇒⇒（`chrome.rs` ✓） */
export const windowChromeModeSchema = z.enum(['custom', 'overlay', 'native']);
export type WindowChromeMode = z.infer<typeof windowChromeModeSchema>;

/** 样式那两个词 ✓ ⇒⇒ 与原生侧那两个词同名 ✓ ⇒⇒（`config.rs` ✓） */
export const windowStyleSchema = z.enum(['app', 'windows']);
export type WindowStyle = z.infer<typeof windowStyleSchema>;

/** 页面这一侧该怎么画 ✓ ⇒⇒ 四个答案都是布尔 ⇒⇒ 界面层只照着做 ✓ ⇒⇒。 */
export interface ChromeLayout {
  /** **顶栏是不是拖拽区** ✓ ⇒⇒ 没有系统标题栏时，拖窗口就得靠它 ✓ ⇒⇒ */
  readonly drag: boolean;
  /** **画不画那三个窗口按钮** ✓ ⇒⇒ 自绘时才有 ⇒⇒ 系统给按钮时不画 ⇒⇒ ✓ ⇒⇒ */
  readonly buttons: boolean;
  /** **左侧给不给系统红绿灯留位** ✓ ⇒⇒ 覆盖式下红绿灯压在自己的内容上 ⇒⇒ 让开它 ✓ ⇒⇒ */
  readonly reserveStart: boolean;
  /**
   * **四周画不画那条浅灰边框** ✓ ⇒⇒ 无边框窗口"浮着" ⇒⇒ 加一条边就稳了 ✓ ⇒⇒
   * ⇒⇒ 只有**应用自己画外框**时才有 ⇒⇒ 系统画外框的那边不重复画 ✓ ⇒⇒
   * ⇒⇒ **与样式无关** ✓ ⇒⇒ 哪套配色都要有这条边 ⇒⇒ 窗体看着才是个"窗体" ✓ ⇒⇒
   */
  readonly border: boolean;
  /** **用哪套样式** ✓ ⇒⇒ 按钮那一组 className 照它选 ✓ ⇒⇒ */
  readonly style: WindowStyle;
}

/**
 * **模式 ＋ 样式 ⇒⇒ 界面该怎么画** ✓ ⇒⇒ 纯函数 ✓ ⇒⇒ 三种模式各一个答案 ✓ ⇒⇒
 * ⇒⇒ 与原生侧那三种模式一一对应 ✓ ⇒⇒（`INV-CHROME-2` ✓ ⇒⇒ 《自绘窗口外框》§4 ✓）
 */
export function chromeLayout(mode: WindowChromeMode, style: WindowStyle): ChromeLayout {
  switch (mode) {
    // **自绘** ✓：没有系统外框 ⇒⇒ 顶栏就是标题栏 ⇒⇒ 拖拽区 ✓、三个按钮 ✓。
    case 'custom':
      return {drag: true, buttons: true, reserveStart: false, border: true, style};
    // **覆盖** ✓：红绿灯还在系统那边 ⇒⇒ 不画自己的按钮 ⇒⇒ 左侧给它让位 ✓ ⇒⇒
    // ⇒⇒ 但拖拽区还得有 ⇒⇒ 覆盖式下系统不提供拖拽 ⇒⇒（`INV-CHROME-3` ✓）
    case 'overlay':
      return {drag: true, buttons: false, reserveStart: true, border: true, style};
    // **原生** ✓：系统把外框与按钮都给了 ⇒⇒ 页面什么都不用做 ✓ ⇒⇒
    default:
      return {drag: false, buttons: false, reserveStart: false, border: false, style};
  }
}

/** 原生侧在页面脚本之前挂上的那一份 ✓ ⇒⇒ 名字与 `chrome.rs` 的 `PAGE_GLOBAL` 同一个 ✓ ⇒⇒ */
const INJECTED_GLOBAL = '__MARKFLOW_WINDOW_CHROME__';
const injectedChromeSchema = z.object({mode: windowChromeModeSchema, style: windowStyleSchema});

/**
 * **第一帧就能读到的外框答案** ✓ ⇒⇒ 同步 ✓ ⇒⇒ 不用等一次原生调用 ✓ ⇒⇒
 *
 * **它从哪来** ✓ ⇒⇒ 原生侧建主窗口时用初始化脚本挂上 ⇒⇒ 早于页面任何脚本 ⇒⇒（《自绘窗口外框》§3.2 ✓）
 * ⇒⇒ 页面第一次渲染就按它画 ⇒⇒ 窗口按钮不再晚一拍跳出来 ✓ ⇒⇒
 *
 * **没有或不像样 ⇒⇒ 答"不知道"** ✓ ⇒⇒ 浏览器里本来就没有 ⇒⇒ 调用方退回异步那次读 ⇒⇒
 * ⇒⇒ 那次读失败会报 ⇒⇒ 这里不重复报 ✓ ⇒⇒
 */
export function readInjectedWindowChrome():
  | {mode: WindowChromeMode; style: WindowStyle}
  | undefined {
  const value: unknown = Reflect.get(globalThis, INJECTED_GLOBAL);
  if (value === undefined) return undefined;
  const parsed = injectedChromeSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * **这一台机器的外框是哪种、长什么样** ✓ ⇒⇒ 浏览器里没有外框这件事 ⇒⇒ 原生 ＋ 应用样式 ✓ ⇒⇒
 *
 * **读不到就退到原生** ✓ ⇒⇒ 页面不画按钮 ⇒⇒ 窗口照常有系统外框可拖可关 ✓ ⇒⇒
 * ⇒⇒ 失败有日志 ✓ ⇒⇒ 不会只剩"窗口动不了"这件事没有出处 ✓ ⇒⇒
 */
export async function readWindowChrome(): Promise<{
  mode: WindowChromeMode;
  style: WindowStyle;
}> {
  try {
    const info = await readTauriPlatformInfo();
    return {mode: info?.windowChrome ?? 'native', style: info?.windowStyle ?? 'app'};
  } catch (error) {
    await reportFailure({
      category: 'app-internal-failed',
      detail: String(error),
      cause: error,
      source: 'window-chrome/read-mode',
    });
    return {mode: 'native', style: 'app'};
  }
}

/** 窗口那几件事 ✓ ⇒⇒ 原生才有 ⇒⇒ 页面这一侧只管发起与收结果 ✓ ⇒⇒。 */
export interface WindowChromeActions {
  /** 最小化 ✓。 */
  minimize(): Promise<void>;
  /** 最大化 / 还原来回切 ✓。 */
  toggleMaximize(): Promise<void>;
  /** 关闭 ✓。 */
  close(): Promise<void>;
  /** 现在是不是最大化着 ✓ ⇒⇒ 按钮的图标跟着它变 ✓ ⇒⇒。 */
  isMaximized(): Promise<boolean>;
  /** **开始拖动窗口** ✓ ⇒⇒ 顶栏按住时调它 ✓ ⇒⇒。 */
  startDragging(): Promise<void>;
  /** **窗口尺寸变了** ✓ ⇒⇒ 最大化状态可能变了 ⇒⇒ 图标要跟着变 ✓ ⇒⇒。 */
  onResized(work: () => void): Promise<() => void>;
}

/**
 * **窗口那几件事的原生实现** ✓ ⇒⇒ 原生 SDK 只留在这一层 ✓ ⇒⇒
 * ⇒⇒ 网页端根本不会调它 ⇒⇒ 原生包也就不会被加载 ⇒⇒（`files.ts` 同一写法 ✓）
 */
export async function windowChromeActions(): Promise<WindowChromeActions> {
  const {getCurrentWindow} = await import('@tauri-apps/api/window');
  const window = getCurrentWindow();
  return {
    minimize: async () => {
      await window.minimize();
    },
    toggleMaximize: async () => {
      await window.toggleMaximize();
    },
    close: async () => {
      await window.close();
    },
    isMaximized: async () => window.isMaximized(),
    startDragging: async () => {
      await window.startDragging();
    },
    onResized: async (work) => window.onResized(work),
  };
}

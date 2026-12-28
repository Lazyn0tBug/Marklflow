import {useEffect, type MouseEvent, type ReactNode} from 'react';
import type {ChromeLayout} from '@/src/application/workbench/windowChrome';
import {WindowControls} from './WindowControls';
import {useWindowChromeActions} from './useWindowChrome';

/**
 * **窗口的外框条** ✓ ⇒⇒ 拖动、双击最大化、三个窗口按钮 ⇒⇒ 从顶栏抽出来的那一半（《启动与加载》§5 ✓）。
 *
 * **为什么抽出来** ⇒⇒ 自绘外框时系统标题栏没了 ⇒⇒ 拖窗口、关窗口全靠顶栏 ⇒⇒ 但顶栏只在**有文档**时才画 ⇒⇒
 * ⇒⇒ "正在初始化"那一屏与"没有打开文件"那一屏**拖不动、关不掉** ⇒⇒ 那几件事属于**窗口** ⇒⇒ 不属于文档 ⇒⇒
 * ⇒⇒ 于是三屏共用这一条 ⇒⇒ 顶栏只往里放自己的内容 ✓。
 *
 * **形状照旧由原生侧一处决定** ⇒⇒ 这里只读 `chrome` ⇒⇒ 不自己探测平台（`INV-CHROME-1` ✓ ⇒⇒《自绘窗口外框》§3 ✓）。
 *
 * **DOM 与抽之前一字不差** ⇒⇒ 同一个 `<header>`、同一串 class、同一个 `data-top-bar` ⇒⇒ 视觉面与端到端照旧定位 ✓。
 */
export function FrameBar({chrome, children}: {chrome: ChromeLayout; children: ReactNode}) {
  /**
   * **窗口那几件事** ✓ ⇒⇒ 拖拽与三个按钮共用一份 ✓ ⇒⇒（`useWindowChromeActions` ✓）
   */
  const windowActions = useWindowChromeActions(chrome.drag || chrome.buttons);

  /**
   * **按住外框条 ⇒⇒ 拖窗口** ✓ ⇒⇒ 没有系统标题栏时，拖窗口就得靠它 ✓ ⇒⇒
   *
   * **命中交互元素就放手** ✓ ⇒⇒ 顶栏里有一堆按钮 ⇒⇒ 拖拽不能把它们吃掉 ✓ ⇒⇒
   * ⇒⇒ 按钮、链接、输入框上按下 ⇒⇒ 那是点它 ⇒⇒ 不是拖窗口 ✓ ⇒⇒
   *
   * **双击 ⇒⇒ 最大化 / 还原** ✓ ⇒⇒ 系统标题栏本来就这样 ⇒⇒ 肌肉记忆还在 ✓ ⇒⇒
   */
  const onHeaderMouseDown = (event: MouseEvent<HTMLElement>) => {
    if (!chrome.drag || event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="button"]')) return;
    if (!windowActions) return;
    if (event.detail === 2) {
      void windowActions.toggleMaximize();
      return;
    }
    void windowActions.startDragging();
  };

  return (
    <header
      onMouseDown={onHeaderMouseDown}
      data-top-bar="true"
      className={`min-h-13 h-auto bg-surface border-b border-edge flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${
        // **覆盖式下红绿灯压在顶栏左上角** ✓ ⇒⇒ 左侧给它让出位置 ✓ ⇒⇒
        chrome.reserveStart ? 'pl-20' : 'pl-3 md:pl-4'
      } pr-3 md:pr-4 text-ink select-none shrink-0 no-print z-40`}
    >
      {children}
      {/* **窗口那三个按钮** ✓ ⇒⇒ 自绘外框时由页面给 ⇒⇒ 原生外框时不画 ⇒⇒。 */}
      {chrome.buttons ? <WindowControls actions={windowActions} style={chrome.style} /> : null}
    </header>
  );
}

/** **品牌** ✓ ⇒⇒ 外框条左端那一块 ⇒⇒ 三屏同一个 ✓。 */
export function FrameBrand() {
  return (
    <a href="/" className="flex items-center gap-2 group">
      <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center text-white font-bold text-sm shadow-md shadow-primary-surface/40">
        墨
      </div>
      <span className="text-sm font-bold tracking-tight text-ink whitespace-nowrap hidden sm:inline">
        MarkFlow <span className="text-primary-ink font-normal">墨流</span>
      </span>
    </a>
  );
}

/**
 * **四周那条浅灰边框** ✓ ⇒⇒ 浮在上层的一圈 ⇒⇒ 不吃布局 ⇒⇒ 版面读数不变 ✓ ⇒⇒
 * ⇒⇒ `pointer-events-none` ⇒⇒ 它不挡任何点击 ✓ ⇒⇒ 外框条右端那三个按钮照常可点 ✓ ⇒⇒
 * ⇒⇒ **带圆角** ✓ ⇒⇒ 窗体看着才是个"窗体" ✓ ⇒⇒ 与 Win11 那个圆角对得上 ✓ ⇒⇒
 * ⇒⇒ **两像素** ✓ ⇒⇒ 一像素那条在深色顶栏上几乎看不见 ⇒⇒ 圆角看不出来 ⇒⇒ 加粗才读得出 ✓ ⇒⇒
 * ⇒⇒ **顶边与底边要一样读得出** ✓ ⇒⇒ 顶边压在深色顶栏上 ⇒⇒ 对比更低 ⇒⇒ 颜色要够亮 ✓ ⇒⇒
 * ⇒⇒ **`no-print`** ✓ ⇒⇒ 应用自己按 Ctrl+P 时 ⇒⇒ 纸上不该有一圈窗框 ⇒⇒⇒④
 * ⇒⇒ 父元素要 `relative` ⇒⇒ 三屏的外壳都是 ✓。
 */
export function FrameEdge() {
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--mf-frame-inset', '2px');
    return () => {
      root.style.setProperty('--mf-frame-inset', '0px');
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-50 rounded-[var(--mf-window-radius)] border-2 border-frame-edge no-print"
    />
  );
}

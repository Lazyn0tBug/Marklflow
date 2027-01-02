import {useEffect, useState} from 'react';
import {
  chromeLayout,
  type ChromeLayout,
  type WindowChromeActions,
} from '@/src/application/workbench/windowChrome';
import {reportFailure} from '@/src/platform/failures';
import {
  readInjectedWindowChrome,
  readWindowChrome,
  windowChromeActions,
} from '@/src/platform/windowChrome';

/**
 * **窗口外框的形状与样子** ✓ ⇒⇒ 原生侧那处判断 ＋ 配置说了算的那一套 ✓ ⇒⇒
 * ⇒⇒ 界面照着画 ✓ ⇒⇒ 算的那处在平台层 ✓ ⇒⇒（《自绘窗口外框》§4 ✓）
 *
 * **单调用者纪律** ✓（2027-01-02 改实 ✓）：本 hook **只许 App 调** ✓——它没有共享机制 ✓
 * ⇒⇒ 每个调用者各得一份 useState 与一次异步读 ✓；"顶栏与外壳共用同一份"靠的是
 * App 单点调用 + prop 下发 ✓ 不是 hook 自己 ✓——再添调用者前先把这份事实收进 store ✓。
 *
 * **第一帧就对** ✓ ⇒⇒ 原生侧挂好的那一份同步读 ⇒⇒ 初值就是它 ⇒⇒ 不再先按原生画、再跳成自绘 ✓ ⇒⇒
 * ⇒⇒ 没有那一份（浏览器、旧外壳）⇒⇒ 才走异步那次读 ⇒⇒（《启动与加载》§7 ✓）
 *
 * **为什么放在这一层** ✓ ⇒⇒ App 的 useState 只存界面局部的那几个 ✓ ⇒⇒
 * ⇒⇒ 这个形状是窗口自己的事 ⇒⇒ 不占 App 的状态名单 ✓ ⇒⇒（工作台模型 §14.3 ✓）
 */
export function useWindowChromeLayout(): ChromeLayout {
  const [layout, setLayout] = useState<ChromeLayout>(() => {
    const injected = readInjectedWindowChrome();
    return chromeLayout(injected?.mode ?? 'native', injected?.style ?? 'app');
  });
  useEffect(() => {
    if (readInjectedWindowChrome() !== undefined) return;
    let disposed = false;
    void readWindowChrome().then((chrome) => {
      if (!disposed) setLayout(chromeLayout(chrome.mode, chrome.style));
    });
    return () => {
      disposed = true;
    };
  }, []);
  return layout;
}

/**
 * **窗口那几件事** ✓ ⇒⇒ 顶栏拖拽与三个按钮都要用 ⇒⇒ 一处取 ⇒⇒ 两处共用 ✓ ⇒⇒
 * ⇒⇒ 免得两处各取一次 ⇒⇒ 订阅也就只订一次 ✓ ⇒⇒
 *
 * **不要的时候不取** ✓ ⇒⇒ 网页端不加载原生包 ✓ ⇒⇒（`windowChrome.ts` 那层动态导入 ✓）
 *
 * **失败在这一层就报掉** ✓ ⇒⇒ 调用的地方不用各写一遍 catch ✓ ⇒⇒
 * ⇒⇒ 日志里有一类别与定位 ✓ ⇒⇒ 不会只剩"窗口动不了"没有出处 ✓ ⇒⇒
 */
export function useWindowChromeActions(enabled: boolean): WindowChromeActions | undefined {
  const [actions, setActions] = useState<WindowChromeActions | undefined>();
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;

    /** 一次原生调用失败 ⇒⇒ 报一次 ⇒⇒ 日志里有一类别与定位 ✓ ⇒⇒ */
    const guard = async <T>(source: string, work: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await work();
      } catch (error) {
        await reportFailure({
          category: 'app-internal-failed',
          detail: String(error),
          cause: error,
          source,
        });
        return undefined;
      }
    };

    void windowChromeActions()
      .then((value) => {
        if (disposed) return;
        setActions({
          minimize: async () => {
            await guard('window-chrome/minimize', value.minimize);
          },
          toggleMaximize: async () => {
            await guard('window-chrome/toggle-maximize', value.toggleMaximize);
          },
          close: async () => {
            await guard('window-chrome/close', value.close);
          },
          isMaximized: async () =>
            (await guard('window-chrome/is-maximized', value.isMaximized)) ?? false,
          startDragging: async () => {
            await guard('window-chrome/start-dragging', value.startDragging);
          },
          onResized: async (work) =>
            (await guard('window-chrome/on-resized', () => value.onResized(work))) ?? (() => {}),
        });
      })
      .catch((error) => {
        void reportFailure({
          category: 'app-internal-failed',
          detail: String(error),
          cause: error,
          source: 'window-chrome/actions',
        });
      });
    return () => {
      disposed = true;
    };
  }, [enabled]);
  return actions;
}

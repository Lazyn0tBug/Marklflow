import {useEffect, useState} from 'react';
import {Copy, Minus, Square, X} from 'lucide-react';
import type {WindowChromeActions, WindowStyle} from '@/src/application/workbench/windowChrome';

/**
 * **窗口那三个按钮** ✓ ⇒⇒ 系统标题栏被去掉之后 ⇒⇒ 这三个按钮由页面给 ✓ ⇒⇒
 * ⇒⇒ 长得跟顶栏一个颜色 ⇒⇒ 外框与应用就是一套 ✓ ⇒⇒（`INV-CHROME-4` ✓ ⇒⇒ 《自绘窗口外框》§5 ✓）
 *
 * **它们贴着窗口右上角** ✓ ⇒⇒ 跟系统那三个一个位置 ⇒⇒ 肌肉记忆还在 ✓ ⇒⇒
 * ⇒⇒ 抵掉顶栏自己的右内边距 ⇒⇒ 那一组刚好贴到窗口边 ✓ ⇒⇒
 *
 * **最大化图标跟着状态走** ✓ ⇒⇒ 最大化着就是"还原"那个图标 ✓ ⇒⇒
 * ⇒⇒ 状态从窗口自己那儿问 ✓ ⇒⇒ 页面不自己记一份 ✓ ⇒⇒
 *
 * **两套样式** ✓：`app` 用**应用自己的角色色** ✓（teal 墨）⇒⇒ 与顶栏同一套色 ✓ ⇒⇒
 * `windows` 用 **Windows 惯例** ✓（透明底 ✓、悬停变灰 ✓、关闭键悬停变红 ✓）⇒⇒
 * ⇒⇒ **哪一套由配置说了算** ✓（`conf/markflow.toml` 的 `[window] style` ✓）⇒⇒
 * ⇒⇒ 这里只把两套 class 都写出来 ⇒⇒ 选哪套是上面那个决定 ⇒⇒ 这里不判 ✓ ⇒⇒
 *
 * **状态契约就写在这个标签上** ✓ ⇒⇒ 三个按钮各写一遍 ⇒⇒ 那是"它们长得一样"这件事 ✓ ⇒⇒
 * ⇒⇒ 不是"一个事实一处" ⇒⇒ 但门只认标签上有没有它 ⇒⇒（`check:buttons` ✓）
 */
export function WindowControls({
  actions,
  style,
}: {
  actions: WindowChromeActions | undefined;
  style: WindowStyle;
}) {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!actions) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const refresh = () => {
      void actions.isMaximized().then((value) => {
        if (!disposed) setMaximized(value);
      });
    };
    refresh();
    void actions.onResized(refresh).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [actions]);

  if (!actions) return null;

  return (
    <div className="flex items-stretch shrink-0 -mr-3 md:-mr-4">
      <button
        className={
          style === 'app'
            ? 'mf-button h-13 w-11 flex items-center justify-center text-primary-ink hover:bg-primary-surface hover:text-primary-ink-highlight transition-colors'
            : 'mf-button h-13 w-11 flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 transition-colors'
        }
        title="最小化"
        aria-label="最小化"
        onClick={() => void actions.minimize()}
      >
        <Minus className="w-4 h-4" />
      </button>
      <button
        className={
          style === 'app'
            ? 'mf-button h-13 w-11 flex items-center justify-center text-primary-ink hover:bg-primary-surface hover:text-primary-ink-highlight transition-colors'
            : 'mf-button h-13 w-11 flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 transition-colors'
        }
        title={maximized ? '还原' : '最大化'}
        aria-label={maximized ? '还原' : '最大化'}
        onClick={() => void actions.toggleMaximize()}
      >
        {maximized ? <Copy className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
      </button>
      <button
        className={
          style === 'app'
            ? 'mf-button h-13 w-11 flex items-center justify-center text-primary-ink hover:bg-primary-surface-deep hover:text-primary-ink-highlight transition-colors'
            : 'mf-button h-13 w-11 flex items-center justify-center text-neutral-400 hover:bg-red-600 hover:text-white transition-colors'
        }
        title="关闭"
        aria-label="关闭"
        onClick={() => void actions.close()}
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

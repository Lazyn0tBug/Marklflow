import {useEffect, useRef} from 'react';
import {GLOBAL_SHORTCUTS} from '../../application/workspace/shortcuts';

/**
 * **全局快捷键的分发器** ✓（规格：`docs/specs/global-shortcuts.md` ✓）：
 * 全局组合键**只在这里装监听器** ✓ 按 `GLOBAL_SHORTCUTS` 路由 ✓。
 *
 * **两个相位** ✓：capture 相位截在宿主之前 ✓（`capture: true` 的键 ✓ 现为查找 ✓）✓
 * 其余走冒泡相位 ✓（行为与迁移前的 window 监听器一致 ✓）。
 *
 * **认领归 matches，行动归 enabled** ✓：`matches` 命中即 `preventDefault`（认领这个键 ✓
 * 即便此刻不动作也不交给浏览器 ✓——导出模态开着按 `Ctrl+S` 不弹"保存网页" ✓ 与 1.0.0 的顺序一致 ✓）
 * ⇒⇒ 再过 `enabled` 才派发 ✓；`enabled` 不过 ⇒⇒ 已认领、不派发、终止扫描 ✓。
 * **未命中即穿透** ✓：浏览器默认行为、CodeMirror、各焦点域照常收键 ✓。
 *
 * **按当下读** ✓：处理器表与模态快照放在 ref 里 ✓ 每次键盘事件读当轮值 ✓
 * **不捕获渲染期闭包** ✓（曾在闭包里读旧快照 ⇒⇒ 把已输入的查找会话清掉 ✓）。
 *
 * **处理器内不判键** ✓（INV-SHORT-4 ✓）：键的匹配只发生在注册表的 `matches` ✓。
 */
export interface GlobalShortcutHandlers {
  save: () => void;
  quit: () => void;
  find: () => void;
  fullscreen: () => void;
}

export interface GlobalShortcutContextInput {
  readonly desktop: boolean;
  readonly exportModalOpen: boolean;
  readonly hasDocument: boolean;
}

export function useGlobalShortcuts(
  handlers: GlobalShortcutHandlers,
  context: GlobalShortcutContextInput,
): void {
  // **当轮值** ✓：渲染一帧就换一帧 ✓ 键盘事件来的时候读的是"现在" ✓。
  const latest = useRef({handlers, context});
  useEffect(() => {
    latest.current = {handlers, context};
  });

  useEffect(() => {
    const dispatch = (phase: boolean) => (event: KeyboardEvent) => {
      const current = latest.current;
      for (const shortcut of GLOBAL_SHORTCUTS) {
        if (shortcut.capture !== phase) continue;
        if (!shortcut.matches(event)) continue;
        // **认领** ✓：注册的键即刻拦下浏览器默认行为 ✓（此后无论是否派发 ✓ 都与浏览器无关 ✓）。
        event.preventDefault();
        // **行动** ✓：模态谓词过了才派发处理器 ✓ 不过则已认领、到此为止 ✓。
        if (
          !shortcut.enabled({
            desktop: current.context.desktop,
            exportModalOpen: current.context.exportModalOpen,
            hasDocument: current.context.hasDocument,
          })
        )
          return;
        current.handlers[shortcut.id]();
        return;
      }
    };
    const capture = dispatch(true);
    const bubble = dispatch(false);
    window.addEventListener('keydown', capture, true);
    window.addEventListener('keydown', bubble);
    return () => {
      window.removeEventListener('keydown', capture, true);
      window.removeEventListener('keydown', bubble);
    };
  }, []);
}

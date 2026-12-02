import React, {useEffect, useRef} from 'react';
import {createPortal} from 'react-dom';
import {cn} from '../../lib/utils';

/**
 * **对话框外壳** ✓ ⇒ ⇒ 遮罩 ✓ 焦点陷阱 ✓ ESC ✓ 焦点归还 ✓ ⇒ ⇒ ⇒④
 *
 * **模型**：遮罩 ✓ ⇒ ⇒ 面板（`role="dialog"` ✓ `aria-modal` ✓）⇒ ⇒ ⇒④
 * **不变量**：**焦点出不去** ✓ ⇒ ⇒ ESC 关闭 ✓ ⇒ ⇒ 关闭后**焦点回到触发它的那处** ✓ ⇒ ⇒ ⇒④
 * **边界**：**不决定里面长什么样** ✓ ⇒ ⇒ 内容由调用方给 ✓ ⇒ ⇒ ⇒④
 * **跨区域**：导出框的 Tab 循环要跨到消息区 ✓ ⇒ ⇒ 因此**不引 Radix 的 focus scope**（它会把焦点圈死 ✓）⇒ ⇒ 协调由调用方挂 ✓ ⇒ ⇒ ⇒④
 */
export interface DialogShellProps {
  /** 无障碍名由哪个标题给出 ✓ ⇒ ⇒ ⇒④ */
  titleId: string;
  /** 说明由哪一段给出 ✓ ⇒ ⇒ 没有就不给 ✓ ⇒ ⇒ ⇒④ */
  descriptionId?: string | undefined;
  /** 打开就落在哪一处 ✓ ⇒ ⇒ 给选择器 ✓ ⇒ ⇒ 没有就落面板里第一个 ✓ ⇒ ⇒ ⇒④ */
  initialFocus?: string | undefined;
  /** 关掉 ✓ ⇒ ⇒ ⇒④ */
  onClose: () => void;
  /** 焦点循环要不要跨到这块区域 ✓ ⇒ ⇒ 导出框要跨到消息区 ✓ ⇒ ⇒ ⇒④ */
  coordinatedRegionId?: string | undefined;
  /** 焦点归还到哪儿 ✓ ⇒ ⇒ 没有就归还给打开它的那处 ✓ ⇒ ⇒ ⇒④ */
  returnFocusRef?: {readonly current: HTMLElement | null} | undefined;
  /** 面板的类名 ✓ ⇒ ⇒ 每个框自己的宽窄 ✓ ⇒ ⇒ ⇒④ */
  className?: string | undefined;
  /** 遮罩那一层的 id ✓ ⇒ ⇒ 调用方要挂标记就挂在这儿 ✓ ⇒ ⇒ ⇒④ */
  overlayId?: string | undefined;
  children: React.ReactNode;
}

/** 面板里能被 Tab 到的那些 ✓ ⇒ ⇒ 与导出框那套一致 ✓ ⇒ ⇒ ⇒④ */
const CONTROL_SELECTOR =
  'button:not(:disabled),input:not(:disabled),a[href],summary,[tabindex="0"]';

export function DialogShell(props: DialogShellProps): React.ReactElement {
  const panelRef = useRef<HTMLDivElement>(null);

  const closeRef = useRef(props.onClose);
  closeRef.current = props.onClose;
  const {coordinatedRegionId, initialFocus, returnFocusRef} = props;

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const previous = window.document.activeElement;
    const region = coordinatedRegionId ? window.document.getElementById(coordinatedRegionId) : null;
    const controls = (root: Element) =>
      Array.from(root.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)).filter(
        (item) =>
          item.tabIndex >= 0 && item.getClientRects().length > 0 && !item.closest('[inert]'),
      );
    let lastPanelFocus = initialFocus
      ? (panel.querySelector<HTMLElement>(initialFocus) ?? undefined)
      : undefined;
    const returnToPanel = () => {
      const target =
        lastPanelFocus?.isConnected && !lastPanelFocus.matches(':disabled')
          ? lastPanelFocus
          : controls(panel)[0];
      target?.focus();
    };
    returnToPanel();
    const focusin = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (panel.contains(target)) lastPanelFocus = target;
      else if (!region?.contains(target) || (target === region && controls(region).length === 0))
        returnToPanel();
    };
    const keydown = (event: KeyboardEvent) => {
      const active = window.document.activeElement;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        // **焦点在那块区域里 ⇒⇒ ESC 不关这个框** ✓ ⇒⇒ 否则那边的确认会被顺手取消 ✓ ⇒⇒ ⇒④
        if (region?.contains(active)) returnToPanel();
        else closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...controls(panel), ...(region ? controls(region) : [])];
      if (!items.length) return;
      event.preventDefault();
      const index = items.findIndex((item) => item === active);
      const next =
        index < 0
          ? event.shiftKey
            ? items.length - 1
            : 0
          : (index + (event.shiftKey ? -1 : 1) + items.length) % items.length;
      items[next]?.focus();
    };
    window.document.addEventListener('keydown', keydown, true);
    window.document.addEventListener('focusin', focusin, true);
    return () => {
      window.document.removeEventListener('keydown', keydown, true);
      window.document.removeEventListener('focusin', focusin, true);
      const target = returnFocusRef?.current ?? previous;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    };
  }, [coordinatedRegionId, initialFocus, returnFocusRef]);

  return createPortal(
    <div
      id={props.overlayId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 no-print animate-in fade-in duration-200"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={props.titleId}
        aria-describedby={props.descriptionId}
        aria-owns={coordinatedRegionId}
        className={cn(
          'rounded-xl border border-neutral-700 bg-neutral-900 text-neutral-100 shadow-2xl',
          props.className,
        )}
      >
        {props.children}
      </div>
    </div>,
    window.document.body,
  );
}

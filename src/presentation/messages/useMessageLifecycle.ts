import {useCallback, useLayoutEffect, useRef, type RefObject} from 'react';

const EXIT_MARGIN_MS = 150;
const EXCEPTION_DEADLINE_MS = 500;

interface MessageLifecycleOptions {
  elementRef: RefObject<HTMLDivElement | null>;
  leaving?: boolean | undefined;
  autoHideMs?: number | undefined;
  onHide: () => void;
  onExited: () => void;
}

/** CSS owns the effect; this adapter only owns its wait and cleanup. */
export function useMessageLifecycle(options: MessageLifecycleOptions): () => void {
  const {elementRef, leaving = false, autoHideMs} = options;
  const callbacks = useRef(options);
  /**
   * **一次退场的那一对回调** ⇒⇒ 从定下它那一刻起，两端都用它 ⇒⇒ ⇒④
   *
   * **为什么** ⇒⇒ 中间那些渲染可能已经换了回调 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 两端用不同的那一对 ⇒⇒ 就可能一个批次发起、另一个批次收尾 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ ⇒⇒ 收尾会把发起方的那一批收走 ⇒⇒ ⇒④
   */
  const pair = useRef(options);
  const requested = useRef(false);
  const exited = useRef(false);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    callbacks.current = options;
  });

  const requestHide = useCallback((manual: boolean) => {
    if (requested.current || callbacks.current.leaving) return;
    requested.current = true;
    /**
     * **定下这一对** ⇒⇒ 收尾用它 ⇒⇒ ⇒④
     *
     * **谁发起退场，谁的那一对就是这一对的** ⇒⇒ ⇒④
     */
    pair.current = callbacks.current;
    const element = callbacks.current.elementRef.current;
    if (element) {
      // Geometry only: CSS owns the viewport destination, easing and duration.
      const bounds = element.getBoundingClientRect();
      element.style.setProperty('--mf-message-exit-top', `${bounds.top}px`);
      element.style.setProperty('--mf-message-exit-left', `${bounds.left}px`);
      element.style.setProperty('--mf-message-exit-width', `${bounds.width}px`);
      element.style.setProperty('--mf-message-exit-position', 'fixed');
    }
    const active = element?.ownerDocument.activeElement;
    restoreFocus.current = Boolean(
      element &&
      (element.contains(active ?? null) || (manual && active === element.ownerDocument.body)),
    );
    pair.current.onHide();
  }, []);
  const dismiss = useCallback(() => requestHide(true), [requestHide]);

  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    const controller = new AbortController();
    const {signal} = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    signal.addEventListener('abort', () => clearTimeout(timer), {once: true});

    if (!leaving) {
      // Establish a shown style before an immediate subsequent hide. No rAF loop.
      void getComputedStyle(element).opacity;
      if (autoHideMs !== undefined)
        timer = setTimeout(() => {
          if (!signal.aborted) requestHide(false);
        }, autoHideMs);
      return () => controller.abort();
    }

    /**
     * **收尾的回调是定下这一对的那一对** ✓ ⇒⇒ 不是此刻最新的那个 ⇒⇒ ⇒④
     *
     * **没有请求过就自己定下** ⇒⇒ 外面直接把退场标志翻过来的 ⇒⇒ ⇒④
     * ⇒⇒ ⇒⇒ 那时这一对就是开始退场的那一对 ⇒⇒ ⇒④
     */
    if (!requested.current) pair.current = callbacks.current;
    const onExited = pair.current.onExited;
    const finish = () => {
      if (exited.current || signal.aborted) return;
      exited.current = true;
      controller.abort();
      const active = element.ownerDocument.activeElement;
      if (
        restoreFocus.current &&
        (active === element.ownerDocument.body || element.contains(active))
      ) {
        const region = element.closest<HTMLElement>('.mf-message');
        const next = Array.from(
          region?.querySelectorAll<HTMLElement>('.mf-message-button') ?? [],
        ).find(
          (button) =>
            !button.closest('[data-leaving="true"], [inert]') && !button.matches(':disabled'),
        );
        (next ?? region)?.focus();
      }
      onExited();
    };
    const transitions = element
      .getAnimations()
      .filter(
        (animation): animation is CSSTransition =>
          animation instanceof CSSTransition &&
          animation.effect instanceof KeyframeEffect &&
          animation.effect.target === element &&
          !animation.effect.pseudoElement &&
          (animation.transitionProperty === 'opacity' ||
            animation.transitionProperty === 'transform'),
      );
    if (transitions.length === 0) finish();
    else {
      const endTimes = transitions.map((animation) =>
        Number(animation.effect?.getComputedTiming().endTime),
      );
      const end = Math.max(...endTimes);
      timer = setTimeout(
        finish,
        Number.isFinite(end) ? Math.max(0, end) + EXIT_MARGIN_MS : EXCEPTION_DEADLINE_MS,
      );
      void Promise.allSettled(transitions.map((animation) => animation.finished)).then(finish);
    }
    // Do not cancel the CSS-owned transitions, or call onExited on unmount.
    return () => controller.abort();
  }, [elementRef, leaving, autoHideMs, requestHide]);

  return dismiss;
}

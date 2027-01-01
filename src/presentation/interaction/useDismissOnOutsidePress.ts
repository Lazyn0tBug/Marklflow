import {useEffect, useRef} from 'react';
import type {RefObject} from 'react';

/**
 * **外点收起的唯一原语** ✓（2027-01-02 收口 ✓）：**按下与抬起都在界外才收** ✓。
 *
 * **为什么要有它** ✓：「点外面收起」曾是每个组件自己写的 `mousedown` 监听 ✓
 * ⇒⇒ 面板内按下、抖动/拖选到界外抬起会被误判成"点外面" ✗（设置框误关同族 ✓）
 * ⇒⇒ 收成一份实现：配对语义修一次，所有消费者受益 ✓（语义级单测钉住 ✓）。
 *
 * **边界是"一份名单"** ✓：菜单本体与它的触发钮同列 ✓——点触发钮是它自己的开合语义 ✓。
 * **只认主键** ✓：右键/中键不属"点外面收起"的语义 ✓。
 * **指针事件** ✓：mouse/touch/pen 一套 ✓；capture 相位 ✓ 时序确定 ✓。
 */
export function useDismissOnOutsidePress(
  /** 开关 ✓：关着不挂监听 ✓（菜单收起时零开销 ✓）。 */
  active: boolean,
  /** 收起 ✓：一记手势只收一次 ✓。 */
  onDismiss: () => void,
  /** **界内名单** ✓：落在其中任何一个里都算"没点外面" ✓。 */
  boundaries: readonly RefObject<HTMLElement | null>[],
): void {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const boundariesRef = useRef(boundaries);
  boundariesRef.current = boundaries;

  useEffect(() => {
    if (!active) return;
    let pressStartedOutside = false;
    const isOutside = (event: PointerEvent) =>
      !boundariesRef.current.some((ref) => ref.current?.contains(event.target as Node));
    const onPointerDown = (event: PointerEvent) => {
      pressStartedOutside = event.button === 0 && isOutside(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      const shouldDismiss = pressStartedOutside && event.button === 0 && isOutside(event);
      pressStartedOutside = false;
      if (shouldDismiss) dismissRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp, true);
    };
  }, [active]);
}

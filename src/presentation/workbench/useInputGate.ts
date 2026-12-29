import {useCallback, useEffect, useRef, useState} from 'react';
import {createInputGate, type GateVerdict, type GateView} from '../../application/input/inputGate';
import {viewOf} from '../../application/input/viewOf';
import {toKeyDown, toPointerDown, toWheel} from '../../application/input/toGateInput';

/**
 * **输入门限的接线** ✓ ⇒⇒ 浏览器事件 → 门限 ⇒⇒⇒④（总体设计 §4.3.1 ✓）
 *
 * **为什么在展示层** ✓ ⇒⇒ 它是 React 的生命周期 ⇒⇒ 应用层的子目录都是纯模块 ⇒⇒⇒④
 * ⇒⇒ 门限本身在 `application/input/` ⇒⇒ 纯的、可单测的 ⇒⇒⇒④
 *
 * **规则在纯模块里** ✓ ⇒⇒ 落点归哪一栏（`viewOf`）⇒⇒ 事件字段怎么读（`toGateInput`）⇒⇒⇒④
 * ⇒⇒ 这一层只做副作用：挂监听、问 DOM、把结果交给门限 ⇒⇒⇒④
 */
export interface InputGateController {
  /** **冲突了 ⇒⇒ 打断读者** ✓ ⇒⇒⇒④ */
  readonly interrupted: boolean;
  /** **当前是哪一栏的输入** ✓ ⇒⇒ 位置同步只认这个视图上的视口变化 ⇒⇒⇒④ */
  readonly inputView: () => GateView | null;
  /** **放置写到了输入视图 ⇒⇒ 清空它** ✓ ⇒⇒ 放置不成为同步的源 ⇒⇒⇒④ */
  readonly clearInputView: () => void;
  /** **读者处理完了 ⇒⇒ 门限恢复** ✓ ⇒⇒⇒④ */
  readonly resume: () => void;
}

export function useInputGate(): InputGateController {
  const gate = useRef(createInputGate()).current;
  const [interrupted, setInterrupted] = useState(false);

  useEffect(() => {
    /** **落点在哪一栏** ✓ ⇒⇒ 问 DOM 的事在这一层 ⇒⇒⇒④ */
    const viewOfTarget = (target: EventTarget | null): GateView => {
      const element = target instanceof Element ? target : null;
      return viewOf({
        outline: Boolean(element?.closest('[data-view=outline]')),
        preview: Boolean(element?.closest('[data-view=html]')),
        dialog: Boolean(element?.closest('[role=dialog]')),
      });
    };
    const interrupt = (verdict: GateVerdict) => {
      if (verdict === 'conflict') setInterrupted(true);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      interrupt(
        gate.accept(
          toKeyDown(viewOfTarget(event.target), {code: event.code, repeat: event.repeat}),
        ),
      );
    };
    const onKeyUp = (event: KeyboardEvent) => {
      gate.accept({kind: 'key-up', code: event.code});
    };
    const onCompositionStart = (event: CompositionEvent) => {
      interrupt(gate.accept({kind: 'composition-start', view: viewOfTarget(event.target)}));
    };
    const onCompositionEnd = () => {
      gate.accept({kind: 'composition-end'});
    };
    const onPointerDown = (event: PointerEvent) => {
      interrupt(
        gate.accept(
          toPointerDown(viewOfTarget(event.target), {
            pointerId: event.pointerId,
            buttons: event.buttons,
          }),
        ),
      );
    };
    const onPointerUp = (event: PointerEvent) => {
      gate.accept({kind: 'pointer-up', pointerId: event.pointerId});
    };
    const onWheel = (event: WheelEvent) => {
      /**
       * **平台标明的惯性** ⇒⇒ macOS 的 WKWebView 不给这个字段 ⇒⇒ 读不到就不填 ⇒⇒⇒④
       */
      const momentum = (event as WheelEvent & {momentum?: boolean}).momentum;
      interrupt(gate.accept(toWheel(viewOfTarget(event.target), {momentum})));
    };
    const onBlur = () => {
      gate.accept({kind: 'blur'});
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('compositionstart', onCompositionStart);
    window.addEventListener('compositionend', onCompositionEnd);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('wheel', onWheel, {passive: true});
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('compositionstart', onCompositionStart);
      window.removeEventListener('compositionend', onCompositionEnd);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('blur', onBlur);
    };
  }, [gate]);

  const resume = useCallback(() => {
    gate.resume();
    setInterrupted(false);
  }, [gate]);

  return {
    interrupted,
    inputView: () => gate.inputView(),
    clearInputView: () => gate.clearInputView(),
    resume,
  };
}

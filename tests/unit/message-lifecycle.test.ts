import {it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, createElement, useLayoutEffect, useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {useMessageLifecycle} from '../../src/presentation/messages/useMessageLifecycle';

/**
 * **消息的生命周期适配器** ✓ ⇒⇒ 一次退场用哪一对回调 ✓ ⇒⇒ ⇒④
 *
 * **要回答什么** ⇒⇒ 退场的那一段里，中间的渲染换了回调 ⇒⇒ ⇒④
 * ⇒⇒ 两端（发起退场、收尾）都必须用**同一对** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 那一对可能已经属于**另一个批次** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ ⇒⇒ 收尾叫了它 ⇒⇒ 换上去的那一批就被收走了 ⇒⇒ ⇒④
 */

class FakeKeyframeEffect {
  constructor(readonly target: Element) {}
  getComputedTiming() {
    return {endTime: 50};
  }
}
/** **退场什么时候走完由用例说** ⇒⇒ 中间那一段渲染换得掉 ⇒⇒ ⇒④ */
let endExit: () => void = () => {};
class FakeCSSTransition {
  readonly effect: FakeKeyframeEffect;
  transitionProperty = 'opacity';
  readonly finished: Promise<void>;
  constructor(target: Element) {
    this.effect = new FakeKeyframeEffect(target);
    this.finished = new Promise<void>((done) => {
      endExit = done;
    });
  }
}

/** **用例拿着这个** ⇒⇒ 可以自己发起退场 ⇒⇒ ⇒④ */
const dismissRef: {current: (() => void) | undefined} = {current: undefined};

function Harness(props: {leaving: boolean; onHide: () => void; onExited: () => void}) {
  const elementRef = useRef<HTMLDivElement>(null);
  const dismiss = useMessageLifecycle({
    elementRef,
    leaving: props.leaving,
    onHide: props.onHide,
    onExited: props.onExited,
  });
  useLayoutEffect(() => {
    dismissRef.current = dismiss;
  });
  return createElement('div', {ref: elementRef});
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('KeyframeEffect', FakeKeyframeEffect);
  vi.stubGlobal('CSSTransition', FakeCSSTransition);
  vi.useFakeTimers();
  dismissRef.current = undefined;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('the exit that starts on its own calls the callbacks that started it', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const first: string[] = [];
  const second: string[] = [];
  Element.prototype.getAnimations = function (this: Element) {
    return [new FakeCSSTransition(this)] as unknown as Animation[];
  };
  try {
    await act(async () => {
      root.render(
        createElement(Harness, {leaving: false, onHide: () => {}, onExited: () => first.push('a')}),
      );
    });
    // **退场开始** ⇒⇒ 收尾的回调是这一对的 ⇒⇒ ⇒④
    await act(async () => {
      root.render(
        createElement(Harness, {leaving: true, onHide: () => {}, onExited: () => first.push('a')}),
      );
    });
    // **退场还没走完 ⇒⇒ 中间换了一次渲染** ⇒⇒ 换掉了收尾的回调 ⇒⇒ ⇒④
    await act(async () => {
      root.render(
        createElement(Harness, {leaving: true, onHide: () => {}, onExited: () => second.push('b')}),
      );
    });
    await act(async () => {
      // **退场现在才走完** ⇒⇒ 中间那次换掉的回调就在此刻生效 ⇒⇒ ⇒④
      endExit();
      await Promise.resolve();
    });
    // **开始时那一对的收尾被叫了** ⇒⇒ ⇒④
    expect(first).toEqual(['a']);
    // **后来那一对没有被叫** ⇒⇒ ⇒④
    // **叫了它 ⇒⇒ 换上去的那一批就被收走了** ⇒⇒ ⇒④
    expect(second).toEqual([]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it('the exit that was asked for calls the callbacks that asked for it', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const asked: string[] = [];
  const later: string[] = [];
  let leaving = false;
  Element.prototype.getAnimations = function (this: Element) {
    return [new FakeCSSTransition(this)] as unknown as Animation[];
  };
  const render = (onExited: () => void) =>
    act(async () => {
      root.render(
        createElement(Harness, {
          leaving,
          onHide: () => {
            leaving = true;
          },
          onExited,
        }),
      );
    });
  try {
    await render(() => asked.push('a'));
    // **发起退场** ⇒⇒ 这一对就是这一次的 ⇒⇒ ⇒④
    await act(async () => {
      dismissRef.current?.();
    });
    // **外面把退场标志翻过来** ⇒⇒ 中间换了一次渲染 ⇒⇒ ⇒④
    await render(() => later.push('b'));
    await act(async () => {
      endExit();
      await Promise.resolve();
    });
    // **发起退场那一对收尾** ⇒⇒ ⇒④
    expect(asked).toEqual(['a']);
    // **后来那一对没有被叫** ⇒⇒ ⇒④
    expect(later).toEqual([]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

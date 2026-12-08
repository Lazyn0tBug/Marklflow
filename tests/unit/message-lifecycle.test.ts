import {it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, createElement, useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {useMessageLifecycle} from '../../src/presentation/messages/useMessageLifecycle';

/**
 * **消息的生命周期适配器** ✓ ⇒⇒ 退场那一段谁说了算 ✓ ⇒⇒ ⇒④
 *
 * **要回答什么** ⇒⇒ 退场开始以后、结束以前，中间的那些渲染换了回调 ⇒⇒ ⇒④
 * ⇒⇒ 结束时该叫**开始时那一对**的收尾 ⇒⇒ 不是"此刻最新的那个" ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **为什么** ⇒⇒ 最新那个回调可能已经属于**另一个批次**了 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ ⇒⇒ 叫它 ⇒⇒ 就会把**换上去的那一批**收走 ⇒⇒ ⇒④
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

function Harness(props: {leaving: boolean; onExited: () => void}) {
  const elementRef = useRef<HTMLDivElement>(null);
  useMessageLifecycle({
    elementRef,
    leaving: props.leaving,
    onHide: () => {},
    onExited: props.onExited,
  });
  return createElement('div', {ref: elementRef});
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('KeyframeEffect', FakeKeyframeEffect);
  vi.stubGlobal('CSSTransition', FakeCSSTransition);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('the exit calls the callbacks that started it, not the ones of a later render', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const first: string[] = [];
  const second: string[] = [];
  let element: Element | undefined;
  Element.prototype.getAnimations = function (this: Element) {
    element = this;
    return [new FakeCSSTransition(this)] as unknown as Animation[];
  };
  try {
    await act(async () => {
      root.render(createElement(Harness, {leaving: false, onExited: () => first.push('a')}));
    });
    // **退场开始** ⇒⇒ 收尾的回调是这一对的 ⇒⇒ ⇒④
    await act(async () => {
      root.render(createElement(Harness, {leaving: true, onExited: () => first.push('a')}));
    });
    // **退场还没走完 ⇒⇒ 中间换了一次渲染** ⇒⇒ 换掉了收尾的回调 ⇒⇒ ⇒④
    await act(async () => {
      root.render(createElement(Harness, {leaving: true, onExited: () => second.push('b')}));
    });
    await act(async () => {
      // **退场现在才走完** ⇒⇒ 中间那次换掉的回调就在此刻生效 ⇒⇒ ⇒④
      endExit();
      await Promise.resolve();
    });
    expect(element).toBeDefined();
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

import {it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {InputConflictDialog} from '../../src/components/workspace/InputConflictDialog';
import {INPUT_INTERRUPT_TEXTS} from '../../src/application/messages';

/**
 * **并发输入的打断** ✓ ⇒⇒ 是对话框，不是通知 ⇒⇒ ⇒④（总体设计 §4.3.1、`INV-SYNC-16`）
 */

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const render = () => {
  const onAcknowledge = vi.fn();
  act(() => {
    root.render(
      createElement(InputConflictDialog, {
        title: INPUT_INTERRUPT_TEXTS.title,
        description: INPUT_INTERRUPT_TEXTS.description,
        acknowledgeLabel: INPUT_INTERRUPT_TEXTS.acknowledge,
        onAcknowledge,
      }),
    );
  });
  return onAcknowledge;
};

const button = () =>
  [...document.querySelectorAll('button')].find((node) =>
    node.textContent?.includes(INPUT_INTERRUPT_TEXTS.acknowledge),
  )!;

it('是模态对话框，说清发生了什么', () => {
  render();
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog?.getAttribute('aria-modal')).toBe('true');
  expect(document.body.textContent).toContain(INPUT_INTERRUPT_TEXTS.title);
  expect(document.body.textContent).toContain(INPUT_INTERRUPT_TEXTS.description);
});

it('打开就落在唯一的按钮上，点了就关', () => {
  const onAcknowledge = render();
  expect(document.activeElement).toBe(button());
  act(() => button().click());
  expect(onAcknowledge).toHaveBeenCalledTimes(1);
});

it('ESC 也能关', () => {
  const onAcknowledge = render();
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  });
  expect(onAcknowledge).toHaveBeenCalledTimes(1);
});

import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {RoadmapModal} from '../../src/components/roadmap/RoadmapModal';
import {createNewDocument} from '../../src/core/storage/storage';

/**
 * **版本规划那块看板** ✓ ⇒ ⇒ 它是一个**对话框** ✓ ⇒ ⇒ 不是一块贴在页面上的东西 ✓ ⇒ ⇒ ⇒④
 *
 * **它走的是共用的外壳** ✓ ⇒ ⇒ 于是它有角色 ✓ 有 ESC ✓ 有焦点陷阱 ✓ ⇒ ⇒ ⇒④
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

const open = (onClose: () => void) => {
  act(() => {
    root.render(
      createElement(RoadmapModal, {isOpen: true, onClose, currentDoc: createNewDocument('看板')}),
    );
  });
};

describe('版本规划那块看板', () => {
  it('是对话框，不是通知', () => {
    const onClose = vi.fn();
    open(onClose);
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    // **无障碍名由标题给出** ✓ ⇒ ⇒ 读屏软件念得出它是什么 ✓。
    const title = document.getElementById(dialog!.getAttribute('aria-labelledby')!);
    expect(title?.textContent).toContain('审查看板');
  });

  it('ESC 关上它', () => {
    const onClose = vi.fn();
    open(onClose);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('打开时焦点落在它里面', () => {
    const onClose = vi.fn();
    open(onClose);
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});

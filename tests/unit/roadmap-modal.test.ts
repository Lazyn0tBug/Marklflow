import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {RoadmapModal} from '../../src/components/roadmap/RoadmapModal';
import {createNewDocument} from '@marklflow/engine';

/**
 * **版本规划那块看板** ✓ ⇒⇒ 它是一个**对话框** ✓ ⇒⇒ 不是一块贴在页面上的东西 ✓ ⇒⇒⇒④
 *
 * **它走的是共用的外壳** ✓ ⇒⇒ 于是它有角色 ✓ 有 ESC ✓ 有焦点陷阱 ✓ ⇒⇒⇒④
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
    // **无障碍名由标题给出** ✓ ⇒⇒ 读屏软件念得出它是什么 ✓。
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

  it('实时自检经由注入的 PreviewRendererPort 执行 mathml/svg 双模式校验', async () => {
    const render = vi.fn(async ({document: doc}) => ({
      html: `<p>${doc.options.mathMode}</p>`,
      css: '',
      total: 0,
      diagnosticCount: doc.options.mathMode === 'svg' ? 2 : 0,
    }));
    act(() => {
      root.render(
        createElement(RoadmapModal, {
          isOpen: true,
          onClose: vi.fn(),
          currentDoc: createNewDocument('看板'),
          renderer: {render},
        }),
      );
    });
    const diagTab = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('实时自检'),
    );
    expect(diagTab).toBeTruthy();
    act(() => {
      diagTab!.click();
    });
    const runBtn = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('执行一键验证'),
    );
    expect(runBtn).toBeTruthy();
    await act(async () => {
      runBtn!.click();
      await Promise.resolve();
    });
    expect(render).toHaveBeenCalledTimes(2);
    expect(render.mock.calls.map(([req]) => req.document.options.mathMode)).toEqual([
      'mathml',
      'svg',
    ]);
    expect(document.body.textContent).toContain('mathml：生成 13 字符，警告 0 项');
    expect(document.body.textContent).toContain('svg：生成 10 字符，警告 2 项');
  });
});

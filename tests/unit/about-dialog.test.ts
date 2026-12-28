import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {
  AboutDialog,
  aboutSummary,
  type AboutDialogProps,
} from '../../src/components/about/AboutDialog';

/**
 * **「关于」对话框** ⇒⇒ 取代开发期的 1.0 看板 ⇒⇒ 只给版本、构建、运行环境与许可 ⇒⇒⇒④
 *
 * **走共用的对话框外壳** ⇒⇒ 角色 ✓ ESC ✓ 焦点 ✓ ⇒⇒ **复制版本信息如实报成败** ⇒⇒⇒④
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

const base = (overrides: Partial<AboutDialogProps> = {}): AboutDialogProps => ({
  version: '9.8.7',
  buildCommit: 'abc1234',
  runtime: 'desktop',
  userAgent: 'TestAgent/1.0',
  copyText: vi.fn(async () => true),
  onClose: vi.fn(),
  ...overrides,
});

const open = (props: AboutDialogProps) => {
  act(() => {
    root.render(createElement(AboutDialog, props));
  });
};

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label));

describe('「关于」对话框', () => {
  it('是有名字的模态对话框，打开时焦点在里面', () => {
    open(base());
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!);
    expect(title?.textContent).toContain('关于 MarkFlow');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('显示版本、构建与运行环境，不再有规划或验收清单', () => {
    open(base({runtime: 'web'}));
    const text = document.body.textContent ?? '';
    expect(text).toContain('9.8.7');
    expect(text).toContain('abc1234');
    expect(text).toContain('Web 版');
    expect(text).toContain('MIT');
    expect(text).not.toMatch(/看板|验收|放行|TODO/);
    // userAgent 只进复制的文字 ⇒⇒ 不显示
    expect(text).not.toContain('TestAgent/1.0');
  });

  it('ESC 与关闭按钮都关上它', () => {
    const props = base();
    open(props);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    });
    act(() => button('关闭')!.click());
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('复制的是整段版本信息，成功说已复制', async () => {
    const props = base();
    open(props);
    await act(async () => {
      button('复制版本信息')!.click();
      await Promise.resolve();
    });
    expect(props.copyText).toHaveBeenCalledWith(aboutSummary(props));
    expect(aboutSummary(props)).toContain('内核：TestAgent/1.0');
    expect(document.querySelector('[role="status"]')?.textContent).toBe('已复制');
  });

  it('复制失败时如实说，并提示手动选中', async () => {
    open(base({copyText: vi.fn(async () => false)}));
    await act(async () => {
      button('复制版本信息')!.click();
      await Promise.resolve();
    });
    expect(document.querySelector('[role="status"]')?.textContent).toContain('复制失败');
  });
});

import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {chromeLayout} from '@/src/application/workbench/windowChrome';

/**
 * **没有文档时那两屏也有外框条** ✓（《启动与加载》§5 ✓）⇒⇒ 自绘外框时拖得动、关得掉 ⇒⇒
 * ⇒⇒ "正在初始化"是按分栏比例画的骨架 ⇒⇒ 那句话缩成左栏里一行状态 ✓。
 */
const actions = vi.hoisted(() => ({
  minimize: vi.fn(async () => {}),
  toggleMaximize: vi.fn(async () => {}),
  close: vi.fn(async () => {}),
  isMaximized: vi.fn(async () => false),
  startDragging: vi.fn(async () => {}),
  onResized: vi.fn(async () => () => {}),
}));
vi.mock('@/src/platform/windowChrome', async (original) => ({
  ...(await original<typeof import('@/src/platform/windowChrome')>()),
  windowChromeActions: async () => actions,
}));
vi.mock('@/src/platform/failures', () => ({reportFailure: vi.fn()}));

const {WorkbenchEmpty} = await import('@/src/components/workbench/WorkbenchEmpty');

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.clearAllMocks();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const render = async (loading: boolean, mode: 'custom' | 'native', splitRatio = 0.3) => {
  await act(async () => {
    root.render(
      createElement(WorkbenchEmpty, {
        notices: null,
        messageRegion: null,
        sidebar: createElement('aside', {'data-testid': 'sidebar'}),
        loading,
        onCreate: () => {},
        chrome: chromeLayout(mode, 'app'),
        splitRatio,
      }),
    );
  });
};

it('正在初始化那一屏：外框条、三个窗口按钮、按比例分的两栏、一行状态', async () => {
  await render(true, 'custom', 0.3);
  expect(host.querySelector('header[data-top-bar="true"]')).not.toBeNull();
  expect(host.querySelector('[aria-hidden="true"].pointer-events-none')).not.toBeNull();
  for (const label of ['最小化', '最大化', '关闭'])
    expect(host.querySelector(`button[aria-label="${label}"]`)).not.toBeNull();
  const skeleton = host.querySelector('[data-startup-skeleton="true"]') as HTMLElement;
  expect(skeleton.getAttribute('aria-busy')).toBe('true');
  expect((skeleton.firstElementChild as HTMLElement).style.flexBasis).toBe('30%');
  expect(host.querySelector('[role="status"]')?.textContent).toContain('正在初始化');
  expect(host.querySelector('[data-testid="sidebar"]')).toBeNull();
});

it('没有打开文件那一屏：同一条外框条，外加侧栏与新建入口', async () => {
  await render(false, 'custom');
  expect(host.querySelector('header[data-top-bar="true"]')).not.toBeNull();
  expect(host.querySelector('button[aria-label="关闭"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="sidebar"]')).not.toBeNull();
  expect(host.textContent).toContain('新建独立文档');
  expect(host.querySelector('[data-startup-skeleton]')).toBeNull();
});

it('按住外框条拖窗口，双击最大化；按在按钮上不拖', async () => {
  await render(true, 'custom');
  const header = host.querySelector('header') as HTMLElement;
  act(() => {
    header.dispatchEvent(new MouseEvent('mousedown', {bubbles: true, button: 0, detail: 1}));
  });
  expect(actions.startDragging).toHaveBeenCalledTimes(1);
  act(() => {
    header.dispatchEvent(new MouseEvent('mousedown', {bubbles: true, button: 0, detail: 2}));
  });
  expect(actions.toggleMaximize).toHaveBeenCalledTimes(1);
  act(() => {
    host
      .querySelector('button[aria-label="关闭"]')!
      .dispatchEvent(new MouseEvent('mousedown', {bubbles: true, button: 0, detail: 1}));
  });
  expect(actions.startDragging).toHaveBeenCalledTimes(1);
});

it('原生外框：不画窗口按钮、不拖、不画四周那条边，且外框内缩为 0px', async () => {
  await render(true, 'custom');
  expect(document.documentElement.style.getPropertyValue('--mf-frame-inset')).toBe('2px');
  await render(true, 'native');
  expect(document.documentElement.style.getPropertyValue('--mf-frame-inset')).toBe('0px');
  expect(host.querySelector('button[aria-label="关闭"]')).toBeNull();
  expect(host.querySelector('[aria-hidden="true"].pointer-events-none')).toBeNull();
  act(() => {
    host
      .querySelector('header')!
      .dispatchEvent(new MouseEvent('mousedown', {bubbles: true, button: 0, detail: 1}));
  });
  expect(actions.startDragging).not.toHaveBeenCalled();
});

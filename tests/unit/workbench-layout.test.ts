// @vitest-environment node
import {it, expect} from 'vitest';
import {
  initialLayoutState,
  layoutView,
  togglePane,
  type LayoutState,
} from '../../src/application/workbench/layout';

/**
 * **布局的纯规则** ✓ ⇒⇒ 纯模块 ⇒⇒ 直接调 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §10 ⇒⇒ ⇒④
 *
 * **判别力** ⇒⇒ 每条规则都有一条例外 ⇒⇒ 改回去就红 ⇒⇒ ⇒④
 */

const layout = (overrides: Partial<LayoutState> = {}): LayoutState => ({
  ...initialLayoutState(),
  ...overrides,
});

it('宽屏：三个面板都在，可见的有三个，焦点不影响显隐', () => {
  const view = layoutView(layout(), false);
  expect(view.sidebarVisible).toBe(true);
  expect(view.editorShown).toBe(true);
  expect(view.previewShown).toBe(true);
  expect(view.visibleCount).toBe(3);
  expect(view.sidebarTakesAll).toBe(false);
  // **焦点只决定窄屏显示哪一侧** ⇒⇒ 宽屏两个都在 ⇒⇒ ⇒④
  expect(view.displayedView).toBe('editor');
  expect(view.editorOn).toBe(true);
  expect(view.previewOn).toBe(true);
});

it('窄屏：两个都在的时候只显示焦点那一侧', () => {
  const view = layoutView(layout({focusedView: 'preview'}), true);
  expect(view.editorShown).toBe(false);
  expect(view.previewShown).toBe(true);
  expect(view.displayedView).toBe('preview');
  // **按钮点亮的是显示的那一个** ⇒⇒ ⇒④
  expect(view.previewOn).toBe(true);
  expect(view.editorOn).toBe(false);
  // **窄屏的左栏是临时的那一份** ⇒⇒ 宽屏的偏好不动 ⇒⇒ ⇒④
  expect(view.sidebarVisible).toBe(false);
});

it('窄屏不改写用户的显隐意图：显式关掉的那一个仍然关着', () => {
  const view = layoutView(layout({editorVisible: false}), true);
  expect(view.editorChosen).toBe(false);
  expect(view.editorShown).toBe(false);
  expect(view.previewShown).toBe(true);
  // **显示的是还开着的那一个** ⇒⇒ ⇒④
  expect(view.displayedView).toBe('preview');
});

it('宽屏的开关：关掉一个，最后一个不能关', () => {
  const both = layout();
  // **关掉预览** ⇒⇒ 可见的还有两个 ⇒⇒ ⇒④
  const withoutPreview = togglePane(both, 'preview', false);
  expect(withoutPreview.previewVisible).toBe(false);
  expect(withoutPreview.editorVisible).toBe(true);
  expect(withoutPreview.sidebarOpen).toBe(true);

  // **再关掉编辑器** ⇒⇒ 还有左栏 ⇒⇒ 关得掉 ⇒⇒ ⇒④
  const onlySidebar = togglePane(withoutPreview, 'editor', false);
  expect(onlySidebar.editorVisible).toBe(false);

  // **最后���个不能关** ⇒⇒ 关掉就一个都不剩 ⇒⇒ ⇒④
  const blocked = togglePane(onlySidebar, 'sidebar', false);
  expect(blocked).toBe(onlySidebar);
  expect(blocked.sidebarOpen).toBe(true);
});

it('宽屏的开关：关着的那个点一下就回来', () => {
  const hidden = layout({previewVisible: false});
  const back = togglePane(hidden, 'preview', false);
  expect(back.previewVisible).toBe(true);
  // **别的位不动** ⇒⇒ ⇒④
  expect(back.editorVisible).toBe(hidden.editorVisible);
  expect(back.sidebarOpen).toBe(hidden.sidebarOpen);
  expect(back.focusedView).toBe(hidden.focusedView);
});

it('窄屏的开关是切换而不是叠加：点哪一个显示哪一个', () => {
  const start = layout({focusedView: 'editor'});
  const toPreview = togglePane(start, 'preview', true);
  expect(toPreview.focusedView).toBe('preview');
  // **显隐意图没被改写** ⇒⇒ 窄屏不关任何东西 ⇒⇒ ⇒④
  expect(toPreview.editorVisible).toBe(true);
  expect(toPreview.previewVisible).toBe(true);
  expect(toPreview.sidebarOpen).toBe(true);

  const back = togglePane(toPreview, 'editor', true);
  expect(back.focusedView).toBe('editor');
});

it('窄屏的开关：被显式关掉的那个被叫回来', () => {
  const hidden = layout({editorVisible: false});
  const back = togglePane(hidden, 'editor', true);
  expect(back.editorVisible).toBe(true);
  expect(back.focusedView).toBe('editor');
});

it('窄屏的左栏只动窄屏那一份', () => {
  const start = layout();
  const opened = togglePane(start, 'sidebar', true);
  expect(opened.narrowSidebarOpen).toBe(true);
  // **宽屏的偏好不动** ⇒⇒ 变宽后左栏照旧 ⇒⇒ ⇒④
  expect(opened.sidebarOpen).toBe(true);
  const closed = togglePane(opened, 'sidebar', true);
  expect(closed.narrowSidebarOpen).toBe(false);
});

it('窄屏下左栏占满整宽', () => {
  const view = layoutView(layout({narrowSidebarOpen: true}), true);
  expect(view.sidebarVisible).toBe(true);
  expect(view.sidebarTakesAll).toBe(true);
});

it('左栏是唯一可见的时候它占满整宽', () => {
  const view = layoutView(layout({editorVisible: false, previewVisible: false}), false);
  expect(view.sidebarTakesAll).toBe(true);
  expect(view.editorShown).toBe(false);
  expect(view.previewShown).toBe(false);
});

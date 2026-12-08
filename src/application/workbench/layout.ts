/**
 * **工作台的布局：状态与纯规则** ✓ ⇒⇒ 纯模块 ⇒⇒ 可单测 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §10 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 容器只管状态与转换 ⇒⇒ 规则在这里 ⇒⇒ 上层只发操作、不自己判断 ⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 布局存**用户的显隐意图** ⇒⇒ "屏幕上现在有什么"每次按当下的宽度算 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **显隐的三个位与"显示哪一个"是两回事** ⇒⇒ 前者存状态 ⇒⇒ 后者是派生 ⇒⇒ ⇒④
 *
 * **什么必须成立** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 宽屏下最后一个可见的面板不能被关掉 ⇒⇒ 关掉它就一个都不剩 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 窄屏不改写用户的显隐意图 ⇒⇒ 窄屏只决定显示哪一侧 ⇒⇒ 变宽后回到并排 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 窄不窄是**读数**（测量层 §2.1：不存）⇒⇒ 这里只当参数 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 面板几何不进这里 ⇒⇒ 它只用来写样式 ⇒⇒ ⇒④
 */

/** **三个可显隐的面板** ✓ ⇒⇒ ⇒④ */
export type Pane = 'sidebar' | 'editor' | 'preview';

/**
 * **用户的显隐意图** ✓ ⇒⇒ ⇒④
 *
 * **为什么宽屏与窄屏的左栏分开** ⇒⇒ 窄屏的左栏是临时的（窗口一宽就没了）⇒⇒ 与宽屏的偏好不是一回事 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **一个字段存不下两件事** ⇒⇒ 分开 ⇒⇒ ⇒④
 */
export interface LayoutState {
  /** 宽屏的左栏 ✓ ⇒⇒ 用户的显隐选择 ⇒⇒ ⇒④ */
  readonly sidebarOpen: boolean;
  /** 窄屏的左栏 ✓ ⇒⇒ 临时的 ⇒⇒ 与宽屏的偏好分开 ⇒⇒ ⇒④ */
  readonly narrowSidebarOpen: boolean;
  /** 编辑器 ✓ ⇒⇒ 用户显式关掉的就是关着 ⇒⇒ ⇒④ */
  readonly editorVisible: boolean;
  /** 预览 ✓ ⇒⇒ 同上 ⇒⇒ ⇒④ */
  readonly previewVisible: boolean;
  /** **焦点在哪一侧** ✓ ⇒⇒ 窄屏时显示那一侧 ⇒⇒ ⇒④ */
  readonly focusedView: 'editor' | 'preview';
}

/** **布局的初始状态** ✓ ⇒⇒ 三个面板都在、焦点在编辑器 ⇒⇒ ⇒④ */
export function initialLayoutState(): LayoutState {
  return {
    sidebarOpen: true,
    narrowSidebarOpen: false,
    editorVisible: true,
    previewVisible: true,
    focusedView: 'editor',
  };
}

/**
 * **派生出来的布局** ✓ ⇒⇒ "屏幕上现在有什么" ⇒⇒ ⇒④
 *
 * **为什么是派生而不是状态** ⇒⇒ 它依赖"窄不窄" ⇒⇒ 那是读数 ⇒⇒ 读数不存 ⇒⇒ ⇒④（`INV-WB-9` ✓）
 */
export interface LayoutView {
  /** 窄不窄 ✓ ⇒⇒ 那一次读数 ⇒⇒ ⇒④ */
  readonly narrow: boolean;
  /** 左栏现在可见吗 ✓ ⇒⇒ 窄屏看窄屏的那一份、宽屏看宽屏的那一份 ⇒⇒ ⇒④ */
  readonly sidebarVisible: boolean;
  /** 编辑器**被选中**了吗 ✓ ⇒⇒ 用户的显隐意图 ⇒⇒ ⇒④ */
  readonly editorChosen: boolean;
  /** 预览**被选中**了吗 ✓ ⇒⇒ ⇒④ */
  readonly previewChosen: boolean;
  /** 编辑器**在屏幕上**吗 ✓ ⇒⇒ 窄屏时只有一侧在 ⇒⇒ ⇒④ */
  readonly editorShown: boolean;
  /** 预览**在屏幕上**吗 ✓ ⇒⇒ ⇒④ */
  readonly previewShown: boolean;
  /** 按钮点亮哪一个 ✓ ⇒⇒ 宽屏是"开没开"、窄屏是"显示的是不是它" ⇒⇒ ⇒④ */
  readonly editorOn: boolean;
  readonly previewOn: boolean;
  /** 窄屏下显示的是哪一侧 ✓ ⇒⇒ ⇒④ */
  readonly displayedView: 'editor' | 'preview';
  /** 窄屏下左栏占满整宽 ✓ ⇒⇒ 此时内容区不并排 ⇒⇒ ⇒④ */
  readonly sidebarTakesAll: boolean;
  /** 可见的有几个 ✓ ⇒⇒ 最后一个不能被关掉 ⇒⇒ ⇒④ */
  readonly visibleCount: number;
}

/**
 * **算出屏幕上的布局** ✓ ⇒⇒ 纯的 ⇒⇒ ⇒④
 *
 * **参数是读数** ⇒⇒ 窄不窄由外面给 ⇒⇒ 这里不存 ⇒⇒ ⇒④（`INV-WB-9` ✓）
 */
export function layoutView(layout: LayoutState, narrow: boolean): LayoutView {
  /**
   * **窄屏一次只显示一个视图** ✓ ⇒⇒ 两个都在就挑一侧 ⇒⇒ ⇒④（设计 §6 ✓）
   */
  const single = narrow && layout.editorVisible && layout.previewVisible;
  const displayedView: 'editor' | 'preview' =
    layout.editorVisible && layout.previewVisible
      ? layout.focusedView
      : layout.editorVisible
        ? 'editor'
        : 'preview';
  const editorShown = single ? displayedView === 'editor' : layout.editorVisible;
  const previewShown = single ? displayedView === 'preview' : layout.previewVisible;
  const sidebarVisible = narrow ? layout.narrowSidebarOpen : layout.sidebarOpen;
  return {
    narrow,
    sidebarVisible,
    editorChosen: layout.editorVisible,
    previewChosen: layout.previewVisible,
    editorShown,
    previewShown,
    editorOn: narrow ? displayedView === 'editor' : layout.editorVisible,
    previewOn: narrow ? displayedView === 'preview' : layout.previewVisible,
    displayedView,
    sidebarTakesAll:
      sidebarVisible && (narrow || (!layout.editorVisible && !layout.previewVisible)),
    visibleCount:
      Number(sidebarVisible) + Number(layout.editorVisible) + Number(layout.previewVisible),
  };
}

/**
 * **点一下那个开关会怎样** ✓ ⇒⇒ 纯的 ⇒⇒ 可单测 ⇒⇒ ⇒④
 *
 * **宽屏** ⇒⇒ 开关是**并排**的 ⇒⇒ 关掉一个 ⇒⇒ 但最后一个不能关 ⇒⇒ ⇒④
 * **窄屏** ⇒⇒ 开关是**切换**的 ⇒⇒ 点哪一个就显示哪一个 ⇒⇒ ⇒④
 */
export function togglePane(layout: LayoutState, pane: Pane, narrow: boolean): LayoutState {
  if (narrow) {
    switch (pane) {
      case 'sidebar':
        return {...layout, narrowSidebarOpen: !layout.narrowSidebarOpen};
      case 'editor':
        /**
         * **被显式关掉的那一个被叫回来** ⇒⇒ 窄屏是切换、不是叠加 ⇒⇒ ⇒④
         */
        return {...layout, focusedView: 'editor', editorVisible: true};
      case 'preview':
        return {...layout, focusedView: 'preview', previewVisible: true};
    }
  }
  const view = layoutView(layout, narrow);
  switch (pane) {
    case 'sidebar':
      /**
       * **最后一个可见的不能关** ⇒⇒ 关掉它就一个都不剩 ⇒⇒ ⇒④
       */
      if (!layout.sidebarOpen || view.visibleCount > 1)
        return {...layout, sidebarOpen: !layout.sidebarOpen};
      return layout;
    case 'editor':
      if (!layout.editorVisible || view.visibleCount > 1)
        return {...layout, editorVisible: !layout.editorVisible};
      return layout;
    case 'preview':
      if (!layout.previewVisible || view.visibleCount > 1)
        return {...layout, previewVisible: !layout.previewVisible};
      return layout;
  }
}

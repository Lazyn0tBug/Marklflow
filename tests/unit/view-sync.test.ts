// @vitest-environment node
import {it, expect} from 'vitest';
import {
  createViewSync,
  type EditorMeasure,
  type ViewSyncPorts,
} from '../../src/application/sync/viewSync';
import type {PreviewBlock} from '../../src/application/layout/readings';

/**
 * **位置同步** ✓ ⇒⇒ 纯模块 ⇒⇒ 单测即可 ⇒⇒⇒④（总体设计 §4.3.3、§4.3.6）
 *
 * **假的两栏** ⇒⇒ 编辑器一行 20 像素，第 10 行起每 5 行一章 ⇒⇒ 预览每 4 行一块 ⇒⇒⇒④
 * ⇒⇒ 放置会真的改变"视口"，测量读的是当前视口 ⇒⇒ 这样断言的是结果，不是调用顺序 ⇒⇒⇒④
 */
function panes() {
  const editor = {line: 1, pixel: 0, height: 30};
  let preview: PreviewBlock | null = {start: 1, end: 4},
    previewVisible = true,
    editorVisible = true,
    docId: string | null = null;
  const calls: string[] = [];
  const blockOf = (line: number): PreviewBlock => {
    const start = Math.floor((line - 1) / 4) * 4 + 1;
    return {start, end: start + 3};
  };
  const chapterOf = (line: number) => (line < 10 ? null : 'h' + Math.floor((line - 10) / 5));
  const ports: ViewSyncPorts = {
    /**
     * **当前是哪份文档** ⇒⇒ 假端口答 ⇒⇒⇒④
     *
     * **怎么答** ⇒⇒ 测试改 `docId` 就是换文档 ⇒⇒⇒④
     */
    currentDocId: () => docId,
    measureEditor: (): EditorMeasure | null => {
      calls.push('measureEditor');
      if (!editorVisible) return null;
      return {
        line: editor.line,
        pixel: editor.pixel,
        chapter: chapterOf(editor.line + Math.floor(editor.height / 2)),
      };
    },
    measurePreview: () => {
      calls.push('measurePreview');
      return previewVisible ? preview : null;
    },
    placeEditor: (line, pixel) => {
      calls.push(`placeEditor:${line}:${pixel}`);
      if (!editorVisible) return;
      editor.line = line;
      editor.pixel = Math.min(pixel, 19);
    },
    chapterAt: (line) => chapterOf(line),
    alignPreview: (line) => {
      calls.push(`alignPreview:${line}`);
      if (!previewVisible) return false;
      preview = blockOf(line);
      return true;
    },
  };
  return {
    ports,
    calls,
    editor,
    /** **换到哪份文档** ⇒⇒ 端口这样答 ⇒⇒⇒④ */
    switchDoc(id: string) {
      docId = id;
    },
    /** 用户在编辑器里滚到某处 ⇒⇒ */
    userEditor(line: number, pixel = 0) {
      editor.line = line;
      editor.pixel = pixel;
    },
    /** 用户在预览里滚到含某行的块 ⇒⇒ */
    userPreview(line: number) {
      preview = blockOf(line);
    },
    preview: () => preview,
    hidePreview(hidden: boolean) {
      previewVisible = !hidden;
    },
    /** 编辑器那一栏被隐藏 ⇒⇒ 量不到、放不了 ⇒⇒ */
    hideEditor(hidden: boolean) {
      editorVisible = !hidden;
    },
  };
}

/** 一份已经就绪的文档 ⇒⇒ 端口答哪一份、内容同步成立、结算一次 ⇒⇒ */
function ready(docId = 'a') {
  const view = panes();
  const sync = createViewSync(view.ports);
  view.switchDoc(docId);
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  view.calls.length = 0;
  return {view, sync};
}

it('事实每个 docId 一份，只有五个字段；没记过的文档给文首', () => {
  const {sync} = ready();
  expect(Object.keys(sync.truth('a')).sort()).toEqual([
    'block',
    'chapter',
    'docId',
    'line',
    'pixel',
  ]);
  expect(sync.truth('never')).toEqual({
    docId: 'never',
    line: 1,
    pixel: 0,
    block: null,
    chapter: null,
  });
});

it('用户滚动编辑器：量编辑器写事实，预览对齐编辑器的行，再量预览的块（INV-SYNC-18）', () => {
  const {view, sync} = ready();
  view.userEditor(22, 7);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  const result = sync.settle();
  expect(result.placed).toEqual(['preview']);
  expect(sync.truth('a')).toMatchObject({line: 22, pixel: 7, block: {start: 21, end: 24}});
  expect(view.preview()).toEqual({start: 21, end: 24});
});

it('用户滚动预览：编辑器放到块起始行，预览不被拉回（INV-SYNC-18）', () => {
  const {view, sync} = ready();
  view.userPreview(30);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  const result = sync.settle();
  expect(result.placed).toEqual(['editor']);
  expect(view.calls).toContain('placeEditor:29:0');
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
  expect(sync.truth('a')).toMatchObject({line: 29, pixel: 0, block: {start: 29, end: 32}});
});

it('同一帧先欠对齐、用户又滚了预览：编辑器跟用户的块，末段对齐不把预览拽回（CI-31 四现矩阵）', () => {
  const {view, sync} = ready();
  // 导航欠下一次预览对齐 ⇒⇒ **同一帧**用户又滚了预览 ⇒⇒ 用户意图更新 ⇒⇒ 欠账顺延 ✓。
  sync.dispatch({type: 'navigated', line: 45});
  view.userPreview(30);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  const result = sync.settle();
  expect(result.placed).toEqual(['editor']);
  expect(view.calls).toContain('placeEditor:29:0');
  // **末段的对齐不得把预览拽回块顶** ✓ ⇒⇒ 那会违反"预览是用户手里那一栏" ✓
  // ⇒⇒ 用户放手后的下一帧，欠着的对齐自然补上 ✓。
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
});

it('视图不写事实：事件不带位置，事实在触发时经端口测量（INV-SYNC-15）', () => {
  const {view, sync} = ready();
  view.userEditor(40);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  /**
   * **触发时就量** ⇒⇒ 事实记的是读者那一刻的位置 ⇒⇒⇒④
   *
   * **为什么不能留到帧末** ⇒⇒ 布局一变浏览器会把光标滚回来 ⇒⇒⇒④
   * ⇒⇒ 帧末再量 ⇒⇒ 量到的是浏览器改过的位置 ⇒⇒ 读者的滚动就被撤掉 ⇒⇒⇒④
   */
  expect(view.calls).toEqual(['measureEditor']);
  expect(sync.truth('a').line).toBe(40);
});

it('同一拍里两栏都滚过：帧末写的是最后那条用户意图', () => {
  const {view, sync} = ready();
  view.userEditor(40);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  view.userPreview(70);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  sync.settle();
  /** **后到的是预览** ⇒⇒ 编辑器落到预览那一块的开头 ⇒⇒⇒④ */
  expect(view.calls).toContain('placeEditor:69:0');
  expect(sync.truth('a')).toMatchObject({line: 69, block: {start: 69, end: 72}});
});

it('同一帧的多次滚动只结算一次（INV-SYNC-6）', () => {
  const {view, sync} = ready();
  for (const line of [12, 16, 20]) {
    view.userEditor(line);
    sync.dispatch({type: 'scrolled', view: 'editor'});
  }
  sync.settle();
  expect(view.calls.filter((call) => call.startsWith('alignPreview'))).toEqual(['alignPreview:20']);
});

it('没有事件就什么都不做', () => {
  const {view, sync} = ready();
  expect(sync.settle()).toEqual({placed: [], chapterChanged: false});
  expect(view.calls).toEqual([]);
});

it('内容同步不成立：预览不被对齐，预览上的滚动不追认；block 失效（INV-SYNC-11、17）', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'content-synced', synced: false});
  expect(sync.truth('a').block).toBeNull();
  expect(sync.ready()).toBe(false);
  view.userPreview(50);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  sync.settle();
  expect(view.calls).toEqual([]);
  expect(sync.truth('a').line).toBe(1);
});

it('不 ready 时编辑器上的滚动照样记进事实；ready 后预览按事实对齐，不追认期间的预览滚动（INV-SYNC-17）', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'content-synced', synced: false});
  view.userEditor(33);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  sync.settle();
  expect(sync.truth('a').line).toBe(33);
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
  view.userPreview(80);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(view.preview()).toEqual({start: 33, end: 36});
  expect(sync.truth('a')).toMatchObject({line: 33, block: {start: 33, end: 36}});
  expect(sync.ready()).toBe(true);
});

it('重复告知"内容同步成立"不会反复对齐预览', () => {
  const {view, sync} = ready();
  view.userPreview(60);
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(view.calls).toEqual([]);
  expect(view.preview()).toEqual({start: 57, end: 60});
});

it('编辑：记进事实，内容同步随即不成立，block 失效，预览等新产物（INV-SYNC-12 的那一帧）', () => {
  const {view, sync} = ready();
  view.userEditor(18);
  sync.dispatch({type: 'edited'});
  expect(sync.truth('a').block).toBeNull();
  expect(sync.ready()).toBe(false);
  sync.settle();
  expect(sync.truth('a').line).toBe(18);
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(view.preview()).toEqual({start: 17, end: 20});
});

it('导航：量已经放好的编辑器写事实，预览对齐；不记目标（INV-SYNC-2、10）', () => {
  const {view, sync} = ready();
  view.userEditor(45);
  sync.dispatch({type: 'navigated', line: 45});
  sync.settle();
  expect(sync.truth('a').line).toBe(45);
  expect(view.preview()).toEqual({start: 45, end: 48});
});

it('编辑器隐藏时导航：事实记导航目标，预览落到目标块，章节跟到目标', () => {
  const {view, sync} = ready();
  view.hideEditor(true);
  sync.dispatch({type: 'navigated', line: 45});
  const result = sync.settle();
  expect(sync.truth('a')).toMatchObject({line: 45, pixel: 0, chapter: 'h7'});
  expect(view.preview()).toEqual({start: 45, end: 48});
  expect(result.placed).toEqual(['preview']);
  expect(result.chapterChanged).toBe(true);
});

it('编辑器隐藏且同步关着时导航：预览是唯一那一栏，仍落到目标', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'sync-enabled', enabled: false});
  sync.settle();
  view.hideEditor(true);
  sync.dispatch({type: 'navigated', line: 45});
  sync.settle();
  expect(view.preview()).toEqual({start: 45, end: 48});
});

it('编辑器在场、同步关着时导航：只动编辑器，预览待在原处', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'sync-enabled', enabled: false});
  sync.settle();
  view.userEditor(45);
  sync.dispatch({type: 'navigated', line: 45});
  sync.settle();
  expect(view.preview()).toEqual({start: 1, end: 4});
});

it('编辑器隐藏、预览未就绪时导航：就绪后预览落到目标', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'content-synced', synced: false});
  view.hideEditor(true);
  sync.dispatch({type: 'navigated', line: 45});
  sync.settle();
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(view.preview()).toEqual({start: 45, end: 48});
});

it('编辑器隐藏、同步关着、预览未就绪时导航后换了文档：命令不带到新文档', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'sync-enabled', enabled: false});
  sync.dispatch({type: 'content-synced', synced: false});
  view.hideEditor(true);
  sync.dispatch({type: 'navigated', line: 45});
  sync.settle();
  view.switchDoc('b');
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
});

it('编辑器隐藏时滚预览：事实的行跟块走，章节按块的起始行算', () => {
  const {view, sync} = ready();
  view.hideEditor(true);
  view.userPreview(40);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  const result = sync.settle();
  expect(sync.truth('a')).toMatchObject({line: 37, chapter: 'h5'});
  expect(result.chapterChanged).toBe(true);
});

it('编辑器隐藏时滚预览、还在同一章：不报章节变化', () => {
  const {view, sync} = ready();
  view.hideEditor(true);
  // 第 45 行与第 49 行起的两块都在第 7 章（45–49 行）
  view.userPreview(45);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  sync.settle();
  view.userPreview(49);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  expect(sync.settle().chapterChanged).toBe(false);
});

it('编辑器在场时滚预览：章节仍按编辑器视口中心量，不用块的起始行', () => {
  const {view, sync} = ready();
  view.userPreview(40);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  sync.settle();
  // 编辑器被放到第 37 行 ⇒⇒ 视口中心约在第 52 行 ⇒⇒ 第 8 章
  expect(sync.truth('a').chapter).toBe('h8');
});

it('预览未就绪时导航：就绪后预览按事实落位', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'content-synced', synced: false});
  view.userEditor(45);
  sync.dispatch({type: 'navigated', line: 45});
  sync.settle();
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(view.preview()).toEqual({start: 45, end: 48});
});

it('编辑器自身几何变了：应用不替它放位置，只重量章节（INV-SYNC-13、9）', () => {
  const {view, sync} = ready();
  view.userEditor(20, 9);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  sync.settle();
  view.calls.length = 0;
  // **几何变了 ⇒⇒ 同样的像素对着另一行** ⇒⇒ 视口高度也变了 ⇒⇒ 中心换章 ⇒⇒
  view.userEditor(23, 2);
  view.editor.height = 50;
  sync.dispatch({type: 'editor-reshaped'});
  const result = sync.settle();
  /**
   * **放回是编辑器面板自己的事** ⇒⇒ 应用不重复写一遍 ⇒⇒⇒④（`INV-SYNC-13` ✓）
   */
  expect(view.calls.some((call) => call.startsWith('placeEditor'))).toBe(false);
  expect(sync.truth('a')).toMatchObject({line: 20, pixel: 9});
  expect(result.chapterChanged).toBe(true);
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
});

it('同一帧里用户在滚编辑器时，几何变化不覆盖用户的位置', () => {
  const {view, sync} = ready();
  view.userEditor(26);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  sync.dispatch({type: 'editor-reshaped'});
  sync.settle();
  expect(view.calls.some((call) => call.startsWith('placeEditor'))).toBe(false);
  expect(sync.truth('a').line).toBe(26);
});

it('章节只在变了时报告', () => {
  const {view, sync} = ready();
  view.userEditor(2);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  expect(sync.settle().chapterChanged).toBe(false);
  view.userEditor(20);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  expect(sync.settle().chapterChanged).toBe(true);
});

it('预览隐藏时欠着放置，位置同步不 ready；重新可对齐后按事实落位（INV-SYNC-18）', () => {
  const {view, sync} = ready();
  view.hidePreview(true);
  view.userEditor(14);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  sync.settle();
  expect(sync.ready()).toBe(false);
  view.hidePreview(false);
  sync.dispatch({type: 'preview-alignable'});
  sync.settle();
  expect(view.preview()).toEqual({start: 13, end: 16});
  expect(sync.ready()).toBe(true);
});

it('同步关闭：编辑器照样记事实，预览不动，预览滚动不带编辑器；打开后预览对齐', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'sync-enabled', enabled: false});
  view.userEditor(40);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  sync.settle();
  expect(sync.truth('a').line).toBe(40);
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
  view.userPreview(70);
  sync.dispatch({type: 'scrolled', view: 'preview'});
  sync.settle();
  expect(view.calls.some((call) => call.startsWith('placeEditor'))).toBe(false);
  sync.dispatch({type: 'sync-enabled', enabled: true});
  sync.settle();
  expect(view.preview()).toEqual({start: 37, end: 40});
});

it('切换文档：原文档的事实原样留着；切回来两栏按它放置（INV-SYNC-1）', () => {
  const {view, sync} = ready('a');
  view.userEditor(31, 4);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  sync.settle();
  const kept = sync.truth('a');

  view.switchDoc('b');
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(sync.truth('b').line).toBe(1);
  view.userEditor(9);
  sync.dispatch({type: 'scrolled', view: 'editor'});
  sync.settle();
  expect(sync.truth('a')).toEqual(kept);

  view.calls.length = 0;
  view.switchDoc('a');
  sync.settle();
  expect(view.calls).toContain('placeEditor:31:4');
  expect(view.calls.some((call) => call.startsWith('alignPreview'))).toBe(false);
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(view.preview()).toEqual({start: 29, end: 32});
});

it('就绪时先量编辑器：欠着期间编辑器动过而没有送进来，预览也按当前位置对齐（INV-SYNC-10、17）', () => {
  const {view, sync} = ready();
  sync.dispatch({type: 'content-synced', synced: false});
  // **编辑器动了，但没有 scrolled 送进来** ⇒⇒ 例如输入视图为空时的滚动 ⇒⇒
  view.userEditor(53);
  sync.dispatch({type: 'content-synced', synced: true});
  sync.settle();
  expect(sync.truth('a').line).toBe(53);
  expect(view.preview()).toEqual({start: 53, end: 56});
});

// @vitest-environment node
import {it, expect} from 'vitest';
import {
  DEFAULT_EDITOR_THEME_PREFERENCE,
  DEFAULT_TYPOGRAPHY_PREFERENCES,
} from '../../src/application/workbench/preferencesPort';
import {
  checkWorkbenchInvariants,
  initialWorkbenchState,
  reduceWorkbench,
  type WorkbenchOperation,
  type WorkbenchState,
} from '../../src/application/workbench/state';
import {createWorkbenchStore} from '../../src/application/workbench/store';
import type {DocumentRecord} from '@marklflow/engine/model';

/**
 * **工作台容器：A 阶段** ✓ ⇒⇒ 纯模块 ⇒⇒ 直接调 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-and-document-2026-12-20.md) §6、§8 ⇒⇒⇒④
 */

function doc(id: string, revision = 1): DocumentRecord {
  return {
    id,
    revision,
    markdown: `# ${id}`,
    meta: {
      title: id,
      createdAt: 0,
      updatedAt: 0,
    },
    options: {mathMode: 'mathml', paperSize: 'a4', imageQuality: 1},
  } as unknown as DocumentRecord;
}

function apply(state: WorkbenchState, ...operations: WorkbenchOperation[]): WorkbenchState {
  return operations.reduce(reduceWorkbench, state);
}

it('文档库：加载整个换掉，打开移到最前，存下去原位替换，删掉去掉', () => {
  const a = doc('a'),
    b = doc('b'),
    c = doc('c');
  let state = initialWorkbenchState();
  state = apply(state, {type: 'library.loaded', documents: [a, b]});
  expect(state.library.map((entry) => entry.id)).toEqual(['a', 'b']);

  state = apply(state, {type: 'library.opened', doc: c});
  expect(state.library.map((entry) => entry.id)).toEqual(['c', 'a', 'b']);

  // **再打开同一份 ⇒⇒ 先去掉旧的 ⇒⇒ 不会留两份** ⇒⇒⇒④
  state = apply(state, {type: 'library.opened', doc: c});
  expect(state.library.map((entry) => entry.id)).toEqual(['c', 'a', 'b']);

  const stored = doc('b', 2);
  state = apply(state, {type: 'library.stored', doc: stored});
  expect(state.library.map((entry) => entry.id)).toEqual(['c', 'a', 'b']);
  expect(state.library[2]?.revision).toBe(2);

  state = apply(state, {type: 'library.removed', id: 'a'});
  expect(state.library.map((entry) => entry.id)).toEqual(['c', 'b']);
});

it('档位表：设了就是那一份，去掉就没有了', () => {
  let state = initialWorkbenchState();
  state = apply(state, {type: 'mode.set', id: 'a', mode: 'a4'});
  expect(state.previewModes.get('a')).toBe('a4');
  expect(state.previewModes.get('b')).toBeUndefined();
  state = apply(state, {type: 'mode.dropped', id: 'a'});
  expect(state.previewModes.size).toBe(0);
});

it('不变量：文档库不留两份，档位表的键都是打开着的文档', () => {
  const state = apply(
    initialWorkbenchState(),
    {type: 'library.loaded', documents: [doc('a'), doc('a')]},
    {type: 'mode.set', id: 'a', mode: 'flow'},
    {type: 'mode.set', id: 'zzz', mode: 'flow'},
  );
  const failures = checkWorkbenchInvariants(state, ['a']);
  // **文档库里有两份 ⇒⇒ 说得清是哪一条** ⇒⇒⇒④
  expect(failures.some((text) => text.includes('两份'))).toBe(true);
  // **档位表里有没打开的文档 ⇒⇒ 说得清是哪一条** ⇒⇒⇒④
  expect(failures.some((text) => text.includes('没打开'))).toBe(true);
  // **档位值不对 ⇒⇒ 说得清是哪一条** ⇒⇒⇒④
  // **类型管得了它** ⇒⇒ 这条查的是**从外面进来**的值（存下来的、别处塞的）⇒⇒⇒④
  const badMode = apply(initialWorkbenchState(), {
    type: 'mode.set',
    id: 'a',
    mode: 'pdf' as unknown as 'flow',
  });
  expect(checkWorkbenchInvariants(badMode, ['a']).some((text) => text.includes('档位不对'))).toBe(
    true,
  );

  // **都合规矩 ⇒⇒ 没有话说** ⇒⇒⇒④
  const clean = apply(
    initialWorkbenchState(),
    {type: 'library.loaded', documents: [doc('a')]},
    {type: 'mode.set', id: 'a', mode: 'flow'},
  );
  expect(checkWorkbenchInvariants(clean, ['a'])).toEqual([]);
});

it('容器：派发改状态，订阅者被告知，破了不变量说出来', () => {
  const seen: number[] = [];
  const failures: string[][] = [];
  const store = createWorkbenchStore({
    opened: () => ['a'],
    onViolation: (texts) => failures.push([...texts]),
  });
  store.subscribe(() => seen.push(store.getState().library.length));
  store.dispatch({type: 'library.opened', doc: doc('a')});
  expect(store.getState().library.map((entry) => entry.id)).toEqual(['a']);
  expect(seen).toEqual([1]);

  // **档位表里有没打开的文档 ⇒⇒ 说出来** ⇒⇒⇒④
  store.dispatch({type: 'mode.set', id: 'zzz', mode: 'flow'});
  expect(failures.length).toBe(1);
  expect(failures[0]?.[0]).toContain('没打开');
});

it('布局：点开关走规则，窄不窄只是当次的参数', () => {
  let state = initialWorkbenchState();
  state = apply(state, {type: 'layout.toggled', pane: 'preview', narrow: false});
  expect(state.layout.previewVisible).toBe(false);
  // **窄不窄不进状态** ⇒⇒ 它是读数 ⇒⇒⇒④（`INV-WB-9` ✓）
  expect(Object.keys(state.layout)).not.toContain('narrow');

  // **窄屏下同一个操作是切换** ⇒⇒ 焦点换到预览 ⇒⇒⇒④
  state = apply(state, {type: 'layout.toggled', pane: 'preview', narrow: true});
  expect(state.layout.focusedView).toBe('preview');
  expect(state.layout.previewVisible).toBe(true);

  state = apply(state, {type: 'layout.focused', view: 'editor'});
  expect(state.layout.focusedView).toBe('editor');
});

it('布局：改不动的操作不换状态那一份', () => {
  const state = initialWorkbenchState();
  // **焦点本来就在编辑器** ⇒⇒ 再设一次是空操作 ⇒⇒⇒④
  expect(apply(state, {type: 'layout.focused', view: 'editor'})).toBe(state);
  // **软换行本来就是那个值** ⇒⇒⇒④
  expect(apply(state, {type: 'preference.softWrap', value: true})).toBe(state);
  // **关掉最后一个可见的面板被规则挡住** ⇒⇒ 状态不变 ⇒⇒⇒④
  const onlySidebar = apply(
    state,
    {type: 'layout.toggled', pane: 'editor', narrow: false},
    {type: 'layout.toggled', pane: 'preview', narrow: false},
  );
  const blocked = apply(onlySidebar, {type: 'layout.toggled', pane: 'sidebar', narrow: false});
  expect(blocked).toBe(onlySidebar);
});

it('偏好：四样各有一个写入点', () => {
  let state = initialWorkbenchState();
  state = apply(state, {type: 'preference.softWrap', value: false});
  state = apply(state, {type: 'preference.contentMaxWidth', value: 'full'});
  state = apply(state, {type: 'preference.theme', value: {mode: 'light', themeId: 'default'}});
  state = apply(state, {type: 'preference.syncScroll', value: false});
  expect(state.preferences).toEqual({
    softWrap: false,
    contentMaxWidth: 'full',
    theme: {mode: 'light', themeId: 'default'},
    editorTheme: DEFAULT_EDITOR_THEME_PREFERENCE,
    typography: DEFAULT_TYPOGRAPHY_PREFERENCES,
    syncScroll: false,
    fullscreenChrome: {topBar: false, statusBar: false},
  });
  // 同值主题派发保持快照引用恒等
  expect(apply(state, {type: 'preference.theme', value: {mode: 'light', themeId: 'default'}})).toBe(
    state,
  );
});

it('不变量：一个面板都不剩，说得清是哪一条', () => {
  const state = apply(initialWorkbenchState(), {
    type: 'layout.toggled',
    pane: 'editor',
    narrow: false,
  });
  // **规则挡住了这条路** ⇒⇒ 走不到"全关" ⇒⇒⇒④
  expect(checkWorkbenchInvariants(state, []).some((text) => text.includes('不剩'))).toBe(false);

  const broken = {
    ...state,
    layout: {
      ...state.layout,
      sidebarOpen: false,
      editorVisible: false,
      previewVisible: false,
    },
  };
  expect(checkWorkbenchInvariants(broken, []).some((text) => text.includes('不剩'))).toBe(true);
});

it('启动那一档：起好了、起砸了、运行环境各是一步', () => {
  let state = initialWorkbenchState();
  // **还没起完** ⇒⇒⇒④
  expect(state.startup.status).toBe('loading');
  expect(state.startup.error).toBeUndefined();
  expect(state.startup.warnings).toEqual([]);
  expect(state.startup.recoveryCount).toBe(0);
  expect(state.startup.desktop).toBe(false);

  // **起好了** ⇒⇒ 警告与可恢复的份数一起到 ⇒⇒⇒④
  state = apply(state, {
    type: 'startup.settled',
    status: 'ready',
    warnings: ['有一条警告'],
    recoveryCount: 2,
  });
  expect(state.startup.status).toBe('ready');
  expect(state.startup.warnings).toEqual(['有一条警告']);
  expect(state.startup.recoveryCount).toBe(2);

  // **起砸了** ⇒⇒ 那一句留着 ⇒⇒⇒④
  state = apply(state, {
    type: 'startup.settled',
    status: 'failed',
    error: '读不出来',
    warnings: [],
    recoveryCount: 0,
  });
  expect(state.startup.status).toBe('failed');
  expect(state.startup.error).toBe('读不出来');

  // **运行环境** ⇒⇒ 单独一步 ⇒⇒⇒④
  state = apply(state, {type: 'startup.environment', desktop: true});
  expect(state.startup.desktop).toBe(true);
  // **没变就是那一份** ⇒⇒ 订阅者的快照因此恒等 ⇒⇒⇒④
  const before = state;
  state = apply(state, {type: 'startup.environment', desktop: true});
  expect(state).toBe(before);

  // **清空恢复槽后更新条数** ⇒⇒ 同值保持引用恒等
  state = apply(state, {type: 'startup.recoveriesUpdated', recoveryCount: 3});
  expect(state.startup.recoveryCount).toBe(3);
  const sameCount = state;
  state = apply(state, {type: 'startup.recoveriesUpdated', recoveryCount: 3});
  expect(state).toBe(sameCount);
  state = apply(state, {type: 'startup.recoveriesUpdated', recoveryCount: 0});
  expect(state.startup.recoveryCount).toBe(0);
});

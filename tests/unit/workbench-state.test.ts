// @vitest-environment node
import {it, expect} from 'vitest';
import {
  checkWorkbenchInvariants,
  initialWorkbenchState,
  reduceWorkbench,
  type WorkbenchOperation,
  type WorkbenchState,
} from '../../src/application/workbench/state';
import {createWorkbenchStore} from '../../src/application/workbench/store';
import type {DocumentRecord} from '../../src/core/model/document';

/**
 * **工作台容器：A 阶段** ✓ ⇒⇒ 纯模块 ⇒⇒ 直接调 ⇒⇒ ⇒④
 *
 * **配套** ⇒⇒ [工作台模型（骨架设计）](../../docs/design/workbench-model-2026-12-06.md) §6、§8 ⇒⇒ ⇒④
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

  // **再打开同一份 ⇒⇒ 先去掉旧的 ⇒⇒ 不会留两份** ⇒⇒ ⇒④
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
  // **文档库里有两份 ⇒⇒ 说得清是哪一条** ⇒⇒ ⇒④
  expect(failures.some((text) => text.includes('两份'))).toBe(true);
  // **档位表里有没打开的文档 ⇒⇒ 说得清是哪一条** ⇒⇒ ⇒④
  expect(failures.some((text) => text.includes('没打开'))).toBe(true);
  // **档位值不对 ⇒⇒ 说得清是哪一条** ⇒⇒ ⇒④
  // **类型管得了它** ⇒⇒ 这条查的是**从外面进来**的值（存下来的、别处塞的）⇒⇒ ⇒④
  const badMode = apply(initialWorkbenchState(), {
    type: 'mode.set',
    id: 'a',
    mode: 'pdf' as unknown as 'flow',
  });
  expect(checkWorkbenchInvariants(badMode, ['a']).some((text) => text.includes('档位不对'))).toBe(
    true,
  );

  // **都合规矩 ⇒⇒ 没有话说** ⇒⇒ ⇒④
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

  // **档位表里有没打开的文档 ⇒⇒ 说出来** ⇒⇒ ⇒④
  store.dispatch({type: 'mode.set', id: 'zzz', mode: 'flow'});
  expect(failures.length).toBe(1);
  expect(failures[0]?.[0]).toContain('没打开');
});

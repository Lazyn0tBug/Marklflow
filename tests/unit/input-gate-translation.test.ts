// @vitest-environment node
import {it, expect} from 'vitest';
import {viewOf} from '../../src/application/input/viewOf';
import {toKeyDown, toPointerDown, toWheel} from '../../src/application/input/toGateInput';

/**
 * **门限接线里的两处纯规则** ✓ ⇒⇒ 落点归哪一栏、事件字段怎么读 ⇒⇒⇒④
 *
 * **为什么它们要能单测** ✓ ⇒⇒ 接线那一层是 React 的生命周期 ⇒⇒ 单测够不着 ⇒⇒⇒④
 * ⇒⇒ 规则落在纯模块里，单测直接调 ⇒⇒⇒④
 */

it('落点归哪一栏：大纲优先，其次预览，再对话框，其余是编辑器', () => {
  expect(viewOf({outline: true, preview: true, dialog: true})).toBe('outline');
  expect(viewOf({outline: true, preview: false, dialog: false})).toBe('outline');
  expect(viewOf({outline: false, preview: true, dialog: true})).toBe('preview');
  expect(viewOf({outline: false, preview: false, dialog: true})).toBe('dialog');
  expect(viewOf({outline: false, preview: false, dialog: false})).toBe('editor');
});

it('键盘：物理键与自动重复都带过去', () => {
  expect(toKeyDown('editor', {code: 'KeyA', repeat: false})).toEqual({
    kind: 'key-down',
    view: 'editor',
    code: 'KeyA',
    repeat: false,
  });
  expect(toKeyDown('preview', {code: 'KeyB', repeat: true})).toMatchObject({repeat: true});
});

it('指针：指针号与按钮位掩码都带过去', () => {
  expect(toPointerDown('preview', {pointerId: 7, buttons: 1})).toEqual({
    kind: 'pointer-down',
    view: 'preview',
    pointerId: 7,
    buttons: 1,
  });
});

it('滚轮：平台标了惯性就带上，读不到就不填', () => {
  expect(toWheel('preview', {})).toEqual({kind: 'wheel', view: 'preview'});
  expect(toWheel('preview', {momentum: undefined})).toEqual({kind: 'wheel', view: 'preview'});
  expect(toWheel('preview', {momentum: true})).toEqual({
    kind: 'wheel',
    view: 'preview',
    momentum: true,
  });
});

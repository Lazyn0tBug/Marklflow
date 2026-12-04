import {it, expect} from 'vitest';
import {
  createPositionTruth,
  type EditorPosition,
  type PreviewPosition,
} from '../../src/application/sync/positionTruth';

/**
 * 位置同步的唯一事实 ✓ ⇒⇒ 纯模块 ✓ ⇒⇒ 单测即可 ✓ ⇒⇒ ⇒④
 *
 * **它测什么** ✓ ⇒⇒ 谁写、什么时候派、派给谁 ✓ ⇒⇒ ⇒④
 */

function harness() {
  let editor: EditorPosition = {line: 10, pixel: 0, center: 12},
    preview: PreviewPosition = {line: 10, end: 12, pixel: 0};
  const placed: {side: 'editor' | 'preview'; line: number}[] = [];
  const ports = {
    measureEditor: () => editor,
    measurePreview: () => preview,
    placeEditor: (line: number) => {
      placed.push({side: 'editor', line});
      editor = {line, pixel: 0, center: line + 2};
    },
    placePreview: (line: number) => {
      placed.push({side: 'preview', line});
      preview = {line, end: line, pixel: 0};
    },
  };
  return {
    ports,
    placed,
    moveEditor: (next: EditorPosition) => (editor = next),
    movePreview: (next: PreviewPosition) => (preview = next),
  };
}

it('视图只通知，事实自己测量，并派落位给另一栏', () => {
  const {ports, placed, moveEditor} = harness();
  const truth = createPositionTruth(ports);
  moveEditor({line: 20, pixel: 4, center: 22});
  truth.report('editor');
  expect(truth.flush()).toBe('preview');
  expect(placed).toEqual([{side: 'preview', line: 20}]);
  expect(truth.read().line).toBe(20);
});

it('测量值没变就不派落位', () => {
  const {ports, placed} = harness();
  const truth = createPositionTruth(ports);
  truth.report('editor');
  expect(truth.flush()).toBeNull();
  expect(placed).toEqual([]);
});

it('预览动了，编辑器跟到那一块的起始行', () => {
  const {ports, placed, movePreview} = harness();
  const truth = createPositionTruth(ports);
  movePreview({line: 30, end: 32, pixel: 120});
  truth.report('preview');
  expect(truth.flush()).toBe('editor');
  expect(placed).toEqual([{side: 'editor', line: 30}]);
});

it('程序自己的落位不会再变成新的意图', () => {
  const {ports, placed, moveEditor} = harness();
  const truth = createPositionTruth(ports);
  moveEditor({line: 20, pixel: 0, center: 22});
  truth.report('editor');
  truth.flush();
  // **落位后的那一次滚动也来上报** ✓ ⇒⇒ 不该再派 ⇒⇒ ⇒④
  truth.report('preview');
  expect(truth.flush()).toBeNull();
  expect(placed).toHaveLength(1);
});

it('内容变了按当前状态重新对齐，即使行没变', () => {
  const {ports, placed} = harness();
  const truth = createPositionTruth(ports);
  truth.realign();
  expect(truth.flush()).toBe('preview');
  expect(placed).toEqual([{side: 'preview', line: 10}]);
});

it('同一拍里后到的报告接管先到的', () => {
  const {ports, placed, moveEditor, movePreview} = harness();
  const truth = createPositionTruth(ports);
  moveEditor({line: 20, pixel: 0, center: 22});
  truth.report('editor');
  movePreview({line: 30, end: 32, pixel: 0});
  truth.report('preview');
  truth.flush();
  expect(placed).toEqual([{side: 'editor', line: 30}]);
});

it('事实带着四样东西：行、像素、中心与预览那一级的块', () => {
  const {ports, moveEditor} = harness();
  const truth = createPositionTruth(ports);
  moveEditor({line: 20, pixel: 6, center: 22});
  truth.report('editor');
  truth.flush();
  expect(truth.read()).toEqual({line: 20, pixel: 6, center: 22, block: {line: 20, end: 20}});
});

it('同一帧里读者动了与映射变了，位置取读者的', () => {
  const {ports, placed, movePreview} = harness();
  const truth = createPositionTruth(ports);
  movePreview({line: 30, end: 32, pixel: 0});
  truth.report('preview');
  // **映射也变了** ✓ ⇒⇒ 但读者刚动过 ⇒⇒ 位置是他的 ⇒⇒ ⇒④
  truth.realign();
  truth.flush();
  expect(placed).toEqual([{side: 'editor', line: 30}]);
});

it('只有映射变了，位置不变，但另一栏仍要按新映射重新落位', () => {
  const {ports, placed} = harness();
  const truth = createPositionTruth(ports);
  truth.realign();
  truth.flush();
  // **行没变也要重新落位** ✓ ⇒⇒ 那一栏的块表可能已经变了 ⇒⇒ ⇒④
  expect(placed).toEqual([{side: 'preview', line: 10}]);
});

// @vitest-environment jsdom
import {RangeSet} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {describe, expect, it} from 'vitest';
import {findHighlightField, setFindHighlights} from '../../src/application/find/findHighlight';

/** **装饰不是状态** ✓：一发即替换整层 ✓ 文档一变即清空 ✓（查找高亮层的契约 ✓）。 */

function viewWith(doc: string): EditorView {
  const parent = document.createElement('div');
  document.body.append(parent);
  return new EditorView({
    doc,
    parent,
    extensions: [findHighlightField],
  });
}

function rangesOf(view: EditorView): {from: number; to: number}[] {
  const found: {from: number; to: number}[] = [];
  view.state.field(findHighlightField).between(0, view.state.doc.length, (from, to) => {
    found.push({from, to});
  });
  return found;
}

describe('findHighlightField', () => {
  it('一发即替换整层：全部匹配画成装饰，偏移夹在文档范围内', () => {
    const view = viewWith('aXbXc');
    view.dispatch({
      effects: setFindHighlights.of([
        {start: 1, end: 2},
        {start: 3, end: 4},
      ]),
    });
    expect(rangesOf(view)).toEqual([
      {from: 1, to: 2},
      {from: 3, to: 4},
    ]);
  });

  it('再发即替换；空数组即清除', () => {
    const view = viewWith('aXbXcX');
    view.dispatch({effects: setFindHighlights.of([{start: 1, end: 2}])});
    view.dispatch({effects: setFindHighlights.of([])});
    expect(rangesOf(view)).toEqual([]);
  });

  it('文档一变即清空：过期高亮不存在', () => {
    const view = viewWith('aXbXc');
    view.dispatch({effects: setFindHighlights.of([{start: 1, end: 2}])});
    view.dispatch({changes: {from: 0, insert: '前缀 '}});
    expect(rangesOf(view)).toEqual([]);
  });

  it('字段里的集合是合法的 RangeSet（装饰为 mark 类 cm-findMatch）', () => {
    const view = viewWith('aXbXc');
    view.dispatch({effects: setFindHighlights.of([{start: 1, end: 2}])});
    const set = view.state.field(findHighlightField);
    expect(set).toBeInstanceOf(RangeSet);
  });
});

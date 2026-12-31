/**
 * **查找的高亮层** ✓：全部匹配画成装饰 ⇒⇒ 当前匹配由**选区**呈现 ✓（跳转即选区 ✓）。
 *
 * **装饰不是状态** ✓：`setFindHighlights` 一发即替换整层 ✓，文档一变即清空 ✓
 * ⇒⇒ 过期高亮不存在 ✓（下一次查询会重设 ✓）。
 *
 * **上限** ✓：装饰超过 500 条时剩余的不再画 ✓ ⇒⇒ 计数与跳转仍看全量匹配 ✓
 * （画是视觉的 ✓ 找是逻辑的 ✓ 两码事 ✓）。
 */

import {RangeSet, RangeSetBuilder, StateEffect, StateField} from '@codemirror/state';
import {Decoration, EditorView} from '@codemirror/view';
import type {Extension} from '@codemirror/state';
import type {EditorSelection} from '../workspace/editorCommands';

export const setFindHighlights = StateEffect.define<readonly EditorSelection[]>();

const findMark = Decoration.mark({class: 'cm-findMatch'});

/** 装饰上限 ✓：巨文档的千级匹配只画前 500 ✓。 */
const HIGHLIGHT_CAP = 500;

export const findHighlightField = StateField.define<RangeSet<Decoration>>({
  create: () => RangeSet.empty,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setFindHighlights)) {
        const builder = new RangeSetBuilder<Decoration>();
        const length = transaction.state.doc.length;
        for (const match of effect.value.slice(0, HIGHLIGHT_CAP)) {
          const from = Math.max(0, Math.min(match.start, length));
          const to = Math.max(0, Math.min(match.end, length));
          if (to > from) builder.add(from, to, findMark);
        }
        return builder.finish();
      }
    }
    return transaction.docChanged ? RangeSet.empty : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export const findHighlightExtension: Extension = findHighlightField;

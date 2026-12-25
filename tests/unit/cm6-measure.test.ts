import {afterEach, describe, expect, it, vi} from 'vitest';
import {Text} from '@codemirror/state';
import type {EditorView} from '@codemirror/view';
import {measureEditorView, placeEditorView} from '../../src/components/editor/cm6Measure';

interface FakeBlock {
  from: number;
  to: number;
  top: number;
  bottom: number;
  height: number;
}

function makeFakeView(options: {
  lines: readonly string[];
  heights: readonly number[];
  paddingTop?: number;
  scrollTop?: number;
  clientWidth?: number;
  clientHeight?: number;
}): {view: EditorView; scroller: {scrollTop: number; clientWidth: number; clientHeight: number}} {
  const doc = Text.of(options.lines);
  const blocks: FakeBlock[] = [];
  let top = 0;
  for (let i = 0; i < options.lines.length; i++) {
    const line = doc.line(i + 1);
    const height = options.heights[i] ?? 24;
    blocks.push({from: line.from, to: line.to, top, bottom: top + height, height});
    top += height;
  }

  const scroller = {
    scrollTop: options.scrollTop ?? 0,
    clientWidth: options.clientWidth ?? 600,
    clientHeight: options.clientHeight ?? 200,
  };

  const view = {
    state: {doc},
    scrollDOM: scroller,
    documentPadding: {top: options.paddingTop ?? 12, bottom: 12},
    contentHeight: top,
    lineBlockAt(pos: number) {
      const lineNo = doc.lineAt(pos).number;
      return blocks[lineNo - 1]!;
    },
    lineBlockAtHeight(height: number) {
      if (height <= 0) return blocks[0]!;
      for (const block of blocks) {
        if (height < block.bottom) return block;
      }
      return blocks[blocks.length - 1]!;
    },
  } as unknown as EditorView;

  return {view, scroller};
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cm6Measure: EditorView 行块几何读数与落位', () => {
  it('在首行顶部留白处保留负偏移，且 place 可逐像素无损还原', () => {
    const {view, scroller} = makeFakeView({
      lines: ['line 1', 'line 2', 'line 3', 'line 4'],
      heights: [24, 48, 24, 24],
      paddingTop: 12,
      scrollTop: 0,
      clientHeight: 120,
    });

    const reading = measureEditorView(view);
    expect(reading).toEqual({line: 1, pixel: -12, center: 2});

    scroller.scrollTop = 99;
    expect(placeEditorView(view, reading!.line, reading!.pixel)).toBe(true);
    expect(scroller.scrollTop).toBe(0);
  });

  it('在软换行多高行内精确量出源行、行内像素偏移与中心行', () => {
    const {view, scroller} = makeFakeView({
      lines: ['line 1', 'wrapped line 2', 'line 3', 'line 4'],
      heights: [24, 48, 24, 24],
      paddingTop: 12,
      scrollTop: 50, // paddingTop(12) + line1(24) = 36 => 落在第 2 行内偏移 14px
      clientHeight: 80, // centerDocY = 50 + 40 - 12 = 78 => line2 bottom=72, line3 [72..96) => 第 3 行
    });

    expect(measureEditorView(view)).toEqual({line: 2, pixel: 14, center: 3});

    scroller.scrollTop = 0;
    expect(placeEditorView(view, 2, 14)).toBe(true);
    expect(scroller.scrollTop).toBe(50);
  });

  it('place 将行内像素偏移夹在当前行高减 1 以内，且行号夹在文档范围内', () => {
    const {view, scroller} = makeFakeView({
      lines: ['a', 'b', 'c'],
      heights: [24, 24, 24],
      paddingTop: 12,
    });

    // 第 2 行起始在 36，行高 24 => 最大偏移为 23 => 59
    expect(placeEditorView(view, 2, 999)).toBe(true);
    expect(scroller.scrollTop).toBe(59);

    // 越界行号夹到末行
    expect(placeEditorView(view, 99, 0)).toBe(true);
    expect(scroller.scrollTop).toBe(60);
  });

  it('编辑器不在场（无宽度或无内容高度）时返回 null / false，不估算位置', () => {
    const hidden = makeFakeView({
      lines: ['a'],
      heights: [24],
      clientWidth: 0,
    });
    expect(measureEditorView(hidden.view)).toBeNull();
    expect(placeEditorView(hidden.view, 1, 0)).toBe(false);
  });

  it('读取几何期间绝不调用 getComputedStyle', () => {
    const spy = vi.spyOn(window, 'getComputedStyle');
    const {view} = makeFakeView({lines: ['a', 'b'], heights: [24, 24]});
    measureEditorView(view);
    placeEditorView(view, 2, 4);
    expect(spy).not.toHaveBeenCalled();
  });
});

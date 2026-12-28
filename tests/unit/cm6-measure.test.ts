import {afterEach, describe, expect, it, vi} from 'vitest';
import {Text} from '@codemirror/state';
import type {EditorView} from '@codemirror/view';
import {
  measureEditorView,
  placeEditorLine,
  placeEditorView,
  surrenderPlacement,
} from '../../src/components/editor/cm6Measure';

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
}): {
  view: EditorView;
  scroller: {
    scrollTop: number;
    clientWidth: number;
    clientHeight: number;
    clientTop: number;
    getBoundingClientRect(): DOMRect;
  };
} {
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
    clientTop: 0,
    getBoundingClientRect: () =>
      ({
        top: 0,
        bottom: 200,
        height: 200,
        left: 0,
        right: options.clientWidth ?? 600,
        width: options.clientWidth ?? 600,
        x: 0,
        y: 0,
        clientTop: 0,
        toJSON: () => ({}),
      }) as DOMRect,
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
  vi.unstubAllGlobals();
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

  it('外部滚动中止收敛时重新上报视口（CI-31）', () => {
    // **rAF 手动队列** ✓：回路步骤由测试逐帧驱动 ⇒⇒ 收敛窗口可精确控制 ✓。
    const rafQueue: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      rafQueue.push(callback);
      return rafQueue.length;
    });
    const flushFrame = () => {
      for (const callback of rafQueue.splice(0)) callback(0);
    };
    const {view, scroller} = makeFakeView({
      lines: ['一', '二', '三', '四', '五'],
      heights: [24, 24, 24, 24, 24],
    });
    // **真坐标口径** ✓：scroller 顶取 0，第三行的真实位置带 +5px 系统偏移
    // ⇒⇒ 首拍估算之后收敛至少需要一拍 ⇒⇒ 测试能在窗口内注入外部滚动 ✓。
    const geometry = view as unknown as Record<string, unknown>;
    geometry.coordsAtPos = (pos: number) => {
      const block = (view as unknown as {lineBlockAt: (p: number) => FakeBlock}).lineBlockAt(pos);
      return {top: 12 + block.top - scroller.scrollTop + 5, left: 0, right: 10};
    };
    geometry.visibleRanges = [{from: 0, to: 999}];
    geometry.dispatch = () => {};

    const onExternalMove = vi.fn();
    placeEditorLine(view, 3, 'top', onExternalMove);
    expect(scroller.scrollTop).toBe(60);
    // 第一帧：真坐标报 delta +5 ⇒⇒ 校正写入 65.5 ✓ 此刻回路仍在窗口里 ✓。
    flushFrame();
    expect(scroller.scrollTop).toBeCloseTo(65.5, 5);
    expect(onExternalMove).not.toHaveBeenCalled();
    // **窗口内读者滚到顶** ✓：下一帧收手护栏看到 |0 − 65.5| ⇒⇒ 中止并重发上报 ✓。
    scroller.scrollTop = 0;
    flushFrame();
    expect(onExternalMove).toHaveBeenCalledTimes(1);
    // **意图随之清除** ✓：量测不再答目标（3 行）⇒⇒ 补记的是真实位置（顶部第 1 行）✓。
    expect(measureEditorView(view)?.line).toBe(1);
  });

  it('dispatch 后 CM6 的自调不当"别人动了"：回路继续工作（CI-26 同款容忍，CI-31 四现回退）', () => {
    // **rAF 手动队列** ✓：回路步骤由测试逐帧驱动 ⇒⇒ 竞速窗口可精确注入 ✓。
    const rafQueue: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      rafQueue.push(callback);
      return rafQueue.length;
    });
    const flushFrame = () => {
      for (const callback of rafQueue.splice(0)) callback(0);
    };
    const {view, scroller} = makeFakeView({
      lines: ['一', '二', '三', '四', '五'],
      heights: [24, 24, 24, 24, 24],
    });
    // **目标在视口外** ✓（visibleRanges 空）⇒⇒ 回路走未渲染 dispatch 分支 ✓。
    const geometry = view as unknown as Record<string, unknown>;
    // 入口守卫要真几何口令在场（未渲染分支不会用到它 ✓）。
    geometry.coordsAtPos = () => ({top: 0, left: 0, right: 10});
    geometry.visibleRanges = [];
    geometry.dispatch = () => {
      // **CM6 的同步跳** ✓：dispatch 这一拍就把 scrollTop 放到远处目标 ✓。
      scroller.scrollTop = 500;
    };
    const onExternalMove = vi.fn();
    placeEditorLine(view, 5, 'top', onExternalMove);
    // 首拍：未渲染 ⇒⇒ dispatch 跳到 500。
    flushFrame();
    expect(scroller.scrollTop).toBe(500);
    // **CM6 跳转落地后的自调** ✓（高度图重缩放会连续多帧挪动 scrollTop ✓）：
    // 下一拍它动到 490 ⇒⇒ **不得**被当"别人动了"而中止 ✓ ——
    // 2026-12-28 实证：护栏对准落点会假中止 ⇒⇒ 落位残废 ⇒⇒ wrap 用例漂 91 行 ✓。
    scroller.scrollTop = 490;
    flushFrame();
    expect(onExternalMove).not.toHaveBeenCalled();
    // 回路还活着（仍在向目标收敛）✓。
    flushFrame();
    expect(onExternalMove).not.toHaveBeenCalled();
  });

  it('用户编辑交回落位所有权：回路作废、量测答真实位置（CI-31 四现矩阵）', () => {
    const rafQueue: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      rafQueue.push(callback);
      return rafQueue.length;
    });
    const flushFrame = () => {
      for (const callback of rafQueue.splice(0)) callback(0);
    };
    const {view, scroller} = makeFakeView({
      lines: ['一', '二', '三', '四', '五'],
      heights: [24, 24, 24, 24, 24],
    });
    const geometry = view as unknown as Record<string, unknown>;
    geometry.coordsAtPos = (pos: number) => {
      const block = (view as unknown as {lineBlockAt: (p: number) => FakeBlock}).lineBlockAt(pos);
      return {top: 12 + block.top - scroller.scrollTop + 5, left: 0, right: 10};
    };
    geometry.visibleRanges = [{from: 0, to: 999}];
    geometry.dispatch = () => {};
    const onExternalMove = vi.fn();
    placeEditorLine(view, 3, 'top', onExternalMove);
    // 首拍校正后回路仍活着（drift ⇒⇒ 排了下拍）⇒⇒ **此刻用户编辑** ⇒⇒ 所有权交回 ✓。
    flushFrame();
    expect(scroller.scrollTop).toBeCloseTo(65.5, 5);
    surrenderPlacement(view);
    // **编辑后的滚动是读者的** ✓：回路已作废 ⇒⇒ 没人把它拽回目标 ✓。
    scroller.scrollTop = 0;
    flushFrame();
    flushFrame();
    expect(scroller.scrollTop).toBe(0);
    expect(onExternalMove).not.toHaveBeenCalled();
    // **量测答真实位置** ✓：意图已清 ⇒⇒ 不再答旧目标（第 3 行）✓。
    expect(measureEditorView(view)?.line).toBe(1);
  });

  it('收敛自然落定时不重发视口上报（CI-31 对照）', () => {
    const rafQueue: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      rafQueue.push(callback);
      return rafQueue.length;
    });
    const flushFrame = () => {
      for (const callback of rafQueue.splice(0)) callback(0);
    };
    const {view, scroller} = makeFakeView({
      lines: ['一', '二', '三', '四', '五'],
      heights: [24, 24, 24, 24, 24],
    });
    const geometry = view as unknown as Record<string, unknown>;
    geometry.coordsAtPos = (pos: number) => {
      const block = (view as unknown as {lineBlockAt: (p: number) => FakeBlock}).lineBlockAt(pos);
      return {top: 12 + block.top - scroller.scrollTop + 5, left: 0, right: 10};
    };
    geometry.visibleRanges = [{from: 0, to: 999}];
    geometry.dispatch = () => {};

    const onExternalMove = vi.fn();
    placeEditorLine(view, 3, 'top', onExternalMove);
    flushFrame();
    flushFrame();
    // 落定路径（delta 进入 ±0.5）不发"外部滚动" ✓。
    expect(onExternalMove).not.toHaveBeenCalled();
  });
});

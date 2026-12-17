import {expect, it} from 'vitest';
import type {DocumentRecord} from '@marklflow/engine/model';
import type {WebEvent} from '@/src/application/messages';
import {createStartupClock, libraryBytes} from '@/src/platform/web/startupTiming';

/**
 * **启动打点** ✓（《启动与加载》§2）⇒⇒ 每段只记第一次 ⇒⇒ 只报一次 ⇒⇒ 报的是一条 `startup_timing` ✓。
 */
function clockAt(times: number[]) {
  const marks: string[] = [];
  const measures: string[] = [];
  let i = 0;
  const clock = createStartupClock({
    now: () => times[Math.min(i++, times.length - 1)] ?? 0,
    mark: (name) => marks.push(name),
    measure: (name) => measures.push(name),
  });
  return {clock, marks, measures};
}

const doc = (markdown: string, assetBytes: number[] = []) =>
  ({markdown, assets: assetBytes.map((bytes) => ({bytes}))}) as unknown as DocumentRecord;

it('每段只记第一次：之后再打同一段不覆盖', () => {
  const {clock} = clockAt([10.4, 20.6, 99]);
  clock.mark('script');
  clock.mark('db_open');
  clock.mark('db_open');
  expect(clock.snapshot()).toEqual({script: 10, db_open: 21});
});

it('报一次：补上 main_ui，带库的体量，相邻两段各量一条', () => {
  const {clock, marks, measures} = clockAt([5, 300, 640, 930]);
  clock.mark('script');
  clock.mark('modules');
  clock.mark('db_open');
  clock.noteLibrary([doc('# 标题', [100, 50]), doc('abc')]);
  clock.noteLibrary([doc('第二次读不算')]);
  const sent: WebEvent[] = [];
  clock.report((event) => sent.push(event));
  clock.report((event) => sent.push(event));
  expect(sent).toEqual([
    {
      kind: 'startup_timing',
      timings: {script: 5, modules: 300, db_open: 640, main_ui: 930},
      documents: 2,
      bytes: 4 + 150 + 3,
    },
  ]);
  expect(marks).toEqual([
    'markflow:startup:script',
    'markflow:startup:modules',
    'markflow:startup:db_open',
    'markflow:startup:main_ui',
  ]);
  // 缺的段（first_commit、read、checked）跳过 ⇒⇒ 量的是记到的相邻两段 ✓。
  expect(measures).toEqual([
    'markflow 启动 script→modules',
    'markflow 启动 modules→db_open',
    'markflow 启动 db_open→main_ui',
  ]);
});

it('报过之后不再记：之后的 load() 不会改写那次启动', () => {
  const {clock} = clockAt([1, 2, 3]);
  clock.report(() => undefined);
  clock.mark('read');
  expect(clock.snapshot()).toEqual({main_ui: 1});
});

it('时刻是非负整数：原生侧只收这一种', () => {
  const {clock} = clockAt([-3.2]);
  clock.mark('script');
  expect(clock.snapshot()).toEqual({script: 0});
});

it('库的体量：正文字符数加资产字节数', () => {
  expect(libraryBytes([])).toBe(0);
  expect(libraryBytes([doc('ab', [10]), doc('c')])).toBe(13);
});

/**
 * **启动打点** ✓（《启动与加载》§2 ✓）。
 *
 * **为什么** ⇒⇒ 冷启动从点图标到看见文档约一秒 ⇒⇒ 一个总数说不出慢在哪一段 ⇒⇒
 * ⇒⇒ 模块执行、第一次提交、开库、读出、校验、主界面 ⇒⇒ 各记一个时刻 ⇒⇒
 * ⇒⇒ 启动结束时**一条** `startup_timing` 进日志 ✓ ⇒⇒ 同一组时刻也进 DevTools 的 Performance 面板 ✓。
 *
 * **模型** ⇒⇒ 时刻从页面导航开始算（`performance.now()` 的零点就是 `timeOrigin` ✓）⇒⇒
 * ⇒⇒ **每段只记第一次** ✓（`load()` 之后还会被调用 ⇒⇒ 那几次不是启动 ⇒⇒ 不覆盖）⇒⇒
 * ⇒⇒ **只报一次** ✓ ⇒⇒ 报过之后再打点也不再发。
 *
 * **不带内容** ✓ ⇒⇒ 文档只数个数与体量 ⇒⇒ 标题、正文、路径一概不进日志 ✓。
 *
 * **为什么在平台层** ⇒⇒ 它读 `performance` ⇒⇒ 发日志走消息端口 ⇒⇒ 都是平台的事 ✓。
 */
import type {DocumentRecord} from '@marklflow/engine/model';
import type {StartupPhase, StartupTimings, WebEvent} from '../../application/messages';

/** 一次启动的打点：时刻、库的体量、报没报过。 */
export interface StartupClock {
  /** 记一段的时刻 ✓：同一段只记第一次 ✓。 */
  mark(phase: StartupPhase): void;
  /** 记库的体量 ✓：只记第一次（启动那次读）✓。 */
  noteLibrary(documents: readonly DocumentRecord[]): void;
  /**
   * 记下 `main_ui` 并报一次 ✓：之后再调什么都不做 ✓。
   * 发送口由调用方给 ✓ ⇒⇒ 这个模块是最早执行的那个 ⇒⇒ 不能先把消息端口那一串拉进来 ✓。
   */
  report(send: (event: WebEvent) => void): void;
  /** 当前记下的时刻（给单测与 DevTools 之外的读者）。 */
  snapshot(): StartupTimings;
}

export interface StartupClockPorts {
  /** 从页面导航开始的毫秒数。 */
  now(): number;
  /** 打一个性能标记（DevTools 的 Performance 面板读它）；没有就不打。 */
  mark?(name: string): void;
  /** 两个标记之间量一段；没有就不量。 */
  measure?(name: string, start: string, end: string): void;
}

/** 段的先后 ✓：量相邻两段的间隔就按这个次序 ✓。 */
const PHASES: readonly StartupPhase[] = [
  'script',
  'modules',
  'first_commit',
  'db_open',
  'read',
  'checked',
  'main_ui',
];

const MARK_PREFIX = 'markflow:startup:';

/** 库的体量 ✓：正文按字符数 ＋ 资产按字节数 ⇒⇒ 足够看出"是不是图片撑大的" ✓。 */
export function libraryBytes(documents: readonly DocumentRecord[]): number {
  let total = 0;
  for (const doc of documents) {
    total += doc.markdown.length;
    for (const asset of doc.assets ?? []) total += asset.bytes;
  }
  return total;
}

export function createStartupClock(ports: StartupClockPorts): StartupClock {
  const timings: StartupTimings = {};
  let library: {documents: number; bytes: number} | undefined;
  let reported = false;
  const mark = (phase: StartupPhase) => {
    if (reported || timings[phase] !== undefined) return;
    // 整毫秒 ✓：原生侧收的是非负整数 ✓ ⇒⇒ 小数整条会被拒收。
    timings[phase] = Math.max(0, Math.round(ports.now()));
    ports.mark?.(MARK_PREFIX + phase);
  };
  return {
    mark,
    noteLibrary(documents) {
      if (reported || library) return;
      library = {documents: documents.length, bytes: libraryBytes(documents)};
    },
    report(send) {
      if (reported) return;
      mark('main_ui');
      reported = true;
      // 相邻两段量一次 ⇒⇒ Performance 面板里一段一条 ✓；缺的段就跳过 ✓。
      let previous: StartupPhase | undefined;
      for (const phase of PHASES) {
        if (timings[phase] === undefined) continue;
        if (previous)
          ports.measure?.(
            `markflow 启动 ${previous}→${phase}`,
            MARK_PREFIX + previous,
            MARK_PREFIX + phase,
          );
        previous = phase;
      }
      send({
        kind: 'startup_timing',
        timings: {...timings},
        ...(library ? {documents: library.documents, bytes: library.bytes} : {}),
      });
    },
    snapshot: () => ({...timings}),
  };
}

/**
 * **这一次启动的那只钟** ✓ ⇒⇒ 模块一执行就记 `script` ✓。
 *
 * **它必须是最早执行的应用模块** ⇒⇒ `main.tsx` 第一个导入它 ✓ ⇒⇒ 它自己只依赖类型 ✓ ⇒⇒
 * ⇒⇒ 于是 `script` 量的是"程式开始跑"那一刻 ⇒⇒ 不是"别的模块都跑完了"。
 */
export const startupClock: StartupClock = createStartupClock({
  now: () => performance.now(),
  mark: (name) => {
    try {
      performance.mark(name);
    } catch {
      // 标记打不上不影响启动 ✓ ⇒⇒ 时刻照记、照报 ✓。
    }
  },
  measure: (name, start, end) => {
    try {
      performance.measure(name, start, end);
    } catch {
      // 同上 ✓。
    }
  },
});
startupClock.mark('script');

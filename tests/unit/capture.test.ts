import {it, expect, vi, afterEach} from 'vitest';
import {ErrorCapture, describeError} from '../../src/application/capture';
import {
  OBJECT_REJECTION_JSON_LIMIT,
  OBJECT_REJECTION_PREFIX,
  STRING_REJECTION_PREFIX,
  STRING_REJECTION_TEXT_LIMIT,
  hereSource,
  reactSource,
  rejectionSource,
} from '@/src/platform/web/capture';
import {isOurBuildUrl, setOurMatcher} from '@/src/platform/callsite';
import type {ProblemReport} from '../../src/application/messages';
import {isOurSourceFile} from './ourSourceFiles';

/**
 * The capture policy: one report per problem, the raw text never leaves the console side, and a
 * failing channel never takes the application down with it.
 */

/** 一个假的出口 ✓：把报告收进数组 ✓。 */
function fakeSink() {
  const reports: ProblemReport[] = [];
  const sink = vi.fn(async (report: ProblemReport) => {
    reports.push(report);
  });
  return {reports, sink};
}

afterEach(() => {
  vi.useRealTimers();
});

it('reports an uncaught error with its category and its raw text', async () => {
  const {reports, sink} = fakeSink();
  const capture = new ErrorCapture(sink);
  const error = new Error('页面里的错误');
  expect(await capture.report('unhandled', error, 'app.js:1')).toBe(true);
  expect(reports).toHaveLength(1);
  expect(reports[0]?.category).toBe('unhandled');
  expect(reports[0]?.detail).toContain('页面里的错误');
  // 原始异常本身也带着 ⇒ 控制台能打出可点的栈 ✓。
  expect(reports[0]?.cause).toBe(error);
});

it('reports the same problem only once', async () => {
  // 一个渲染循环 ⇒ 很多错误对象 ⇒ 只报一条 ✓（P-3 ✓）。
  const {reports, sink} = fakeSink();
  const capture = new ErrorCapture(sink);
  for (let index = 0; index < 5; index++) {
    expect(
      await capture.report('render', new Error('渲染崩了'), 'at Editor (Editor.tsx:1:1)'),
    ).toBe(index === 0);
  }
  expect(reports).toHaveLength(1);
});

it('reports a different problem at the same category', async () => {
  // 同一个类别、不同的抛出点 ⇒ 各报各的 ✓ ⇒⇒ 一次崩两处不会只看见一处 ✓。
  const {reports, sink} = fakeSink();
  const capture = new ErrorCapture(sink);
  await capture.report('render', new Error('崩了'), 'at Editor (Editor.tsx:1:1)');
  await capture.report('render', new Error('崩了'), 'at Preview (Preview.tsx:2:1)');
  expect(reports).toHaveLength(2);
});

it('reports the same error object only once', async () => {
  // 一个逃出 React 树的错误会同时触发根选项与 window.onerror ⇒ 只报一次 ✓。
  const {reports, sink} = fakeSink();
  const capture = new ErrorCapture(sink);
  const error = new Error('逃出去了');
  expect(await capture.report('render', error, 'at App (App.tsx:1:1)')).toBe(true);
  expect(await capture.report('unhandled', error, 'app.js:1')).toBe(false);
  expect(reports).toHaveLength(1);
});

it('keeps the rate limit on the application side', async () => {
  // 应用侧先限 ⇒ 不浪费基座的额度 ✓（基座再限一层 ✓）。
  vi.useFakeTimers();
  const {reports, sink} = fakeSink();
  const capture = new ErrorCapture(sink, {maxPerSecond: 2});
  await capture.report('unhandled', new Error('一'), 'a.js:1');
  await capture.report('unhandled', new Error('二'), 'a.js:2');
  expect(await capture.report('unhandled', new Error('三'), 'a.js:3')).toBe(false);
  expect(reports).toHaveLength(2);
  // 下一个窗口重新放开 ✓。
  vi.advanceTimersByTime(1000);
  expect(await capture.report('unhandled', new Error('四'), 'a.js:4')).toBe(true);
  expect(reports).toHaveLength(3);
});

it('does not take the application down when the channel fails', async () => {
  // 报告通道自己失败 ⇒ 应用不因此崩 ⇒ 也不递归报告自己 ✓（P-4 ✓）。
  const failing = vi.fn(async () => {
    throw new Error('通道挂了');
  });
  const capture = new ErrorCapture(failing);
  expect(await capture.report('unhandled', new Error('页面里的错误'), 'app.js:1')).toBe(true);
  // 再报一次也不炸 ✓。
  expect(await capture.report('unhandled', new Error('又一个'), 'app.js:2')).toBe(true);
  expect(failing).toHaveBeenCalledTimes(2);
});

it('describes the raw text of anything it is handed', () => {
  expect(describeError(new Error('坏了'))).toContain('坏了');
  expect(describeError('一句话')).toBe('一句话');
  expect(describeError({code: 'x'})).toContain('x');
});

it('the rejection source points at the place and keeps the message out', () => {
  const error = new TypeError('Cannot read properties of undefined');
  error.stack =
    'TypeError: Cannot read properties of undefined\n    at saveTo (http://tauri.localhost/assets/index.js:1204:17)\n    at run (http://tauri.localhost/assets/index.js:900:5)';
  const source = rejectionSource(error);
  // **指出是哪儿** ✓ ⇒⇒ **日志因此能定位** ✓ ⇒⇒ 不必再开控制台找那一行 ✓。
  expect(source).toContain('TypeError');
  expect(source).toContain('index.js:1204');
  // **不含空格** ✓ ⇒⇒ 日志里那一条始终是一行 ✓。
  expect(source).not.toContain(' ');
  // **原始 message 不在里面** ✓ ⇒⇒ **日志里不落用户数据** ✓（基座 §5.2 ✓）。
  expect(source).not.toContain('Cannot read properties');
  // **同一个抛出点每次都一样** ✓ ⇒⇒ 循环收敛成一条 ✓。
  expect(rejectionSource(error)).toBe(source);
});

it('the rejection source leaves a user path out and still finds our own frame', () => {
  const error = new TypeError('Cannot read properties of undefined');
  error.stack =
    'TypeError: Cannot read properties of undefined\n    at read (file:///C:/Users/someone/notes.md:12:5)\n    at saveTo (http://tauri.localhost/assets/index.js:1204:17)';
  const source = rejectionSource(error);
  // **用户路径不进定位串** ✓ ⇒⇒ 日志里不落用户数据 ✓（基座 §5.2 ✓）。
  // **这不是假设，是约束** ✓ ⇒⇒ 别的来源的帧一律不取 ✓。
  expect(source).not.toContain('notes.md');
  expect(source).not.toContain('Users');
  // **它仍然指出我们自己的代码** ✓ ⇒⇒ 定位串没白算 ✓。
  expect(source).toContain('index.js:1204');
});

it('the rejection source says only the kind when no frame of ours is there', () => {
  const error = new TypeError('boom');
  error.stack = 'TypeError: boom\n    at read (file:///C:/Users/someone/notes.md:12:5)';
  // **没有我们的帧就只说种类** ✓ ⇒⇒ 不拿用户路径凑数 ✓ ⇒⇒ 日志仍然说得清是哪种错 ✓。
  expect(rejectionSource(error)).toBe('TypeError@no-frame');
});

it('the rejection source carries a bounded prefix of a string reason', () => {
  // **字符串拒绝 = 原生命令/应用代码写的机器诊断** ✓ ⇒⇒ **内容就是定位** ✓
  // （Windows 现场教训：只记"string"定位不到任何调用 ✗ 2027-01-01 ✓）。
  expect(rejectionSource('command not allowed')).toBe(
    `${STRING_REJECTION_PREFIX}command not allowed`,
  );
  // **控制符与空白读作分词、收敛为单空格** ✓ ⇒⇒ 落盘日志始终一行 ✓。
  expect(rejectionSource('window.is_fullscreen\n  not  allowed')).toBe(
    `${STRING_REJECTION_PREFIX}window.is_fullscreen not allowed`,
  );
  // **有界** ✓：内容截到 STRING_REJECTION_TEXT_LIMIT（前缀另计），日志行不失控 ✓。
  const long = 'x'.repeat(400);
  expect(rejectionSource(long)).toBe(
    STRING_REJECTION_PREFIX + 'x'.repeat(STRING_REJECTION_TEXT_LIMIT),
  );
  // **空白串 ⇒ 前缀 + 空** ✓（截断后无内容 ✓ 与其他分支同形 ✓）。
  expect(rejectionSource('   ')).toBe(STRING_REJECTION_PREFIX);
  // **null/undefined 本身无内容** ✓ ⇒⇒ 种类即全部 ✓。
  expect(rejectionSource(undefined)).toBe('rejection:undefined');
  expect(rejectionSource(null)).toBe('rejection:null');
});

it('INV-LOG-6: the rejection source carries bounded JSON for an object reason', () => {
  // **对象拒绝带上机器写的字段** ✓（同一条教训 ✓：只记"object"同样定位不到
  // 任何调用 ✗ 2027-01-01 ✓）⇒⇒ 属"有界机器标识" ✓。
  expect(rejectionSource({code: 7})).toBe(`${OBJECT_REJECTION_PREFIX}{"code":7}`);
  // **有界** ✓：JSON 截到 OBJECT_REJECTION_JSON_LIMIT（前缀另计）✓ 日志行不失控 ✓。
  const text = rejectionSource({blob: 'y'.repeat(400)});
  expect(text.startsWith(OBJECT_REJECTION_PREFIX)).toBe(true);
  expect(text).toHaveLength(OBJECT_REJECTION_PREFIX.length + OBJECT_REJECTION_JSON_LIMIT);
  // **环形引用序列化不了 ⇒ 明说** ✓（仍带前缀 ⇒⇒ 分得清是哪一种拿不到 ✓）。
  const circular: Record<string, unknown> = {code: 7};
  circular.self = circular;
  expect(rejectionSource(circular)).toBe(`${OBJECT_REJECTION_PREFIX}unserializable`);
});

it('the rejection source carries the literal of a scalar reason', () => {
  // **数字/布尔/大整数 = 机器写的字面量** ✓ ⇒⇒ 有界带上 ✓（不再只剩种类 ✗）。
  expect(rejectionSource(42)).toBe('rejection:number:42');
  expect(rejectionSource(true)).toBe('rejection:boolean:true');
  expect(rejectionSource(10n ** 100n).length).toBeLessThanOrEqual(
    'rejection:bigint:'.length + STRING_REJECTION_TEXT_LIMIT,
  );
});

it('INV-LOG-6: the react source falls back to our frame in the error stack, then says so plainly', () => {
  // **组件栈在 ⇒ 用它** ✓（它点名组件 ✓）。
  expect(reactSource('\n    at App\n    at div')).toBe('at App');
  // **组件栈缺席 ⇒ 异常栈里我们产物的那一帧** ✓（只说种类的 'react' 不再是出口 ✓）。
  const error = new Error('x');
  error.stack = 'Error: x\n    at render (http://tauri.localhost/assets/index.js:77:3)';
  expect(reactSource(null, error)).toBe('react@http://tauri.localhost/assets/index.js:77');
  // **都没有 ⇒ 明说** ✓："没有"本身就是诊断 ✓（一次分清"栈不可用"与"没有栈" ✓）。
  const foreign = new Error('y');
  foreign.stack = 'Error: y\n    at read (file:///C:/Users/someone/notes.md:12:5)';
  expect(reactSource(undefined, foreign)).toBe('react@no-stack');
  expect(reactSource(null)).toBe('react@no-stack');
});

it('hereSource points at the caller, not at the capture itself', () => {
  setOurMatcher(isOurSourceFile);
  try {
    const source = hereSource();
    // **落在调用它的那一处** ✓ ⇒⇒ 定位说的是"哪儿出问题" ✓ ⇒⇒ 不是"哪儿捕获" ✓。
    expect(source).toContain('capture.test.ts');
    expect(source).not.toMatch(/platform[\\/]web[\\/]capture\.ts/);
  } finally {
    setOurMatcher(isOurBuildUrl);
  }
});

it('INV-LOG-5 expires dedupe suppression after TTL, bounds cache capacity, and uses monotonic clock', async () => {
  let clock = 100;
  const {reports, sink} = fakeSink();
  const capture = new ErrorCapture(sink, {
    maxPerSecond: 10,
    dedupeTtlMs: 5_000,
    maxSeenEntries: 2,
    now: () => clock,
  });

  // 同类同源在 TTL 内抑制，过期后恢复上报。
  expect(await capture.report('render', new Error('first'), 'Editor.tsx:10')).toBe(true);
  clock += 4_999;
  expect(await capture.report('render', new Error('second'), 'Editor.tsx:10')).toBe(false);
  clock += 1;
  expect(await capture.report('render', new Error('third'), 'Editor.tsx:10')).toBe(true);
  expect(reports).toHaveLength(2);

  // 超出 maxSeenEntries (2) 时淘汰最旧条目，防止长会话无界增长。
  clock += 10;
  expect(await capture.report('unhandled', new Error('a'), 'a.js:1')).toBe(true);
  clock += 10;
  // 插入 b.js:1 淘汰最旧的 Editor.tsx:10，此时表内为 [a.js:1, b.js:1]。
  expect(await capture.report('unhandled', new Error('b'), 'b.js:1')).toBe(true);
  clock += 10;
  // 插入 c.js:1 淘汰最旧的 a.js:1，此时表内为 [b.js:1, c.js:1]。
  expect(await capture.report('unhandled', new Error('c'), 'c.js:1')).toBe(true);
  // 未被淘汰的 b.js:1 仍在抑制窗口内；已被淘汰的 a.js:1 可再次上报。
  expect(await capture.report('unhandled', new Error('b2'), 'b.js:1')).toBe(false);
  expect(await capture.report('unhandled', new Error('a2'), 'a.js:1')).toBe(true);
});

it('recognizes Tauri v2 release schemes (tauri:// and asset://) while rejecting file:// paths', () => {
  expect(isOurBuildUrl('tauri://localhost/assets/index-abc.js')).toBe(true);
  expect(isOurBuildUrl('asset://localhost/assets/index-abc.js')).toBe(true);
  expect(isOurBuildUrl('file:///Users/alice/secret.md')).toBe(false);

  const tauriError = new TypeError('boom');
  tauriError.stack =
    'TypeError: boom\n    at exportPdf (tauri://localhost/assets/index-abc.js:42:10)';
  expect(rejectionSource(tauriError)).toBe('TypeError@tauri://localhost/assets/index-abc.js:42');

  const assetError = new RangeError('overflow');
  assetError.stack =
    'RangeError: overflow\n    at renderPage (asset://localhost/assets/index-def.js:88:3)';
  expect(rejectionSource(assetError)).toBe('RangeError@asset://localhost/assets/index-def.js:88');
});

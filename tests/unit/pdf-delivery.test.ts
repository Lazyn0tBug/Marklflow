import {it, expect, vi, afterEach} from 'vitest';
import {
  borrowTopTitle,
  deliverPdfHtml,
  FRAME_RELEASE_DELAY,
  printFrameStyle,
  scheduleFrameRelease,
  TITLE_HOLD_DELAY,
} from '../../src/core/platform/web/pdfDelivery';
import {paginationStageStyle} from '../../src/core/render/htmlPaginator';
import {paperCssSize} from '../../src/core/model/paperSizes';

const flush = async (count = 40) => {
  for (let i = 0; i < count; i++) await Promise.resolve();
};
interface FakeWindow {
  focus: ReturnType<typeof vi.fn>;
  print: ReturnType<typeof vi.fn>;
  fire: (type: string) => void;
  /** **`print()` 那一刻顶层文档的标题** ⇒⇒ 平台取名的就是它 ⇒⇒ ⇒④ */
  titleAtPrint?: string;
}
function fakeWindow(): {
  window: FakeWindow;
  document: {defaultView: unknown; fonts: undefined; querySelectorAll: () => never[]};
} {
  const listeners = new Map<string, (() => void)[]>();
  const window: FakeWindow = {
    focus: vi.fn(),
    print: vi.fn(() => {
      window.titleAtPrint = document.title;
    }),
    fire: (type: string) => {
      for (const listener of listeners.get(type) || []) listener();
    },
  };
  const host = Object.assign(window, {
    addEventListener: (type: string, listener: () => void) => {
      const list = listeners.get(type) || [];
      list.push(listener);
      listeners.set(type, list);
    },
    removeEventListener: vi.fn(),
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    },
    cancelAnimationFrame: vi.fn(),
  });
  return {window, document: {defaultView: host, fonts: undefined, querySelectorAll: () => []}};
}
/** Drives one real delivery: the host is a real iframe, only its browsing context is replaced. */
/** 产物名就是打印宿主该有的标题 ✓ ⇒⇒ 平台给这次打印起的名跟着它 ✓ ⇒⇒ ⇒④ */
const artifact = {
  baseName: 'paged',
  name: 'paged.pdf',
  extension: '.pdf',
  mime: 'application/pdf',
};
async function deliver() {
  const pending = deliverPdfHtml('<!doctype html><html><body>paged</body></html>', artifact);
  const frame = document.querySelector('iframe');
  if (!frame) throw new Error('print host was not created');
  const stub = fakeWindow();
  Object.defineProperty(frame, 'contentWindow', {get: () => stub.window, configurable: true});
  Object.defineProperty(frame, 'contentDocument', {get: () => stub.document, configurable: true});
  frame.onload?.(new Event('load'));
  await flush();
  await pending;
  return {frame, host: stub.window};
}
afterEach(() => {
  vi.useRealTimers();
  document.querySelectorAll('iframe').forEach((frame) => frame.remove());
});

it('keeps the print host alive long enough for the spooler to flush', () => {
  expect(FRAME_RELEASE_DELAY).toBeGreaterThan(0);
});

it('keeps the print host inside the viewport so the browser can render it', () => {
  // A host parked outside the viewport is never rendered, and printing it yields an empty first print.
  const style = printFrameStyle();
  expect(style).toContain('left:0');
  expect(style).toContain('top:0');
  expect(style).not.toMatch(/left:-/);
  expect(style).not.toMatch(/top:-/);
  expect(style).toContain('opacity:0');
  expect(style).toContain('pointer-events:none');
  // 打印宿主按**文档的纸张尺寸** ✓（设计 §7 ✓）。
  // **写毫米，换算交给浏览器** ⇒⇒ 与分页舞台同一份纸（测量层第 4a 条，L2）⇒⇒
  expect(style).toContain('width:210mm');
  expect(style).toContain('height:297mm');
  expect(printFrameStyle('A3')).toContain('width:297mm');
  expect(printFrameStyle('B5')).toContain('height:250mm');
  expect(style).not.toMatch(/\d+px;height/);
});

it('INV-PAPER-2 gives the pagination stage and the print host the same sheet', () => {
  /**
   * **同一张纸两处** ⇒⇒ 改了一处就漂 ⇒⇒ 而漂了没人知道 ⇒⇒ ⇒④
   *
   * **为什么这条要写** ⇒⇒ 设计 §6 L2 的证据写的是"端到端：A4 打印框与分页舞台同尺寸"⇒⇒ ⇒④
   * ⇒⇒ 端到端核不到（舞台是屏外的、量完就删）⇒⇒ 那就在单测里把两侧钉在一起 ⇒⇒ ⇒④
   */
  for (const size of ['A4', 'A3', 'B5'] as const) {
    const stage = paginationStageStyle(size);
    const frame = printFrameStyle(size);
    const paper = paperCssSize(size);
    expect(stage).toContain('width:' + paper.width);
    expect(frame).toContain('width:' + paper.width);
    expect(frame).toContain('height:' + paper.height);
  }
  /** **舞台与打印宿主的宽度取自同一处** ⇒⇒ 构造上就不会漂 ⇒⇒ ⇒④ */
  expect(paginationStageStyle('A4')).toContain('width:' + paperCssSize('A4').width);
});

it('prints only after the frozen document is ready', async () => {
  const {host} = await deliver();
  expect(host.print).toHaveBeenCalledOnce();
});

it('gives the print host the artifact name', async () => {
  /**
   * **宿主的 `title` 属性是无障碍名** ⇒⇒ 它也带着产物的名字 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 保存窗口的名字是另一处给的（顶层标题 ⇒⇒ 见下一条）⇒⇒ ⇒④
   */
  const {frame} = await deliver();
  expect(frame.title).toBe('paged');
  expect(frame.getAttribute('data-pdf-print-host')).toBe('');
});

it('lends the artifact name to the top-level title while printing and returns it afterwards', async () => {
  /**
   * **平台取的是顶层文档的标题** ⇒⇒ 不取被打印那一帧 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 所以 `print()` 那一刻顶层标题必须是产物名 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 平台是异步读的 ⇒⇒ 打印完还要保持 `TITLE_HOLD_DELAY` ⇒⇒ 之后换回原标题 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 出处：`docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` §1.4 ⇒⇒ ⇒④
   */
  vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
  document.title = 'MarkFlow 墨流';
  const {host} = await deliver();
  expect(host.titleAtPrint).toBe('paged');
  expect(document.title).toBe('paged');
  host.fire('afterprint');
  vi.advanceTimersByTime(TITLE_HOLD_DELAY - 1);
  expect(document.title).toBe('paged');
  vi.advanceTimersByTime(1);
  expect(document.title).toBe('MarkFlow 墨流');
});

it('returns the top-level title at once when the page goes away', async () => {
  document.title = 'MarkFlow 墨流';
  await deliver();
  expect(document.title).toBe('paged');
  window.dispatchEvent(new Event('pagehide'));
  expect(document.title).toBe('MarkFlow 墨流');
});

it('never records a borrowed name as the original title', () => {
  /** **连着借两次** ⇒⇒ 第二次记下的原标题必须是真的原标题 ⇒⇒ 不是第一次借来的名字 ⇒⇒ ⇒④ */
  document.title = 'MarkFlow 墨流';
  const first = borrowTopTitle('first');
  const second = borrowTopTitle('second');
  expect(document.title).toBe('second');
  first();
  expect(document.title).toBe('second');
  second();
  expect(document.title).toBe('MarkFlow 墨流');
});

it('leaves a title someone else set while the name was lent', () => {
  document.title = 'MarkFlow 墨流';
  const giveBack = borrowTopTitle('paged');
  document.title = '别人改的标题';
  giveBack();
  expect(document.title).toBe('别人改的标题');
});

it('keeps the print host for the spooler and releases it afterwards', async () => {
  vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
  const {frame, host} = await deliver();
  expect(document.body.contains(frame)).toBe(true);
  host.fire('afterprint');
  expect(document.body.contains(frame)).toBe(true);
  vi.advanceTimersByTime(FRAME_RELEASE_DELAY);
  expect(document.body.contains(frame)).toBe(false);
});

it('releases the print host immediately when the page goes away', async () => {
  const {frame} = await deliver();
  expect(document.body.contains(frame)).toBe(true);
  window.dispatchEvent(new Event('pagehide'));
  expect(document.body.contains(frame)).toBe(false);
});

it('never removes a print host before the release delay elapsed', async () => {
  vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
  const frame = document.createElement('iframe');
  document.body.append(frame);
  scheduleFrameRelease(frame);
  expect(document.body.contains(frame)).toBe(true);
  vi.advanceTimersByTime(FRAME_RELEASE_DELAY - 1);
  expect(document.body.contains(frame)).toBe(true);
  vi.advanceTimersByTime(1);
  expect(document.body.contains(frame)).toBe(false);
});

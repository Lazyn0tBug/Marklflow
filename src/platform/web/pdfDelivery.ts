import {withDeadline, waitForLayout} from '@marklflow/engine';
import type {PdfDeliveryReceipt} from '../../application/exports/exportService';
import type {ExportFile} from '../../application/exports/exportFile';
import {paperCssSize, type PaperSize} from '@marklflow/engine/model';

/** Web-only native PDF handoff. Input is complete frozen HTML, never source or PDF bytes. */
/** The system spooler keeps reading after the print dialog closes; destroying the frame too early truncates the output. */
export const FRAME_RELEASE_DELAY = 1500;
/**
 * **保存窗口的名字取自顶层文档的标题** ⇒⇒ 不取被打印那一帧 ⇒⇒⇒④
 * ⇒⇒ 而且是 `print()` 之后**异步**去读的 ⇒⇒ 标题要保持一段时间才换回 ⇒⇒⇒④
 * ⇒⇒ 出处：`docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` §1.4（StackOverflow 42014507 与其 gist 修订）⇒⇒⇒④
 */
export const TITLE_HOLD_DELAY = 3000;
/** 眼下借着的顶层标题 ⇒⇒ 同一时刻只借一次 ⇒⇒ 再借之前先还上一次的 ⇒⇒ 否则会把借来的名字当成原标题记下 ⇒⇒⇒④ */
let borrowedTitle: {previous: string; name: string} | null = null;
function returnTopTitle(): void {
  const borrowed = borrowedTitle;
  borrowedTitle = null;
  if (!borrowed) return;
  // **只还自己借的** ⇒⇒ 期间别人改过标题 ⇒⇒ 那是别人的 ⇒⇒ 不覆盖 ⇒⇒⇒④
  if (document.title === borrowed.name) document.title = borrowed.previous;
}
/**
 * **打印期间把产物的名字借给顶层标题** ⇒⇒ 系统保存窗口于是带着这个名字 ⇒⇒⇒④
 * ⇒⇒ 返回"还"的那一步 ⇒⇒ 调用方决定何时还 ⇒⇒⇒④
 */
export function borrowTopTitle(name: string): () => void {
  returnTopTitle();
  const borrowed = {previous: document.title, name};
  borrowedTitle = borrowed;
  document.title = name;
  return () => {
    if (borrowedTitle === borrowed) returnTopTitle();
  };
}
/**
 * The print host lives inside the viewport and is invisible there. A host parked outside the viewport is not
 * part of the rendered output, and printing a frame the browser never rendered yields an empty first print.
 */
/** 打印宿主按**文档的纸张尺寸** ✓ ⇒⇒ 与分页预览同一张纸 ✓。 */
export function printFrameStyle(paperSize: PaperSize = 'A4'): string {
  // **写纸张的毫米** ⇒⇒ 换算交给浏览器（CSS 的毫米由浏览器定义）⇒⇒ 与分页舞台同一份纸 ⇒⇒⇒④（测量层第 4a 条，L2）
  const paper = paperCssSize(paperSize);
  return (
    'position:fixed;left:0;top:0;width:' +
    paper.width +
    ';height:' +
    paper.height +
    ';border:0;opacity:0;pointer-events:none'
  );
}
let activeFrame: HTMLIFrameElement | null = null;

function removeFrame(frame: HTMLIFrameElement): void {
  try {
    frame.remove();
  } catch {
    /* 清理尽力而为：宿主已在卸页时拆走节点等情形 ⇒⇒ 没有可诊断的事实 ⇒⇒ 不记日志 ✓。 */
  }
  if (activeFrame === frame) activeFrame = null;
}
/** Release the print host after the spooler had time to flush, never before. */
export function scheduleFrameRelease(frame: HTMLIFrameElement): void {
  setTimeout(() => removeFrame(frame), FRAME_RELEASE_DELAY);
}
async function preparePrintFrame(
  html: string,
  paperSize: PaperSize,
  title: string,
): Promise<HTMLIFrameElement> {
  if (activeFrame) removeFrame(activeFrame);
  const frame = document.createElement('iframe');
  /**
   * **宿主的 `title` 属性是无障碍名** ⇒⇒ 不是保存窗口取名的地方 ⇒⇒⇒④
   * ⇒⇒ 保存窗口的名字由 `deliverPdfHtml` 借给**顶层**标题（`borrowTopTitle`）⇒⇒⇒④
   * ⇒⇒ 被打印那份文档自己的 `<title>` 也带着同一个名字（生成器给的）⇒⇒ 给另存的文档用 ⇒⇒⇒④
   */
  frame.title = title;
  /**
   * **宿主另有一个稳定的选择器** ⇒⇒ 名字会变 ⇒⇒ 找它不能靠标题 ⇒⇒⇒④
   */
  frame.setAttribute('data-pdf-print-host', '');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.style.cssText = printFrameStyle(paperSize);
  const loaded = new Promise<void>((resolve, reject) => {
    frame.onload = () => resolve();
    frame.onerror = () => reject(new Error('打印文档加载失败'));
  });
  const controller = new AbortController();
  const leave = () => {
    controller.abort(new Error('PDF导出页面已离开'));
    removeFrame(frame);
  };
  frame.srcdoc = html;
  try {
    window.addEventListener('pagehide', leave, {once: true});
    document.body.append(frame);
    await withDeadline(loaded, '打印文档就绪超时', 20000, controller.signal);
    const doc = frame.contentDocument;
    if (!doc) throw new Error('PDF导出文档不可读取');
    await waitForLayout(doc, doc, controller.signal);
    controller.signal.throwIfAborted();
    activeFrame = frame;
    return frame;
  } catch (error) {
    removeFrame(frame);
    throw error;
  } finally {
    window.removeEventListener('pagehide', leave);
    frame.onload = null;
    frame.onerror = null;
  }
}
export async function deliverPdfHtml(
  html: string,
  file: ExportFile,
  paperSize: PaperSize = 'A4',
): Promise<PdfDeliveryReceipt> {
  const frame = await preparePrintFrame(html, paperSize, file.baseName);
  const view = frame.contentWindow;
  if (!view) {
    removeFrame(frame);
    throw new Error('PDF导出窗口不可读取');
  }
  /**
   * **保存窗口的名字** ⇒⇒ 平台取的是**顶层**文档的标题 ⇒⇒ 打印前借给它 ⇒⇒⇒④
   * ⇒⇒ 打印完再保持 `TITLE_HOLD_DELAY` 才还 ⇒⇒ 平台是异步读的 ⇒⇒⇒④
   * ⇒⇒ 页面离开或打印出错 ⇒⇒ 立刻还 ⇒⇒⇒④
   */
  const returnTitle = borrowTopTitle(file.baseName);
  const afterPrint = () => {
    scheduleFrameRelease(frame);
    setTimeout(returnTitle, TITLE_HOLD_DELAY);
  };
  const cleanup = () => {
    view.removeEventListener('afterprint', cleanup);
    window.removeEventListener('pagehide', cleanup);
    returnTitle();
    removeFrame(frame);
  };
  // Print readiness comes from load/decode/fonts/layout inside the host document, never from an arbitrary sleep.
  try {
    view.addEventListener('afterprint', afterPrint, {once: true});
    window.addEventListener('afterprint', afterPrint, {once: true});
    window.addEventListener('pagehide', cleanup, {once: true});
    view.focus();
    view.print();
  } catch (error) {
    cleanup();
    throw error;
  }
  // 交给浏览器之后**说不准** ✓：打印对话框是系统窗口 ✓，它自己那边发生了什么
  // 这里看不到 ✓ —— 所以只说"已交由浏览器处理" ✓，不冒充 saved ✓。
  return 'handed-off';
}

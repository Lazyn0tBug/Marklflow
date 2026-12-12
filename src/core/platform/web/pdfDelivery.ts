import {withDeadline, waitForLayout} from '../../export/documentPrint';
import type {PdfDeliveryReceipt} from '../../../application/exports/exportService';
import type {ExportFile} from '../../../application/exports/exportFile';
import {paperCssSize, type PaperSize} from '../../model/paperSizes';
/** Web-only native PDF handoff. Input is complete frozen HTML, never source or PDF bytes. */
/** The system spooler keeps reading after the print dialog closes; destroying the frame too early truncates the output. */
export const FRAME_RELEASE_DELAY = 1500;
/**
 * The print host lives inside the viewport and is invisible there. A host parked outside the viewport is not
 * part of the rendered output, and printing a frame the browser never rendered yields an empty first print.
 */
/** 打印宿主按**文档的纸张尺寸** ✓ ⇒ ⇒ 与分页预览同一张纸 ✓。 */
export function printFrameStyle(paperSize: PaperSize = 'A4'): string {
  // **写纸张的毫米** ⇒⇒ 换算交给浏览器（CSS 的毫米由浏览器定义）⇒⇒ 与分页舞台同一份纸 ⇒⇒ ⇒④（测量层第 4a 条，L2）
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
  } catch {}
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
   * **应用把产物的名字交给打印宿主** ⇒⇒ ⇒④
   *
   * **这一处给的是宿主的 `title` 属性** ⇒⇒ 它是无障碍名 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ 被打印那份文档自己的 `<title>` 也带着同一个名字（生成器给的）⇒⇒ ⇒④
   *
   * **平台取哪个名字，未核** ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ Chrome 取**顶层**文档的 `document.title` ⇒⇒ 不取被打印那一帧 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ **⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ 所以"应用给了名字"与"保存窗口里是那个名字"是两件事 ⇒⇒ ⇒④**
   * ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ 前者已做 ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ 后者未证 ⇒⇒ ⇒④
   * ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ ⇒⇒ 证据与下一步见 `docs/reviews/export-pdf-filename-and-export-dialog-2026-12-12.md` ⇒⇒ ⇒④
   *
   * **原来写死一个中文占位** ⇒⇒ 落到保存窗口里至少不会是那个占位 ⇒⇒ ⇒④
   */
  frame.title = title;
  /**
   * **宿主另有一个稳定的选择器** ⇒⇒ 名字会变 ⇒⇒ 找它不能靠标题 ⇒⇒ ⇒④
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
  const cleanup = () => {
    view.removeEventListener('afterprint', cleanup);
    window.removeEventListener('pagehide', cleanup);
    removeFrame(frame);
  };
  // Print readiness comes from load/decode/fonts/layout inside the host document, never from an arbitrary sleep.
  try {
    view.addEventListener('afterprint', () => scheduleFrameRelease(frame), {once: true});
    window.addEventListener('afterprint', () => scheduleFrameRelease(frame), {once: true});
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

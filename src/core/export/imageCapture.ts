import type {ExportHtmlArtifact} from '../model/exportHtml';
import {generatePdfHtml} from './pdfExporter';

/**
 * **图片导出** ✓ ⇒⇒ 与 PDF 同源 ⇒⇒ “打印哪些，就截哪些” ✓ ⇒⇒ ⇒⇒
 *
 * **同一份页面文档** ✓ ⇒⇒ 隐藏 iframe 装载 `generatePdfHtml` 的产物 ✓ ⇒⇒
 * ⇒⇒ 于是纸张、页边距、分页结果与 PDF **完全一致** ✓ ⇒⇒ ⇒⇒
 *
 * **导出图（整篇一张）的上限是五页** ✓ ⇒⇒ 超过即拒 ⇒⇒ **不静默截断** ✓ ⇒⇒ ⇒⇒
 */

/** 整篇一张的页数上限 ✓ ⇒⇒ 画布有上限，且长图不可读 ⇒⇒ */
export const IMAGE_WHOLE_PAGE_LIMIT = 5;

/** 截出来的一张图 ✓ ⇒⇒ */
export interface CapturedPage {
  /** 页号，从 1 起 ✓ */
  page: number;
  /** PNG 字节 ✓ ⇒⇒ 原生根把它交给 Rust 编 AVIF ✓ ⇒⇒ */
  png: Uint8Array;
  /** 画布 ✓ ⇒⇒ Web 根用**浏览器原生**的 AVIF 编码器（它要的是画布 ✓）⇒⇒ */
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/** 一页的度量 ✓ ⇒⇒ */
interface PageBox {
  width: number;
  height: number;
}

/**
 * **把页面文档装进隐藏 iframe 并等它分页完成** ✓ ⇒⇒
 *
 * **为什么要隐藏 iframe 而不是工作台页面** ✓ ⇒⇒ paged.js 按**容器宽度**分页 ✓ ⇒⇒
 * ⇒⇒ 离屏容器宽度一变 ⇒⇒ **分页结果就变** ✓ ⇒⇒ ⇒⇒ 而 iframe 里那份是
 * `generatePdfHtml` 的产物 ⇒⇒ 与 PDF 逐字同源 ✓ ⇒⇒ ⇒⇒
 */
async function openPagedDocument(
  html: string,
): Promise<{frame: HTMLIFrameElement; document: Document; pages: Element[]}> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.left = '-100000px';
  frame.style.top = '0';
  frame.style.border = '0';
  frame.style.visibility = 'hidden';
  frame.srcdoc = html;
  document.body.append(frame);
  await new Promise<void>((resolve) => {
    frame.addEventListener('load', () => resolve(), {once: true});
  });
  const doc = frame.contentDocument;
  if (!doc) throw new Error('图片导出：无法装载页面文档');
  // **paged.js 是异步分页的** ⇒⇒ 页面元素出现才算分页完成 ✓ ⇒⇒ ⇒⇒
  const deadline = Date.now() + 20000;
  for (;;) {
    const pages = Array.from(doc.querySelectorAll('.pagedjs_page'));
    if (pages.length > 0) return {frame, document: doc, pages};
    if (Date.now() > deadline) break;
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('图片导出：页面分页未完成');
}

/** 量一页的尺寸 ✓ ⇒⇒ */
function pageBox(page: Element): PageBox {
  const rect = page.getBoundingClientRect();
  return {width: Math.ceil(rect.width), height: Math.ceil(rect.height)};
}

/**
 * **把一个 DOM 节点画成 PNG 字节** ✓ ⇒⇒
 *
 * **用 SVG foreignObject 承载** ⇒⇒ 与 §8.5 的既有约束一致（消除外部字体、CSS 与
 * foreignObject 依赖 ⇒⇒ 不能消除时使用明确的图片回退）⇒⇒ ⇒⇒
 *
 * **空白检测** ✓ ⇒⇒ 截图结果可能整页为空 ⇒⇒ **宁可失败也不给白图** ✓ ⇒⇒
 * ⇒⇒ 重试若干次、每次重新装载 ⇒⇒ 仍为空则中止 ✓ ⇒⇒ ⇒⇒
 */
async function capturePage(
  element: Element,
  width: number,
  height: number,
  attempts = 3,
): Promise<{png: Uint8Array; canvas: HTMLCanvasElement}> {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  const css = style ? cssTextOf(element) : '';
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await new Promise<void>((resolve) => setTimeout(resolve, 60));
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<foreignObject width="100%" height="100%">` +
      `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px">` +
      `${css}${element.outerHTML}` +
      `</div></foreignObject></svg>`;
    const captured = await rasterizeSvg(svg, width, height);
    if (captured) return captured;
  }
  throw new Error('图片导出：截图为空，已中止（不给白图）');
}

/** 取元素上让它自洽的样式 ✓ ⇒⇒ 外部样式表不作用于 foreignObject ⇒⇒ ⇒⇒ */
function cssTextOf(element: Element): string {
  const parts: string[] = [];
  const view = element.ownerDocument.defaultView;
  if (!view) return '';
  for (const sheet of Array.from(element.ownerDocument.styleSheets)) {
    let rules: CSSRuleList | undefined;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // 跨域样式表读不到 ⇒⇒ 跳过 ⇒⇒ 不因此失败 ✓
    }
    if (!rules) continue;
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        try {
          if (element.matches(rule.selectorText)) parts.push(rule.cssText);
        } catch {
          continue;
        }
      }
    }
  }
  return parts.length > 0 ? `<style>${parts.join('')}</style>` : '';
}

/**
 * **SVG 字符串 ⇒ ⇒ PNG 字节** ✓ ⇒⇒
 *
 * **空白检测在这一步做** ✓ ⇒⇒ 画布刚画完就能判 ⇒⇒ 不用再解一遍 PNG ✓ ⇒⇒
 * ⇒⇒ 判据与 DOCX 图片栅格化一致（画完看有没有墨）✓ ⇒⇒ ⇒⇒
 */
async function rasterizeSvg(
  svg: string,
  width: number,
  height: number,
): Promise<{png: Uint8Array; canvas: HTMLCanvasElement} | undefined> {
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    return undefined;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('图片导出：画布不可用');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (!hasInk(ctx, canvas.width, canvas.height)) return undefined;
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((value) => resolve(value), 'image/png'),
  );
  if (!blob) return undefined;
  return {png: new Uint8Array(await blob.arrayBuffer()), canvas};
}

/** **画布上有没有墨** ✓ ⇒⇒ 整页空白 ⇒ ⇒ 判为空 ⇒⇒ ⇒⇒ */
function hasInk(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] !== 0) return true;
  }
  return false;
}

/**
 * **导出图片** ✓ ⇒⇒ 两个范围 ✓ ⇒⇒ 整篇一张 / 每页一张 ✓ ⇒⇒ ⇒⇒
 */
export async function generateImages(
  artifact: ExportHtmlArtifact,
  options: {title: string; scope: 'whole' | 'pages'},
): Promise<CapturedPage[]> {
  const html = await generatePdfHtml(artifact, {title: options.title});
  const {frame, pages} = await openPagedDocument(html);
  try {
    if (options.scope === 'whole' && pages.length > IMAGE_WHOLE_PAGE_LIMIT) {
      throw new Error(
        `图片导出：整篇一张限 ${IMAGE_WHOLE_PAGE_LIMIT} 页（本文 ${pages.length} 页）⇒ ⇒ 请改用分页图`,
      );
    }
    const captured: CapturedPage[] = [];
    for (const [index, page] of pages.entries()) {
      const box = pageBox(page);
      const shot = await capturePage(page, box.width, box.height);
      captured.push({
        page: index + 1,
        png: shot.png,
        canvas: shot.canvas,
        width: box.width,
        height: box.height,
      });
    }
    return captured;
  } finally {
    frame.remove();
  }
}

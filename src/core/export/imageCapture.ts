import type {ExportHtmlArtifact} from '../model/exportHtml';
import {ImagePageLimitError} from '../model/exportErrors';
import {generatePdfHtml} from './pdfExporter';

/**
 * **模型：图片导出** ✓ ⇒⇒
 *
 * **实体**：冻结产物 ⇒ ⇒ 页 ⇒ ⇒ 导出图（整篇一张 ✓）/ 分页图（每页一张 ✓）✓ ⇒⇒
 * **关系**：两者取**同一份分页结果** ⇒ ⇒ **不重新分页** ✓ ⇒ ⇒ 纸张与页边距因此与 PDF 一致 ✓（`INV-IMG-1` ✓）⇒⇒
 * **不变量**：导出图 ≤ 五页 ⇒ ⇒ 超限即拒 ✓（`INV-IMG-2` ✓）；导出图 = **整篇合成的一张** ✓（`INV-IMG-9` ✓）；截图**带上那一页的样式** ✓（`INV-IMG-10` ✓）；整页空白即失败 ✓（`INV-IMG-6` ✓）⇒⇒
 * **边界**：不负责编码格式 ✓ ⇒ ⇒ 不负责保存对话框 ✓ ⇒ ⇒ ⇒⇒
 * **出处**：设计 §8.6 ✓ ⇒ ⇒ 不变量编号 `INV-IMG-*` ✓ ⇒ ⇒ ⇒⇒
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
  const css = cssTextOf(element.ownerDocument);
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

/**
 * **把这个文档的样式抄成一段 CSS** ✓ ⇒⇒ 外部样式表不作用于 foreignObject ⇒⇒
 * ⇒⇒ 因此要**整份带进去** ✓ ⇒⇒ ⇒⇒
 *
 * **为什么整份带** ✓ ⇒⇒ 只带"命中页面元素"的那几条 ⇒⇒ **页内内容的样式全丢** ✓ ⇒⇒
 * ⇒⇒（标题 ✓、段落 ✓、表格 ✓、代码块 ✓ …… 都不命中页面元素自己 ✓）⇒⇒ ⇒⇒
 *
 * **为什么不按类型挑规则** ✓ ⇒⇒ **跨 realm 的 `instanceof` 不成立** ✓ ⇒⇒
 * ⇒⇒ 那个 iframe 里的规则**不是本窗口的** `CSSStyleRule` ✓ ⇒⇒ ⇒⇒
 * ⇒⇒ 用 `instanceof` 挑 ⇒⇒ **一条都挑不出来** ⇒⇒ 于是样式全丢 ⇒⇒ ⇒⇒
 * ⇒⇒ `cssText` 是**字符串属性** ✓ ⇒⇒ 跨 realm 照样读得到 ✓ ⇒⇒ ⇒⇒
 */
function cssTextOf(doc: Document): string {
  const parts: string[] = [];
  for (const sheet of Array.from(doc.styleSheets)) {
    let rules: CSSRuleList | undefined;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // 跨域样式表读不到 ⇒⇒ 跳过 ⇒⇒ 不因此失败 ✓
    }
    if (!rules) continue;
    for (const rule of Array.from(rules)) {
      const text = rule.cssText;
      if (text) parts.push(text);
    }
  }
  return parts.length > 0 ? `<style>${parts.join('\n')}</style>` : '';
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
 * **把几页合成一张** ✓ ⇒⇒ "导出图"要的是**整篇一张** ✓ ⇒⇒ ⇒⇒（`INV-IMG-9` ✓）⇒⇒
 *
 * **为什么在这里合** ⇒⇒ 只有这里拿着每一页的画布 ✓ ⇒⇒ ⇒⇒
 * **高度** ⇒⇒ 至多五页之和 ⇒⇒ 在浏览器的画布上限之内 ✓ ⇒⇒ ⇒⇒
 */
async function composePages(pages: CapturedPage[]): Promise<CapturedPage> {
  const width = Math.max(...pages.map((page) => page.width));
  const height = pages.reduce((total, page) => total + page.height, 0);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('图片导出：画布不可用');
  let offset = 0;
  for (const page of pages) {
    ctx.drawImage(page.canvas, 0, offset);
    offset += page.height;
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((value) => resolve(value), 'image/png'),
  );
  if (!blob) throw new Error('图片导出：合成失败');
  return {
    page: 1,
    png: new Uint8Array(await blob.arrayBuffer()),
    canvas,
    width: canvas.width,
    height: canvas.height,
  };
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
      // **超限即拒** ⇒ ⇒ 不是截断 ⇒ ⇒ 带着页数与上限抛出去 ⇒ ⇒ 上层据此给一句话 ⇒ ⇒ ⇒⇒
      throw new ImagePageLimitError(pages.length, IMAGE_WHOLE_PAGE_LIMIT);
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
    // **整篇一张 ⇒ ⇒ 把几页合成一张** ✓ ⇒⇒ 每页一张 ⇒ ⇒ 各页各的 ✓ ⇒⇒ ⇒⇒
    if (options.scope === 'whole') return [await composePages(captured)];
    return captured;
  } finally {
    frame.remove();
  }
}

/**
 * **这份文档有几页** ✓ ⇒⇒ 界面据此**提前禁用**超限的那张卡 ✓ ⇒⇒ ⇒⇒
 *
 * **为什么要提前问** ✓ ⇒⇒ 页数只有分页后才知道 ✓ ⇒⇒ ⇒⇒ 而"导出图"的上限是五页 ✓
 * ⇒⇒ ⇒⇒ 若等到导出时才知道 ⇒⇒ 用户已经点了导出 ⇒⇒ 那不算"提示并禁止" ✓ ⇒⇒ ⇒⇒
 */
export async function countPages(artifact: ExportHtmlArtifact): Promise<number> {
  const html = await generatePdfHtml(artifact, {title: artifact.meta.title});
  const {frame, pages} = await openPagedDocument(html);
  try {
    return pages.length;
  } finally {
    frame.remove();
  }
}

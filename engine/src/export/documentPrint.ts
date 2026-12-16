import {pageCss} from '../render/pagePresentation';
import type {DocumentRecord} from '../model/document';
import {themeSchema} from '../model/themeSchema';
export function printCss(doc: DocumentRecord): string {
  const theme = themeSchema.parse(doc.theme);
  return pageCss(theme.margins, theme.paperSize);
}
export function withDeadline<T>(
  promise: Promise<T>,
  message: string,
  ms = 20000,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      cleanup();
      const reason: unknown = signal?.reason;
      reject(reason instanceof Error ? reason : new Error('布局等待已取消'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(message));
    }, ms);
    // Attach both handlers even for an already-aborted signal: late native failures stay observed.
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      },
    );
    signal?.addEventListener('abort', onAbort, {once: true});
    if (signal?.aborted) onAbort();
  });
}
/**
 * **图片就绪的两种口径** ✓：
 * - `required`（默认，导出链）：解码失败 / 无尺寸判整场失败 ⇒⇒ **不产出缺图文件** ✓（导出门禁 ✓）。
 * - `degraded`（分页预览）：**与流式预览同尺** ⇒⇒ 资产管线对未解析引用**故意**保留原 src
 *   （[本地资源支持](../../../docs/design/local-resource-support-2026-11-09.md) §2/§6：单条失败不整档失败 ✓），
 *   预览分页不得因此整场判负 ⇒⇒ 裂图照排 ✓，状态区照常报计数 ✓。
 */
export interface LayoutReadiness {
  images?: 'required' | 'degraded';
}
export async function waitForLayout(
  root: ParentNode,
  doc: Document = document,
  signal?: AbortSignal,
  readiness: LayoutReadiness = {},
): Promise<void> {
  signal?.throwIfAborted();
  const degradeImages = readiness.images === 'degraded';
  await withDeadline(
    Promise.all(
      Array.from(root.querySelectorAll('img,svg image')).map(async (element) => {
        const isHtmlImage = element.localName === 'img';
        const image = isHtmlImage ? (element as HTMLImageElement) : new Image();
        if (!isHtmlImage)
          image.src = element.getAttribute('href') || element.getAttribute('xlink:href') || '';
        if (typeof image.decode === 'function') {
          try {
            await image.decode();
          } catch (error) {
            // 浏览器原始错误（EncodingError 等）只在导出口径透传 ✓；预览降级照排 ✓。
            if (!degradeImages) throw error;
            return;
          }
        }
        if (!image.complete || !image.naturalWidth) {
          if (!degradeImages)
            throw new Error('图片未就绪：' + image.getAttribute('src')?.slice(0, 100));
        }
      }),
    ),
    '图片就绪超时',
    20000,
    signal,
  );
  if (doc.fonts) await withDeadline(doc.fonts.ready, '字体就绪超时', 20000, signal);
  const view = doc.defaultView || window;
  let first: number | undefined, second: number | undefined;
  try {
    await withDeadline(
      new Promise<void>((resolve) => {
        first = view.requestAnimationFrame(() => {
          second = view.requestAnimationFrame(() => resolve());
        });
      }),
      '布局就绪超时',
      20000,
      signal,
    );
  } finally {
    if (first !== undefined) view.cancelAnimationFrame(first);
    if (second !== undefined) view.cancelAnimationFrame(second);
  }
}

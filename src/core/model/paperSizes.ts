/**
 * 纸张尺寸 ✓：**封闭词表** ✓ ⇒ ⇒ 每种纸的物理尺寸只在这里定义一次 ✓。
 *
 * **只给毫米** ⇒⇒ 屏幕上的长度由浏览器从 CSS 毫米换算 ⇒⇒ 应用不自己按 96dpi 换 ⇒⇒ ⇒④（测量层第 4a 条，L2）
 */
export const PAPER_SIZE_NAMES = ['A4', 'A3', 'B5'] as const;
export type PaperSize = (typeof PAPER_SIZE_NAMES)[number];

export const PAPER_SIZES: Readonly<Record<PaperSize, {widthMm: number; heightMm: number}>> = {
  A4: {widthMm: 210, heightMm: 297},
  A3: {widthMm: 297, heightMm: 420},
  B5: {widthMm: 176, heightMm: 250},
};

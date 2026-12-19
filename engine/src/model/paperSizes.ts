/**
 * 纸张尺寸 ✓：**封闭词表** ✓ ⇒⇒ 每种纸的物理尺寸只在这里定义一次 ✓。
 *
 * **只给毫米** ⇒⇒ 屏幕上的长度由浏览器从 CSS 毫米换算 ⇒⇒ 应用不自己按 96dpi 换 ⇒⇒⇒④（测量层第 4a 条，L2）
 *
 * **常量在代码里** ✓（2026-12-19 起契约 JSON 不进交付物 ✓）⇒⇒ 页面侧与原生侧各持一份常量 ✓
 * ⇒⇒ 契约 `docs/contracts/paper-sizes.json` 是**测试对账基准** ✓ ⇒⇒ 两侧常量都被测试盯住 ✓
 * ⇒⇒ 页面侧 `tests/unit/paper-sizes.test.ts` ✓ ⇒⇒ 原生侧 `src-tauri/src/paper.rs` 的 `#[cfg(test)]` ✓ ⇒⇒⇒④
 */
export const PAPER_SIZE_NAMES = ['A4', 'A3', 'B5'] as const;
export type PaperSize = (typeof PAPER_SIZE_NAMES)[number];

/**
 * **每种纸的宽高** ✓ ⇒⇒ 交付物里只有这份常量 ✓ ⇒⇒ 契约 JSON 不进 bundle ✓ ⇒⇒⇒④
 *
 * **名字是字面量** ⇒⇒ `PaperSize` 要字面量类型 ✓ ⇒⇒ 常量与契约的对齐由测试盯住 ✓
 * ⇒⇒ 改契约不改这边 ⇒⇒ `paper-sizes.test.ts` 红 ✓ ⇒⇒⇒④
 */
export const PAPER_SIZES: Readonly<Record<PaperSize, {widthMm: number; heightMm: number}>> = {
  A4: {widthMm: 210, heightMm: 297},
  A3: {widthMm: 297, heightMm: 420},
  B5: {widthMm: 176, heightMm: 250},
};

/**
 * **这张纸在屏幕上的 CSS 尺寸** ⇒⇒ 分页舞台与打印宿主都用它 ⇒⇒⇒④
 *
 * **为什么是一处** ⇒⇒ 同一张纸两处写 ⇒⇒ 改了一处就漂 ⇒⇒⇒④
 * ⇒⇒ 两处都从这里取 ⇒⇒ 构造上就不会漂 ⇒⇒⇒④
 *
 * **为什么写毫米** ⇒⇒ 换算交给浏览器 ⇒⇒ 应用不自己按 96dpi 换 ⇒⇒⇒④
 */
export function paperCssSize(size: PaperSize): {width: string; height: string} {
  const paper = PAPER_SIZES[size];
  return {width: paper.widthMm + 'mm', height: paper.heightMm + 'mm'};
}

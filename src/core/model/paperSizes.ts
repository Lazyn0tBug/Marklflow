import contract from '../../../docs/contracts/paper-sizes.json';

/**
 * 纸张尺寸 ✓：**封闭词表** ✓ ⇒ ⇒ 每种纸的物理尺寸只在这里定义一次 ✓。
 *
 * **只给毫米** ⇒⇒ 屏幕上的长度由浏览器从 CSS 毫米换算 ⇒⇒ 应用不自己按 96dpi 换 ⇒⇒ ⇒④（测量层第 4a 条，L2）
 *
 * **尺寸本身在契约里** ✓（`docs/contracts/paper-sizes.json` ✓）⇒ ⇒ 页面侧与原生侧共用同一份 ⇒⇒ ⇒④
 * ⇒ ⇒ 原生侧那一份由 `src-tauri/src/paper.rs` 读同一个文件 ✓ ⇒ ⇒ 改一处即两处 ✓ ⇒ ⇒ ⇒④
 */
export const PAPER_SIZE_NAMES = ['A4', 'A3', 'B5'] as const;
export type PaperSize = (typeof PAPER_SIZE_NAMES)[number];

/**
 * **每种纸的宽高** ✓ ⇒ ⇒ 从契约那份取 ✓ ⇒ ⇒ 不在这里另抄一份 ✓ ⇒ ⇒ ⇒④
 *
 * **为什么名字是手写的** ⇒⇒ `PaperSize` 要的是**字面量** ✓ ⇒ ⇒ 从 JSON 派生会退化成 `string` ✓
 * ⇒ ⇒ ⇒④ ⇒ ⇒ 于是名字手写 ✓ ⇒ ⇒ 但**键必须与契约一致** ⇒ ⇒ 那由 `tests/unit/paper-sizes.test.ts` 盯住 ✓ ⇒ ⇒ ⇒④
 */
export const PAPER_SIZES: Readonly<Record<PaperSize, {widthMm: number; heightMm: number}>> =
  contract.sizes;

/**
 * **这张纸在屏幕上的 CSS 尺寸** ⇒⇒ 分页舞台与打印宿主都用它 ⇒⇒ ⇒④
 *
 * **为什么是一处** ⇒⇒ 同一张纸两处写 ⇒⇒ 改了一处就漂 ⇒⇒ ⇒④
 * ⇒⇒ 两处都从这里取 ⇒⇒ 构造上就不会漂 ⇒⇒ ⇒④
 *
 * **为什么写毫米** ⇒⇒ 换算交给浏览器 ⇒⇒ 应用不自己按 96dpi 换 ⇒⇒ ⇒④
 */
export function paperCssSize(size: PaperSize): {width: string; height: string} {
  const paper = PAPER_SIZES[size];
  return {width: paper.widthMm + 'mm', height: paper.heightMm + 'mm'};
}

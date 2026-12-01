/**
 * **模型：导出产物词表（封闭）** ✓ ⇒⇒
 *
 * **实体**：落盘的那一件（可编辑 HTML ✓ / 纯净 HTML ✓ / DOCX ✓ / PDF ✓ / 原始 ✓ / 资源包 ✓ / 四支图片 ✓）⇒⇒
 * **关系**：产物名 ⇒⇒ 后缀与 mime ⇒⇒ **不记界面上的那张卡** ⇒⇒ ⇒⇒
 * **不变量**：**只带为真的** ⇒⇒ **名字只有一处事实** ⇒⇒ ⇒⇒
 * **边界**：不带页数 ✓ ⇒⇒ 不带目标 ✓ ⇒⇒ ⇒⇒
 * **出处**：设计 §8.6 ✓ ⇒ ⇒ ⇒⇒
 */

/**
 * **导出产物名** ✓ ⇒⇒ 封闭枚举 ✓ ⇒⇒ **两侧各有一份代码** ✓ ⇒⇒
 * ⇒ ⇒ **必须同步改** ⇒ ⇒ **比对脚本兜住** ✓ ⇒ ⇒ ⇒⇒
 *
 * **为什么记产物而不是目标** ✓ ⇒⇒ 目标 `html` 对应两个产物（可编辑 ✓ / 纯净 ✓）⇒⇒
 * ⇒ ⇒ 记目标就分不出是哪一个 ⇒⇒ ⇒⇒
 * ⇒ ⇒ ⇒⇒ **为什么与 Rust 那份一样** ✓ ⇒⇒ **一份名字两处拼写就会漂** ✓ ⇒⇒
 * ⇒ ⇒ ⇒⇒ **比对脚本** ✓ ⇒⇒ `scripts/check-message-vocabulary.ts` ✓ ⇒ ⇒ ⇒⇒
 */
export const EXPORT_FORMATS = [
  'editable-html',
  'reading-html',
  'docx',
  'print-pdf',
  'markdown',
  'markdown-bundle',
  'image-png',
  'image-avif',
  'image-pages-png',
  'image-pages-avif',
] as const;

/** **导出产物** ✓ ⇒⇒ 取值来自上面那份封闭清单 ✓ ⇒⇒ ⇒⇒ */
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

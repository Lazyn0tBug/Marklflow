/**
 * **模型：导出产物词表（封闭）** ✓ ⇒⇒
 *
 * **实体**：落盘的那一件（可编辑 HTML ✓ / 纯净 HTML ✓ / DOCX ✓ / PDF ✓ / 原始 ✓ / 资源包 ✓ / 四支图片 ✓）⇒⇒
 * **关系**：产物名 ⇒⇒ 后缀与 mime ⇒⇒ **不记界面上的那张卡** ⇒⇒
 * **不变量**：**只带为真的** ⇒⇒ **名字只有一处事实** ⇒⇒
 * **边界**：不带页数 ✓ ⇒⇒ 不带目标 ✓ ⇒⇒
 * **出处**：设计 §8.6 ✓ ⇒⇒
 */

/**
 * **导出产物名** ✓ ⇒⇒ 封闭枚举 ✓ ⇒⇒ **两侧各有一份代码** ✓ ⇒⇒
 * ⇒⇒ **必须同步改** ⇒⇒ **比对脚本兜住** ✓ ⇒⇒
 *
 * **为什么记产物而不是目标** ✓ ⇒⇒ 目标 `html` 对应两个产物（可编辑 ✓ / 纯净 ✓）⇒⇒
 * ⇒⇒ 记目标就分不出是哪一个 ⇒⇒
 * ⇒⇒ **为什么与 Rust 那份一样** ✓ ⇒⇒ **一份名字两处拼写就会漂** ✓ ⇒⇒
 * ⇒⇒ **比对脚本** ✓ ⇒⇒ `scripts/check-message-vocabulary.ts` ✓ ⇒⇒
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

/** **导出产物** ✓ ⇒⇒ 取值来自上面那份封闭清单 ✓ ⇒⇒ */
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

// ---- 格式注册表（§3.1 第 6 件 ✓，2026-12-16 立）----
// **引擎声明"能产什么、各要什么"** ✓：这是**运行期**的注册表（检查期的不变量清单在
// `scripts/check-export-artifacts.ts` ✓，与 Rust `export_formats!` 由 `check:export-artifacts` 直接对账 ✓）。
// **交付要求由产物元数据携带**（纸张走文档 `presentation.page.size` ✓）——注册表只记产物自身的恒常属性 ✓。
// **不归它管** ✓：可用性（环境里有没有 AVIF 编码器是宿主事实 ✓）、文件名清洗（应用 ✓）、恢复动作 ✓。

import type {MathMode} from './document';
export type {MathMode};

/** **一格注册项** ✓：恒常属性（后缀/mime 与 `check:export-artifacts` 逐字一致 ✓）。 */
export interface ExportFormatSpec {
  /** 交付后缀（与 exportFile 原映射逐字一致 ✓——那份重复映射已删，这里是唯一运行期事实 ✓）。 */
  extension: string;
  mime: string;
  /** **是否需要宿主捕获** ✓：canvas 栅格化是宿主能力 ⇒⇒ 引擎声明需要、装配方供 ✓。 */
  needsCapture: boolean;
  /** **数学形态约束** ✓：本产物链接受的 mathMode 取值（docx 的 mathml 走原生 OOML ✓、svg 落图形层 ✓）。 */
  mathModes: readonly MathMode[];
}

const ANY_MATH: readonly MathMode[] = ['mathml', 'svg'];

/** **注册表本体** ✓：一格式一格 ✓；改动 = 行为变更 = 升 `ENGINE_VERSION` ✓。 */
export const EXPORT_FORMAT_SPECS: Record<ExportFormat, ExportFormatSpec> = {
  'editable-html': {
    extension: '.markflow.html',
    mime: 'text/html',
    needsCapture: false,
    mathModes: ANY_MATH,
  },
  'reading-html': {extension: '.html', mime: 'text/html', needsCapture: false, mathModes: ANY_MATH},
  docx: {
    extension: '.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    needsCapture: false,
    mathModes: ANY_MATH,
  },
  'print-pdf': {
    extension: '.pdf',
    mime: 'application/pdf',
    needsCapture: false,
    mathModes: ANY_MATH,
  },
  markdown: {extension: '.md', mime: 'text/markdown', needsCapture: false, mathModes: ANY_MATH},
  'markdown-bundle': {
    extension: '.zip',
    mime: 'application/zip',
    needsCapture: false,
    mathModes: ANY_MATH,
  },
  'image-png': {extension: '.png', mime: 'image/png', needsCapture: true, mathModes: ANY_MATH},
  'image-avif': {extension: '.avif', mime: 'image/avif', needsCapture: true, mathModes: ANY_MATH},
  // **两支分页图后缀与 mime 相同** ✓ ⇒⇒ ZIP 外面看不出编码 ✓ ⇒⇒ 里面那批页图才区分 ✓
  'image-pages-png': {
    extension: '.zip',
    mime: 'application/zip',
    needsCapture: true,
    mathModes: ANY_MATH,
  },
  'image-pages-avif': {
    extension: '.zip',
    mime: 'application/zip',
    needsCapture: true,
    mathModes: ANY_MATH,
  },
};

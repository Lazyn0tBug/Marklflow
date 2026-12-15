import filenamify from 'filenamify/browser';
import {type ExportFormat} from '@marklflow/engine/src/model/exportFormats';
/**
 * **模型：导出目标与产物** ✓ ⇒⇒
 *
 * **实体**：目标（对话框上的那张卡 ✓）⇒⇒ 开关（组内的差别 ✓）⇒⇒ 产物（真正落盘的文件 ✓）⇒⇒
 * **关系**：目标 + 开关 ⇒⇒ **一处**映射出产物 ✓ ⇒⇒ 产物自身（后缀 ✓、mime ✓）**不随目标变** ✓ ⇒⇒
 * **不变量**：产物共十个 ✓ ⇒⇒ 前六个是既有六支 ✓ ⇒⇒ 图片四支（整篇 PNG ✓、整篇 AVIF ✓、分页 PNG 打包 ✓、分页 AVIF 打包 ✓）⇒⇒
 * **边界**：不生成字节 ✓ ⇒⇒ 不保存 ✓ ⇒⇒
 * **出处**：设计 §8.6（图片组 ✓）⇒⇒
 */
/**
 * **产物名只有一处事实** ✓ ⇒⇒ 那份封闭清单在 `core/model/exportFormats` ✓
 * ⇒⇒ **日志要记的也是它** ✓ ⇒⇒ 两处各有一份就会漂 ✓ ⇒⇒
 */
export type {ExportFormat};
/**
 * **导出对话框上的目标** ✓ ⇒⇒ 组内的差别由**该组自己的开关**决定 ✓ ⇒⇒
 * 产物因此收成**几张卡 + 几个开关** ✓ ⇒⇒ 导出页不会随新产物一路变长 ✓ ⇒⇒
 */
export type ExportTarget = 'html' | 'markdown' | 'docx' | 'pdf' | 'image-whole' | 'image-pages';
/** 两个开关 ✓ ⇒⇒ **各只管自己那一组** ✓ ⇒⇒ 互不影响 ✓ ⇒⇒ */
export interface ExportOptions {
  target: ExportTarget;
  /** HTML 组：带不带源载荷 ✓（带 ⇒⇒ 可再编辑、可恢复原始 Markdown ✓） */
  includeSourcePayload: boolean;
  /** Markdown 组：带不带图片等资源 ✓（带 ⇒⇒ 打成 .zip ✓） */
  includeAssets: boolean;
  /** 图片组的编码格式 ✓ ⇒⇒ 只在 `image-*` 目标下有意义 ✓ */
  imageCodec?: ImageCodec;
}
/**
 * **目标 + 开关 ⇒⇒ 具体产物** ✓ ⇒⇒ 映射**只有这一处** ✓ ⇒⇒
 * 产物本身（后缀、mime、服务层）**一个字没改** ✓ ⇒⇒ 文件名契约与既有测试不受影响 ✓ ⇒⇒
 *
 * **分页图也分两支** ✓ ⇒⇒ PNG 一支 ✓、AVIF 一支 ✓ ⇒⇒
 * **为什么** ✓ ⇒⇒ 产物要**自己说清**自己是哪种编码 ✓ ⇒⇒
 * ⇒⇒ 否则服务层只能"猜" ⇒⇒ 那张卡上的单选就白给了 ✓ ⇒⇒
 */
export function resolveFormat(options: ExportOptions): ExportFormat {
  if (options.target === 'html')
    return options.includeSourcePayload ? 'editable-html' : 'reading-html';
  if (options.target === 'markdown') return options.includeAssets ? 'markdown-bundle' : 'markdown';
  if (options.target === 'image-whole')
    return options.imageCodec === 'avif' ? 'image-avif' : 'image-png';
  if (options.target === 'image-pages')
    return options.imageCodec === 'avif' ? 'image-pages-avif' : 'image-pages-png';
  return options.target === 'docx' ? 'docx' : 'print-pdf';
}
export interface ExportFile {
  name: string;
  baseName: string;
  extension: string;
  mime: string;
}
const formats: Record<ExportFormat, {extension: string; mime: string}> = {
  'editable-html': {extension: '.markflow.html', mime: 'text/html'},
  'reading-html': {extension: '.html', mime: 'text/html'},
  docx: {
    extension: '.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  'print-pdf': {extension: '.pdf', mime: 'application/pdf'},
  markdown: {extension: '.md', mime: 'text/markdown'},
  'markdown-bundle': {extension: '.zip', mime: 'application/zip'},
  'image-png': {extension: '.png', mime: 'image/png'},
  'image-avif': {extension: '.avif', mime: 'image/avif'},
  // **两支分页图后缀与 mime 相同** ✓ ⇒⇒ ZIP 外面看不出编码 ✓ ⇒⇒ 里面那批页图才区分 ✓ ⇒⇒
  'image-pages-png': {extension: '.zip', mime: 'application/zip'},
  'image-pages-avif': {extension: '.zip', mime: 'application/zip'},
};
const fallback = 'MarkFlow-Document';
const suffix = /\.(?:markflow\.html|html|pdf|docx|md|zip|png|avif)$/i;
const cleaning = {replacement: '_', maxLength: Number.POSITIVE_INFINITY};
const encoder = new TextEncoder();
let segmenter: Intl.Segmenter | undefined;
function stripOutputSuffixes(input: string): string {
  let base = input.trim().replace(/[. ]+$/g, '');
  while (suffix.test(base))
    base = base
      .replace(suffix, '')
      .trim()
      .replace(/[. ]+$/g, '');
  return base;
}
function cleanBase(input: string): string {
  const base = stripOutputSuffixes(input);
  return base ? stripOutputSuffixes(filenamify(base, cleaning)) || fallback : fallback;
}
/** The library cleans names; this product policy budgets UTF-8 bytes, not UTF-16 units. */
function fitUtf8(input: string, budget: number): string {
  segmenter ??= new Intl.Segmenter(undefined, {granularity: 'grapheme'});
  let result = '',
    bytes = 0;
  for (const {segment} of segmenter.segment(input)) {
    const size = encoder.encode(segment).length;
    if (bytes + size > budget) break;
    result += segment;
    bytes += size;
  }
  return result;
}
/** One portable suggestion for downloads, save pickers and the native PDF job title. */
export function exportFile(input: string, format: ExportFormat): ExportFile {
  const {extension, mime} = formats[format],
    budget = 255 - encoder.encode(extension).length;
  // Re-clean a bounded prefix: truncation can expose a device stem or output suffix.
  const baseName = cleanBase(fitUtf8(cleanBase(input), budget));
  return {baseName, name: baseName + extension, extension, mime};
}

/** 图片的编码格式 ✓ ⇒⇒ **二选一** ✓ ⇒⇒ 与"带不带"那类开关不同类 ✓ ⇒⇒ */
export type ImageCodec = 'png' | 'avif';
/** 图片的范围 ✓：**整篇一张** ✓ ／ **每页一张打包成 zip** ✓ ⇒⇒ */
export type ImageScope = 'whole' | 'pages';
/**
 * **分页图在 zip 里的文件名** ✓ ⇒⇒ `a_001.png` ✓、`a_002.png` ✓ ……
 *
 * **序号从 1 起、三位补零** ✓ ⇒⇒ 排序即页序 ✓ ⇒⇒ 解压后不用再猜哪张是第几页 ✓ ⇒⇒
 * **后缀跟着编码格式走** ✓ ⇒⇒ PNG ⇒⇒ `.png` ✓；AVIF ⇒⇒ `.avif` ✓ ⇒⇒
 */
export function imagePageName(baseName: string, page: number, codec: ImageCodec): string {
  const index = String(Math.max(1, Math.trunc(page))).padStart(3, '0');
  const tail = `_${index}.${codec}`;
  // **整个条目名要进 255 字节** ✓ ⇒⇒ 基名让出后缀那几字节 ✓ ⇒⇒
  // **拼上就超** ⇒⇒ ZIP 在 Windows 与 macOS 上解不开 ✓ ⇒⇒ ⇒④
  // **重新洗一遍** ✓ ⇒⇒ 截断可能露出尾点尾空格 ✓ ⇒⇒ ⇒④
  const base = cleanBase(fitUtf8(baseName, 255 - encoder.encode(tail).length));
  return `${base}${tail}`;
}

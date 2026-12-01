import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {MESSAGE_CATEGORIES} from '../src/application/messages';
import {EXPORT_FORMATS} from '../src/core/model/exportFormats';
import {readRustSources} from './rust-sources';

/**
 * 词表对齐：**两侧那一份封闭词表必须是同一份** ✓。
 *
 * 词表跨 Rust 与前端两侧 ⇒ ⇒ 两边各存一份就一定会漂 ✓ ⇒ ⇒ 这里把它们对起来 ✓。
 * 这不是"检查一下心里踏实" ⇒ ⇒ 这是**唯一的同步保障** ✓：
 * 基座已有的"两处必须同步改"是先例 ✓ ⇒ ⇒ 那条约定要有兜底 ✓ ⇒ ⇒ 就是这个检查 ✓。
 *
 * **前端那份是导入进来的** ✓（不是抄一份来比 ✓）⇒ ⇒ 抄一份就是又一处事实的副本 ✓
 * ⇒ ⇒ 副本会自己烂掉 ✓ ⇒ ⇒ 那就白检查了 ✓。
 *
 * **Rust 那边只有一个字面量** ✓：宏把变体、线上名字与取名字的函数一起生成 ✓
 * ⇒ ⇒ 名字改一处就够 ✓ ⇒ ⇒ 枚举内部不会自己漂 ✓。
 *
 * **这里对两份** ✓ ⇒ ⇒ 失败类别 ✓ 与导出产物 ✓ ⇒ ⇒ 两份都是跨两侧的封闭词表 ✓
 * ⇒ ⇒ 两份的漂法不同 ⇒⇒ 类别漂了 ⇒⇒ 那条失败就没了 ✓ ⇒⇒ 产物漂了 ⇒⇒ 那次调用就没了 ✓
 * ⇒ ⇒ ⇒⇒ **⇒⇒ 所以两份都要对** ✓ ⇒ ⇒ ⇒⇒
 */

/** 仓库根。 */
const repo = resolve(import.meta.dirname, '..');

/**
 * Rust 侧的封闭词表：变体 => 线上名字 ✓。
 *
 * **按宏的调用处取** ✓，不按宏的定义取 ✓ ⇒ ⇒ 定义里的 `$name` 不会被当成词表项 ✓。
 * 解析不出像词表项的东西就**响着失败** ✓：宁可失败 ✓，不可静默放过 ✓。
 *
 * **参数是宏的名字与给人看的说法** ✓ ⇒ ⇒ 两份词表走同一段解析 ✓ ⇒ ⇒ 写法变了就一起红 ✓
 * ⇒ ⇒ ⇒⇒
 */
export function nativeVocabulary(source: string, macro: string, label: string): string[] {
  const anchor = macro + '!';
  const start = source.indexOf(anchor);
  if (start < 0) throw new Error(`源码里找不到 ${macro} 宏的调用`);
  const open = source.indexOf('{', start);
  const close = source.indexOf('\n}', open);
  if (open < 0 || close < 0) throw new Error(`${label}清单没有正常结束`);
  const names: string[] = [];
  for (const raw of source.slice(open + 1, close).split('\n')) {
    const line = raw
      .trim()
      .replace(/\/\/.*$/, '')
      .trim();
    if (line.length === 0) continue;
    const match = /^[A-Za-z][A-Za-z0-9]*\s*=>\s*"([^"]+)"\s*,?$/.exec(line);
    if (!match)
      throw new Error(`解析不到${label}清单：出现了不像词表项的东西「${line}」——写法变了 ✓`);
    names.push(match[1] ?? '');
  }
  if (names.length === 0) throw new Error(`解析不到${label}清单：清单是空的 ✓`);
  return names;
}

/** **失败类别那一份** ✓ ⇒⇒ 从 `web_error_categories!` 的调用处取 ✓ ⇒⇒ ⇒⇒ */
export function nativeCategories(source: string): string[] {
  return nativeVocabulary(source, 'web_error_categories', '类别');
}

/** **导出产物那一份** ✓ ⇒⇒ 从 `export_formats!` 的调用处取 ✓ ⇒⇒ ⇒⇒ */
export function nativeFormats(source: string): string[] {
  return nativeVocabulary(source, 'export_formats', '产物');
}

/** 两侧对不上的地方：哪一侧多、哪一侧少、哪一侧重了 ✓。 */
export interface VocabularyGap {
  missingInNative: string[];
  missingInWeb: string[];
  duplicatedInNative: string[];
  duplicatedInWeb: string[];
}

/** 比两份名单 ✓。空数组表示一致 ✓。 */
export function vocabularyGap(native: string[], web: string[]): VocabularyGap {
  const count = (list: string[]) => {
    const seen = new Map<string, number>();
    for (const name of list) seen.set(name, (seen.get(name) ?? 0) + 1);
    return seen;
  };
  const nativeCounts = count(native),
    webCounts = count(web);
  const duplicates = (counts: Map<string, number>) =>
    [...counts.entries()]
      .filter(([, times]) => times > 1)
      .map(([name]) => name)
      .sort();
  return {
    missingInNative: web.filter((name) => !nativeCounts.has(name)).sort(),
    missingInWeb: native.filter((name) => !webCounts.has(name)).sort(),
    duplicatedInNative: duplicates(nativeCounts),
    duplicatedInWeb: duplicates(webCounts),
  };
}

/** 两份名单都取回来 ✓。 */
export function readVocabulary(root: string = repo): {native: string[]; web: string[]} {
  // **扫全部原生源码** ✓ ⇒ ⇒ 宏在哪个文件里都行 ✓ ⇒ ⇒ **搬文件不用改这里** ✓。
  const source = readRustSources(join(root, 'src-tauri/src'));
  return {native: nativeCategories(source), web: [...MESSAGE_CATEGORIES]};
}

/** **产物那两份** ✓ ⇒⇒ 同样从宏的调用处取 ✓ ⇒⇒ ⇒⇒ */
export function readFormatVocabulary(root: string = repo): {native: string[]; web: string[]} {
  // **扫全部原生源码** ✓ ⇒ ⇒ 宏在哪个文件里都行 ✓ ⇒ ⇒ **搬文件不用改这里** ✓。
  const source = readRustSources(join(root, 'src-tauri/src'));
  return {native: nativeFormats(source), web: [...EXPORT_FORMATS]};
}

/**
 * **把一处差异讲成人能改的话** ✓ ⇒⇒ 差在哪边 ✓ ⇒⇒ 该改哪儿 ✓ ⇒⇒ ⇒⇒
 */
function reportGap(
  gap: VocabularyGap,
  label: string,
  nativeHint: string,
  webHint: string,
): string[] {
  const problems: string[] = [];
  if (gap.missingInNative.length) {
    problems.push(
      `这些${label}前端有、原生侧没有（页面的这类事件会被整条拒收）：`,
      ...gap.missingInNative.map((name) => `  ${name}`),
      nativeHint,
    );
  }
  if (gap.missingInWeb.length) {
    problems.push(
      `这些${label}原生侧有、前端没有（前端报不出来）：`,
      ...gap.missingInWeb.map((name) => `  ${name}`),
      webHint,
    );
  }
  if (gap.duplicatedInNative.length) {
    problems.push(`原生侧有重名的${label}：`, ...gap.duplicatedInNative.map((name) => `  ${name}`));
  }
  if (gap.duplicatedInWeb.length) {
    problems.push(`前端有重名的${label}：`, ...gap.duplicatedInWeb.map((name) => `  ${name}`));
  }
  return problems;
}

export default function checkMessageVocabulary(): void {
  const categories = readVocabulary();
  const categoryGap = vocabularyGap(categories.native, categories.web);
  const formats = readFormatVocabulary();
  const formatGap = vocabularyGap(formats.native, formats.web);
  const problems = [
    ...reportGap(
      categoryGap,
      '类别',
      '把它们加进原生侧的 web_error_categories! 宏 ✓。',
      '把它们加进 src/application/messageCategories.ts 的 MESSAGE_CATEGORIES ✓。',
    ),
    ...reportGap(
      formatGap,
      '产物',
      '把它们加进原生侧的 export_formats! 宏 ✓。',
      '把它们加进 src/core/model/exportFormats.ts 的 EXPORT_FORMATS ✓。',
    ),
  ];
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
    return;
  }
  console.log(
    `消息词表对齐：类别两侧各 ${categories.native.length} 个 ✓；产物两侧各 ${formats.native.length} 个 ✓`,
  );
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] || '')).href)
  checkMessageVocabulary();

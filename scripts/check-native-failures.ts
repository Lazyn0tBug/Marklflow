/**
 * **原生失败码的两边对账** ✓ ⇒⇒
 *
 * **管什么** ⇒⇒ 原生侧**发得出**的失败码 ⇒⇒ 与**页面认得**的那一份 ⇒⇒ ⇒④
 *
 * **为什么要有这道门** ⇒⇒ 原生侧的码是**散落的字面量** ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 没有一处名单 ⇒⇒ ⇒④ ⇒⇒ ⇒④ 原生加一个码 ⇒⇒ 页面那边**不认** ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ ⇒④ 用户只看到通用那一句 ⇒⇒ ⇒④ ⇒⇒ ⇒④ 而**日志里**才有那个码 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ 这道门让"原生加码"必须**同时**动页面那份词表 ⇒⇒ ⇒④
 *
 * **对两个方向** ⇒⇒
 * 1. **原生发的 ⊆ 契约那份** ⇒⇒ ⇒④ 原生新加的码 ⇒⇒ 这道门红 ⇒⇒ ⇒④
 * 2. **契约那份 ⊆ 页面的词表** ⇒⇒ ⇒④ 契约里有的码 ⇒⇒ 页面必须认得 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 消息类别那一份（`check-message-vocabulary.ts` 管全族 ✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 取消不是失败（那是"未选" ✓）⇒⇒ 不在这份里 ✓ ⇒⇒ ⇒④
 *
 * **出处**：`docs/contracts/native-failures.json` ✓ ⇒⇒ ⇒④
 * ⇒⇒ 契约 `INV-NATIVE-1` ✓ ⇒⇒ ⇒④
 */

import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {MESSAGE_CATEGORIES} from '../src/application/messageCategories';

/** 仓库根。 */
const repo = resolve(import.meta.dirname, '..');

/** 原生侧那些**会发出失败码**的文件 ✓ ⇒⇒ ⇒④ */
const nativeSources = [
  'src-tauri/src/files/ipc.rs',
  'src-tauri/src/files/io.rs',
  'src-tauri/src/files/access.rs',
  'src-tauri/src/files/pdf.rs',
  'src-tauri/src/source_guard.rs',
];

/**
 * **那些不是失败码的 kebab 字面量** ✓ ⇒⇒ ⇒④
 *
 * **为什么要有这份排除** ⇒⇒ 扫的是源码里的字面量 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 文件名之类也在里面 ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ 只排除**已知的**那几个 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 新出现的别的字面量 ⇒⇒ **当失败码算** ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ （宁可多问一句 ✓）
 */
const notFailureCodes: readonly string[] = ['pdf-output', 'pdf-probe'];

interface NativeFailureContract {
  version: number;
  scope: string;
  codes: readonly string[];
  statusCodes?: readonly string[];
}

/**
 * **从一个原生源文件里取出那些"失败位置"上的码** ✓ ⇒⇒ ⇒④
 *
 * **只取非测试部分** ✓ ⇒⇒ 测试里的字符串不是发出去的码 ✓ ⇒⇒ ⇒④
 *
 * **只取失败位置** ✓ ⇒⇒ ⇒④ 回执值、状态名、特性名也在源码里 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 但它们**不是失败码** ⇒⇒ ⇒④ ⇒⇒ 只取这些位置 ✓ ⇒⇒ ⇒④
 */
export function nativeCodesIn(source: string): string[] {
  const cut = source.indexOf('#[cfg(test)]');
  const body = cut >= 0 ? source.slice(0, cut) : source;
  const found = new Set<string>();
  // **扫全部 kebab 字面量** ⇒⇒ ⇒④
  // ⇒⇒ ⇒④ ⇒⇒ 失败位置的位置太多（`Err` ✓、`.ok_or` ✓、`map_err` ✓、`format!` ✓…）⇒⇒ ⇒④
  // ⇒⇒ ⇒④ ⇒⇒ ⇒④ 只按位置挑 ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ 漏一个位置就漏一个码 ⇒⇒ ⇒④
  // ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ 改成**全扫** ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ 再用契约里点名的几份名单区分"是不是失败码" ⇒⇒ ⇒④
  for (const match of body.matchAll(/"([a-z][a-z0-9]*(?:-[a-z0-9]+)+)"/g)) {
    const literal = match[1];
    if (literal && !notFailureCodes.includes(literal)) found.add(literal);
  }
  return [...found].sort();
}

const contract = JSON.parse(
  readFileSync(join(repo, 'docs/contracts/native-failures.json'), 'utf-8'),
) as NativeFailureContract;

const problems: string[] = [];

// **原生发的** ⊆ **契约那份** ✓ ⇒⇒ ⇒④
// ⇒⇒ ⇒④ ⇒⇒ 转成状态或回执的那几个**不算失败码** ⇒⇒ 但也在契约里点着名 ⇒⇒ ⇒④
const contractCodes = new Set([...contract.codes, ...(contract.statusCodes ?? [])]);
const nativeCodes = new Set<string>();
for (const path of nativeSources) {
  for (const code of nativeCodesIn(readFileSync(join(repo, path), 'utf-8'))) nativeCodes.add(code);
}
for (const code of [...nativeCodes].sort()) {
  if (!contractCodes.has(code))
    problems.push(
      `INV-NATIVE-1：原生侧发出「${code}」，契约那份没有 ⇒⇒ 页面那边不认得 ⇒⇒ 把它加进 docs/contracts/native-failures.json`,
    );
}

// **契约那份** ⊆ **页面的词表** ✓ ⇒⇒ ⇒④
const known = new Set<string>(MESSAGE_CATEGORIES);
for (const code of contract.codes) {
  if (!known.has(code))
    problems.push(`INV-NATIVE-1：契约里的「${code}」页面的词表没有 ⇒⇒ 用户只看到通用那一句`);
}

if (problems.length > 0) {
  console.error('原生失败码两边对不上：');
  for (const problem of problems) console.error('  ' + problem);
  process.exit(1);
}

console.log(
  `原生失败码对齐：原生发得出 ${nativeCodes.size} 个 ✓；契约那份 ${contract.codes.length} 个 ✓；页面都认得 ✓`,
);

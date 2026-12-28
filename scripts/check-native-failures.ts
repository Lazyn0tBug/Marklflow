/**
 * 原生失败码双向对账门禁（无 JSON 契约中间层，INV-NATIVE-1）：
 *
 * 直接扫描 Rust 文件/打印/来源守卫源码发出的 kebab 码，排除已知非失败回执/状态码后，
 * 要求其余每一项都存在于前端 `MESSAGE_CATEGORIES` 封闭词表中。
 */

import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {MESSAGE_CATEGORIES} from '../src/application/messageCategories';
import {ranDirectly, repoRoot} from './lib/paths';

const repo = repoRoot();

const nativeSources = [
  'src-tauri/src/files/ipc.rs',
  'src-tauri/src/files/io.rs',
  'src-tauri/src/files/access.rs',
  'src-tauri/src/files/pdf.rs',
  'src-tauri/src/source_guard.rs',
];

/** 源码中非失败码的 kebab 字面量（文件名/特性名）。 */
const notFailureCodes: readonly string[] = ['pdf-output', 'pdf-probe'];

/** 原生侧转为状态或回执、不会作为失败码回到页面消息词表的码。 */
export const NATIVE_STATUS_CODES: readonly string[] = [
  'write-target-changed',
  'print-not-committed',
  'not-committed',
];

export function nativeCodesIn(source: string): string[] {
  const cut = source.indexOf('#[cfg(test)]');
  const body = cut >= 0 ? source.slice(0, cut) : source;
  const found = new Set<string>();
  for (const match of body.matchAll(/"([a-z][a-z0-9]*(?:-[a-z0-9]+)+)"/g)) {
    const literal = match[1];
    if (literal && !notFailureCodes.includes(literal)) found.add(literal);
  }
  return [...found].sort();
}

export function nativeFailureGaps(
  emittedCodes: readonly string[],
  knownCategories: readonly string[] = MESSAGE_CATEGORIES,
  statusCodes: readonly string[] = NATIVE_STATUS_CODES,
): string[] {
  const known = new Set<string>(knownCategories);
  const statuses = new Set<string>(statusCodes);
  const problems: string[] = [];
  for (const code of [...new Set(emittedCodes)].sort()) {
    if (statuses.has(code)) continue;
    if (!known.has(code)) {
      problems.push(
        `INV-NATIVE-1：原生侧发出「${code}」，前端 MESSAGE_CATEGORIES 没有该失败码 ⇒⇒ 两侧必须同步登记`,
      );
    }
  }
  return problems;
}

if (ranDirectly(import.meta.url)) {
  const nativeCodes = new Set<string>();
  for (const path of nativeSources) {
    for (const code of nativeCodesIn(readFileSync(join(repo, path), 'utf-8'))) {
      nativeCodes.add(code);
    }
  }
  const emitted = [...nativeCodes].sort();
  const problems = nativeFailureGaps(emitted);
  if (problems.length > 0) {
    console.error('原生失败码两边对不上：');
    for (const problem of problems) console.error('  ' + problem);
    process.exit(1);
  }

  const failureCount = emitted.filter((code) => !NATIVE_STATUS_CODES.includes(code)).length;
  console.log(
    `原生失败码对齐（INV-NATIVE-1）：原生发得出 ${emitted.length} 个 ✓（失败码 ${failureCount} 个、状态码 ${emitted.length - failureCount} 个）；页面词表全部认得 ✓`,
  );
}

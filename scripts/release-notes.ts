#!/usr/bin/env bun
/**
 * **发布说明从 CHANGELOG 抽取** ✓：Release 的正文就是 CHANGELOG 里对应版本那一节 ✓
 * ⇒⇒ 发布说明不做第二份 ✓（两份就会漂 ✓）。
 *
 * 用法：`bun scripts/release-notes.ts <版本号>` ⇒⇒ 正文写到 stdout ✓；
 * 找不到那一节、或那一节是空的 ⇒⇒ 非零退出 ✓（发布流水线据此红 ✓）。
 */
import {readFile} from 'node:fs/promises';

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+/.test(version)) {
  console.error('用法：bun scripts/release-notes.ts <版本号>（如 1.0.0）');
  process.exit(1);
}

const changelog = await readFile('CHANGELOG.md', 'utf8');
const heading = `## [${version}]`;
const start = changelog.indexOf(heading);
if (start < 0) {
  console.error(`CHANGELOG 里没有 ${version} 那一节（${heading}）⇒⇒ 发布说明没处抽`);
  process.exit(1);
}
// **跳过整个标题行** ✓：标题后缀（日期）不进正文 ✓。
const lineEnd = changelog.indexOf('\n', start);
const rest = changelog.slice(lineEnd + 1);
const end = rest.indexOf('\n## ');
const body = (end < 0 ? rest : rest.slice(0, end)).trim();
if (!body) {
  console.error(`CHANGELOG 里 ${version} 那一节是空的 ⇒⇒ 没有可发布的说明`);
  process.exit(1);
}
process.stdout.write(body + '\n');

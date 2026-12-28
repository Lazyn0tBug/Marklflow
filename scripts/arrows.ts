/**
 * 箭头写法：检查与自动修正（原 check:empty-arrows 与 check:arrow-style 合并）。
 *
 * 三条规则：
 * 1. 两个箭头之间不留空白（只有紧挨着的一种写法）；
 * 2. 一行只剩箭头、`*` 与空白时，这行没有内容，删掉；
 * 3. 箭头后跟空方框的标记是输出退化的痕迹，删掉。
 *
 * 这些都是机械问题，所以和 oxfmt 一样放在排版里：`bun run format` 直接改好，
 * 提交前的钩子也会改好；`--check` 只在没改时报出来。
 *
 * 用法：`bun scripts/arrows.ts --check|--write [文件...]`（不给文件就查受管目录）。
 * 本文件里的符号都用码位拼出来，免得它查到自己。
 */
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {portable, ranDirectly, walkFiles} from './lib/paths';

const ARROW = String.fromCharCode(0x21d2);
const END = String.fromCharCode(0x2463);
const MARK = ARROW + String.fromCharCode(0x25a1);

/** 受管的文件后缀。 */
export const GOVERNED_SUFFIXES = [
  '.md',
  '.ts',
  '.tsx',
  '.rs',
  '.toml',
  '.json',
  '.yml',
  '.yaml',
  '.html',
];

/** 受管的目录（另加仓库根目录下的受管文件）。 */
const GOVERNED_DIRECTORIES = ['src', 'tests', 'scripts', 'docs'];

const spaced = new RegExp(ARROW + ' +' + ARROW + '(?!' + END + ')', 'g');
const lineEnd = new RegExp(ARROW + END + '\\s*$');
const arrowsOnly = new RegExp('[\\s*' + ARROW + String.fromCharCode(0x25a1) + ']', 'g');

/** 一行是不是只剩箭头（行尾的句号标记不算内容，也不算箭头）。 */
export function isEmptyArrowLine(line: string): boolean {
  const withoutEnd = line.replace(lineEnd, '');
  if (!withoutEnd.includes(ARROW)) return false;
  return !withoutEnd.replace(arrowsOnly, '').length;
}

/** 带空白的箭头写法出现在哪些行。 */
export function checkArrowStyle(path: string, source: string): string[] {
  const failures: string[] = [];
  source.split('\n').forEach((line, index) => {
    spaced.lastIndex = 0;
    if (spaced.test(line))
      failures.push(
        `${path}:${index + 1} 这一行用了带空格的箭头写法，只有紧挨着的那一种（bun run format 会改好）`,
      );
  });
  spaced.lastIndex = 0;
  return failures;
}

/** 只剩箭头的行。 */
export function checkEmptyArrows(path: string, source: string): string[] {
  const failures: string[] = [];
  source.split('\n').forEach((line, index) => {
    if (isEmptyArrowLine(line))
      failures.push(
        `${path}:${index + 1} 这一行只剩箭头：写正文，或者整行删掉（bun run format 会删掉）`,
      );
  });
  return failures;
}

/** 带空方框的标记。 */
export function findEmptyArrowMarkers(path: string, source: string): string[] {
  const failures: string[] = [];
  source.split('\n').forEach((line, index) => {
    if (line.includes(MARK))
      failures.push(
        `${path}:${index + 1} 这一行带着那个空标记：本文的写法里没有它（bun run format 会删掉）`,
      );
  });
  return failures;
}

/** 一个文件的全部问题。 */
export function checkArrows(path: string, source: string): string[] {
  return [
    ...checkArrowStyle(path, source),
    ...checkEmptyArrows(path, source),
    ...findEmptyArrowMarkers(path, source),
  ];
}

/** 把一个文件改到 `checkArrows` 不再报任何问题。 */
export function fixArrows(source: string): string {
  const lines: string[] = [];
  for (const original of source.split('\n')) {
    let line = original.split(MARK).join('');
    let previous: string;
    do {
      previous = line;
      line = line.replace(spaced, ARROW + ARROW);
      spaced.lastIndex = 0;
    } while (line !== previous);
    if (isEmptyArrowLine(original) || isEmptyArrowLine(line)) continue;
    lines.push(line);
  }
  return lines.join('\n');
}

/** 受管范围内的文件（给了文件就只看其中受管的那些）。 */
export function governedFiles(explicit: readonly string[]): string[] {
  const governed = (file: string) => GOVERNED_SUFFIXES.some((suffix) => file.endsWith(suffix));
  if (explicit.length) {
    return explicit
      .map(portable)
      .filter(
        (file) =>
          governed(file) &&
          (!file.includes('/') ||
            GOVERNED_DIRECTORIES.some((directory) => file.startsWith(`${directory}/`))),
      );
  }
  const files: string[] = [];
  for (const directory of GOVERNED_DIRECTORIES)
    for (const found of walkFiles(directory, {ext: GOVERNED_SUFFIXES})) files.push(portable(found));
  for (const entry of readdirSync('.', {withFileTypes: true}))
    if (entry.isFile() && governed(entry.name)) files.push(entry.name);
  return files;
}

function main(): void {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const files = governedFiles(args.filter((arg) => !arg.startsWith('--')));
  const failures: string[] = [];
  let fixed = 0;
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    if (write) {
      const next = fixArrows(source);
      if (next !== source) {
        writeFileSync(file, next);
        fixed += 1;
      }
    } else {
      failures.push(...checkArrows(file, source));
    }
  }
  if (write) {
    if (fixed) console.log(`箭头写法：改好了 ${fixed} 个文件`);
    return;
  }
  if (failures.length) {
    console.error(
      `箭头写法有 ${failures.length} 处要改（bun run format 会自动改好）：\n${failures.join('\n')}`,
    );
    process.exitCode = 1;
  }
}

if (ranDirectly(import.meta.url)) main();

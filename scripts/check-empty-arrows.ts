import {readdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * **空箭头行** ⇒⇒ 一行里只有箭头、没有一句话 ⇒⇒ 结构检查 ⇒⇒ ⇒④
 *
 * **它是什么** ⇒⇒ 一行只剩 `⇒⇒`、`*` 与空白 ⇒⇒ 正文没了 ⇒⇒ ⇒④
 * ⇒⇒ 那是输出退化的痕迹 ⇒⇒ 写的人当时卡进了重复模式 ⇒⇒ ⇒④
 *
 * **为什么要有这道门** ⇒⇒ 空行是沉默的 ⇒⇒ 谁也不会去看它 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **而且它会传染** ⇒⇒ 一个文件里有 ⇒⇒ 下一个文件里也有 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 而它把文档读起来像坏了** ⇒⇒ 评审的人以为那是有意的排版 ⇒⇒ ⇒④
 *
 * **不许什么** ⇒⇒ 一行里除了箭头没有别的东西 ⇒⇒ ⇒④
 * ⇒⇒ **箭头必须是 `⇒` 与 `*`、空白** ⇒⇒ 别的符号说明那行有内容 ⇒⇒ ⇒④
 *
 * **不误伤什么** ⇒⇒ 行尾的 `⇒④` 是合法的句号标记 ⇒⇒ 放过 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **为什么** ⇒⇒ 那是有话的一行的收尾 ⇒⇒ 它带着内容来的 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **怎么判** ⇒⇒ 去掉行尾的 `⇒④` 之后还只剩箭头 ⇒⇒ 才是空壳 ⇒⇒ ⇒④
 *
 * **管哪里** ⇒⇒ 仓库里的文本文件（源码、脚本、文档、配置）⇒⇒ ⇒④
 *
 * **提交信息不在这里** ⇒⇒ 已经推上去的信息是冻结的 ⇒⇒ 改它要重写历史 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 那几行记在[故障档案](../docs/ci-incidents.md)里** ⇒⇒ 不假装能改 ⇒⇒ ⇒④
 */

/** **受管的文件后缀** ⇒⇒ 文本 ⇒⇒ ⇒④ */
const MARK = String.fromCharCode(0x21d2, 0x25a1);

const governedSuffixes = ['.md', '.ts', '.tsx', '.rs', '.toml', '.json', '.yml', '.yaml', '.html'];

/** **不扫的目录** ⇒⇒ 产物与依赖 ⇒⇒ ⇒④ */
const skipped = ['/.git/', '/node_modules/', '/dist/', '/test-results/', '/playwright-report/'];

/**
 * **一行是不是空壳** ⇒⇒ 只剩箭头 ⇒⇒ ⇒④
 *
 * **判据** ⇒⇒ 去掉行尾的 `⇒④`、去掉空白与 `*` ⇒⇒ 还剩 `⇒` ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 一行里没有 `⇒` 就不是这一类** ⇒⇒ 它是别的 ⇒⇒ ⇒④
 */
export function isEmptyArrowLine(line: string): boolean {
  const withoutEnd = line.replace(/⇒④\s*$/, '');
  if (!withoutEnd.includes('⇒')) return false;
  const marks = new RegExp('[\\s*' + String.fromCharCode(0x21d2, 0x25a1) + ']', 'g');
  return !withoutEnd.replace(marks, '').length;
}

/**
 * **那个标记不是本文的写法**
 *
 * **为什么要有这条** 它（箭头 + 空方框）仓库里一个都没有
 * 它是**输出退化**的痕迹
 *
 * **判据** 文件里出现那个标记
 */
export function findEmptyArrowMarkers(path: string, source: string): string[] {
  const failures: string[] = [];
  source.split('\n').forEach((line, index) => {
    if (line.includes(MARK))
      failures.push(path + ':' + (index + 1) + ' 这一行带着那个空标记：本文的写法里没有它，删掉它');
  });
  return failures;
}

/**
 * **查一个文件** ⇒⇒ 返回那些空壳行 ⇒⇒ ⇒④
 */
export function checkEmptyArrows(path: string, source: string): string[] {
  const failures: string[] = [];
  source.split('\n').forEach((line, index) => {
    if (isEmptyArrowLine(line))
      failures.push(`${path}:${index + 1} 这一行只剩箭头：写正文，或者把整行删掉`);
  });
  return failures;
}

async function inspect(directory: string): Promise<string[]> {
  const failures: string[] = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const path = directory + '/' + entry.name;
    if (skipped.some((part) => path.includes(part))) continue;
    if (entry.isDirectory()) failures.push(...(await inspect(path)));
    else if (governedSuffixes.some((suffix) => entry.name.endsWith(suffix))) {
      const source = await readFile(path, 'utf8');
      failures.push(...checkEmptyArrows(path, source));
      failures.push(...findEmptyArrowMarkers(path, source));
    }
  }
  return failures;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] || '')).href) {
  const failures: string[] = [];
  for (const directory of ['src', 'tests', 'scripts', 'docs'])
    failures.push(...(await inspect(directory)));
  for (const entry of await readdir('.', {withFileTypes: true}))
    if (entry.isFile() && governedSuffixes.some((suffix) => entry.name.endsWith(suffix))) {
      const source = await readFile(entry.name, 'utf8');
      failures.push(...checkEmptyArrows(entry.name, source));
      failures.push(...findEmptyArrowMarkers(entry.name, source));
    }
  if (failures.length) {
    console.error('有些行只剩箭头，没有正文：\n' + failures.join('\n'));
    process.exitCode = 1;
  }
}

import {readdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * **箭头的写法只有一种** ⇒⇒ 那个带空格的写法不许再出现 ⇒⇒⇒④
 *
 * **它是什么** ⇒⇒ 仓库里那套标记有两个写法 ⇒⇒ 一个紧挨着（`⇒⇒` ✓）一个带空格（箭头 + 空白 + 箭头 ✓）⇒⇒⇒④
 * ⇒⇒⇒④ 同一句话两种写法 ⇒⇒ 读的人得自己认 ⇒⇒⇒④
 *
 * **为什么要有这道门** ⇒⇒ 统一过一次之后 ⇒⇒ 新的写法又混进来 ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 没有这道门 ⇒⇒ 两套写法会重新长起来 ⇒⇒⇒④
 *
 * **带空格的那个怎么算** ⇒⇒ 两个箭头中间**有空白**、后头不是句号标记 ⇒⇒⇒④
 * ⇒⇒⇒④ 紧挨着的那个是本文的写法 ⇒⇒ 放过 ✓ ⇒⇒⇒④
 *
 * **管哪里** ⇒⇒ 仓库里的文本文件（源码、脚本、文档、配置）⇒⇒⇒④
 */

const ARROW = String.fromCharCode(0x21d2);

/** **受管的文件后缀** ⇒⇒ 文本 ⇒⇒⇒④ */
const governedSuffixes = ['.md', '.ts', '.tsx', '.rs', '.toml', '.json', '.yml', '.yaml', '.html'];

/** **不扫的目录** ⇒⇒ 产物与依赖 ⇒⇒⇒④ */
const skipped = ['/.git/', '/node_modules/', '/dist/', '/test-results/', '/playwright-report/'];

/** **那个带空格的写法** ⇒⇒ 一个箭头 + 空白 + 一个箭头 ⇒⇒⇒④ */
const spaced = new RegExp(ARROW + ' +' + ARROW + '(?!' + String.fromCharCode(0x2463) + ')', 'g');

/**
 * **查一个文件** ⇒⇒ 返回那些行 ✓ ⇒⇒ 空数组表示一致 ✓ ⇒⇒⇒④
 */
export function checkArrowStyle(path: string, source: string): string[] {
  const failures: string[] = [];
  source.split('\n').forEach((line, index) => {
    if (spaced.test(line)) {
      spaced.lastIndex = 0;
      failures.push(
        path +
          ':' +
          (index + 1) +
          ' 这一行用了带空格的箭头写法 ⇒⇒ 本文只有紧挨着的那一种 ⇒⇒ 把它改成紧挨着的',
      );
    }
    spaced.lastIndex = 0;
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
      failures.push(...checkArrowStyle(path, source));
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
      failures.push(...checkArrowStyle(entry.name, source));
    }
  if (failures.length) {
    console.error('箭头的写法不统一：\n' + failures.join('\n'));
    process.exitCode = 1;
  }
}

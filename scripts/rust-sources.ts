import {readFileSync} from 'node:fs';
import {walkFiles} from './lib/paths';

/**
 * **原生侧全部源码的文本** ✓。
 *
 * **按源码解析的工具不该写死文件路径** ✓ ⇒⇒ **文件会搬** ✓ ⇒⇒
 * ⇒⇒ 写死的路径每搬一次就要改一次 ✓ ⇒⇒ **改漏了就静默少查一处** ✓ ⇒⇒
 * ⇒⇒ **那正是这个检查要防的那件事** ✓ ⇒⇒ **扫全部就没有这个洞** ✓ ⇒⇒
 * ⇒⇒ **搬文件不用改这里** ✓ ⇒⇒ **缺口当场露出来** ✓。
 *
 * **按目录读** ✓ ⇒⇒ 子模块在哪一层都行 ✓ ⇒⇒ **模块怎么组织都不影响它** ✓。
 */
export function readRustSources(crateRoot: string): string {
  const sources = [...walkFiles(crateRoot, {ext: ['.rs']})].map((path) =>
    readFileSync(path, 'utf8'),
  );
  if (sources.length === 0) throw new Error('原生侧一个源文件都没读到 ⇒ 清单是空的');
  return sources.join('\n');
}

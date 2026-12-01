import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

/**
 * **原生侧全部源码的文本** ✓。
 *
 * **按源码解析的工具不该写死文件路径** ✓ ⇒ ⇒ **文件会搬** ✓ ⇒⇒
 * ⇒ ⇒ 写死的路径每搬一次就要改一次 ✓ ⇒ ⇒ **改漏了就静默少查一处** ✓ ⇒⇒
 * ⇒ ⇒ **那正是这个检查要防的那件事** ✓ ⇒ ⇒ **扫全部就没有这个洞** ✓ ⇒⇒
 * ⇒ ⇒ **搬文件不用改这里** ✓ ⇒ ⇒ **缺口当场露出来** ✓。
 *
 * **按目录读** ✓ ⇒ ⇒ 子模块在哪一层都行 ✓ ⇒ ⇒ **模块怎么组织都不影响它** ✓。
 */
export function readRustSources(crateRoot: string): string {
  const sources: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, {withFileTypes: true})) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.rs')) sources.push(readFileSync(path, 'utf8'));
    }
  };
  walk(crateRoot);
  if (sources.length === 0) throw new Error('原生侧一个源文件都没读到 ⇒ 清单是空的');
  return sources.join('\n');
}

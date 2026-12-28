import {rmSync} from 'node:fs';
import {join} from 'node:path';

/**
 * **删掉产物** ✓ ⇒⇒ 跨平台 ✓ ⇒⇒ 不靠 shell ✓ ⇒⇒⇒④
 *
 * **为什么不用 `rm -rf`** ✓：那是 POSIX 的写法 ✓ ⇒⇒ Windows 上没有它 ✓ ⇒⇒
 * 那个脚本在发布目标上直接失败 ✓ ⇒⇒ **而它本来就该在那边也能用** ✓ ⇒⇒⇒④
 *
 * **删哪些** ✓ ⇒⇒ 目录与文件各一个 ✓ ⇒⇒ `force` ⇒⇒ 不存在也不算错 ✓ ⇒⇒⇒④
 */
const targets = ['dist', 'server.js'];
for (const target of targets) {
  rmSync(join(process.cwd(), target), {recursive: true, force: true});
}
console.log('已删：' + targets.join('、'));

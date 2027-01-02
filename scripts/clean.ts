import {rmSync} from 'node:fs';
import {join} from 'node:path';

/**
 * **删掉产物** ✓ ⇒⇒ 跨平台 ✓ ⇒⇒ 不靠 shell ✓ ⇒⇒⇒④
 *
 * **为什么不用 `rm -rf`** ✓：那是 POSIX 的写法 ✓ ⇒⇒ Windows 上没有它 ✓ ⇒⇒
 * 那个脚本在发布目标上直接失败 ✓ ⇒⇒ **而它本来就该在那边也能用** ✓ ⇒⇒⇒④
 *
 * **删哪些** ✓ ⇒⇒ 前端产物（`dist` ✓ `server.js` ✓）与 e2e 的两处留档
 * （`test-results` ✓ `playwright-report` ✓ 2027-01-02 补 ✓）⇒⇒ `force` ⇒⇒ 不存在也不算错 ✓ ⇒⇒④
 * **Rust 那份不在这里** ✓ ⇒⇒ `target` 归 `clean:rust`（`cargo clean` ✓）⇒⇒ 全清走 `clean:full` ✓ ⇒⇒④
 */
const targets = ['dist', 'server.js', 'test-results', 'playwright-report'];
for (const target of targets) {
  rmSync(join(process.cwd(), target), {recursive: true, force: true});
}
console.log('已删：' + targets.join('、'));

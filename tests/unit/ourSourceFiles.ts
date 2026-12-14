/**
 * **什么算"我们自己源码树里的一个文件"** ✓ ⇒⇒ **分隔符无关** ✓ ⇒⇒⇒④
 *
 * **为什么要有它** ✓：栈帧里的路径在 Windows 上是**反斜杠** ✓ ⇒⇒
 * 判法里写死 `/src/` ⇒⇒ 那一条**一条都不匹配** ✓ ⇒⇒ 定位串永远是空的 ✓ ⇒⇒
 * 盯着定位串的那几条用例在 Windows 上必红 ✓ ⇒⇒
 * 而它们此前**只在 ubuntu 上跑过** ✓ ⇒⇒ 没人看见 ✓ ⇒⇒⇒④
 *
 * **为什么放在测试这一边** ✓：判"什么算我们的"是**测试的知识** ✓ ⇒⇒
 * 生产那一套认的是构建产物的 URL ✓ ⇒⇒ 两边不混 ✓ ⇒⇒⇒④
 */

/**
 * **那个文件是不是我们自己源码树里的** ✓ ⇒⇒ 两个目录认 `src` ✓ 与 `tests` ✓ ⇒⇒⇒④
 *
 * **先把反斜杠换成斜杠再判** ✓ ⇒⇒ Windows 与 macOS 与 Linux 判得一样 ✓ ⇒⇒⇒④
 */
export function isOurSourceFile(file: string): boolean {
  const portable = file.replace(/\\/g, '/');
  return portable.includes('/src/') || portable.includes('/tests/');
}

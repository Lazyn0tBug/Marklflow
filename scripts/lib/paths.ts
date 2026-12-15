import {readdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {join, normalize, resolve} from 'pathe';

/**
 * **脚本层的路径语义操作** ✓（[通用操作清单](../../docs/development/shared-operations-inventory-2026-12-15.md) P1 ✓）：
 * 收编 scripts 里各自手搓的同一套底层操作 ⇒⇒ 单一事实源 ✓。
 *
 * **底座是 pathe** ✓（2026-12-16 裁定）：`resolve/join` 恒输出 `/` 分隔 ✓ ⇒⇒
 * "win32 resolve 产物进 posix 运算"这类混形态从构造上不可能 ✓（纪律防不住的，库来防 ✓）。
 *
 * **不归它管** ✓：'@/' 别名解析（tsc/vite 的领域 ✓）；src 侧路径逻辑（引擎/应用各有落点 ✓）。
 */

/** **仓库根** ✓：从 `scripts/lib` 上溯两级 ✓——取代散落 10 处的 `resolve(import.meta.dirname, '..')` 原句 ✓。 */
export function repoRoot(): string {
  return resolve(import.meta.dirname, '..', '..');
}

/** **路径可移植化** ✓：归一到 `/` 分隔（pathe.normalize ✓，含段级归一 ✓）——折叠大小写与否由调用方按比较口径自定 ✓。 */
export function portable(file: string): string {
  return normalize(file);
}

/**
 * **"本脚本被直接运行"判定** ✓：URL 派（Windows 盘符路径安全 ✓）⇒⇒ 取代 4 种手搓变体
 * （手拼 `file://` 在盘符路径下易错 ✓、漏 `resolve` 的变体行为不一致 ✓）。
 * 调用方把**自己的** `import.meta.url` 交进来 ✓（lib 里取到的是 lib 自己的 ✓）。
 */
export function ranDirectly(selfUrl: string): boolean {
  return selfUrl === pathToFileURL(resolve(process.argv[1] ?? '')).href;
}

/** **walk 的默认忽略表** ✓：与既有各脚本的 skipped 表合并而来 ✓。 */
const DEFAULT_SKIP = ['node_modules', '.git', 'dist', 'test-results', 'playwright-report'];

export interface WalkOptions {
  /** 只收这些扩展名（含点，如 `'.ts'` ✓）；缺省全收 ✓。 */
  ext?: readonly string[];
  /** 额外忽略的目录名（与默认表合并 ✓）。 */
  skip?: readonly string[];
}

/**
 * **递归遍历文件** ✓：`readdirSync(withFileTypes)` → 目录递归 → 扩展名过滤 ⇒⇒ 取代 13 处手搓 walk ✓。
 * 同步生成器 ✓：调用方按需取路径或自己聚合 ✓。隐藏目录按忽略表处理（不全局跳过点前缀 ✓）。
 */
export function* walkFiles(root: string, options: WalkOptions = {}): Generator<string> {
  const skip = new Set([...DEFAULT_SKIP, ...(options.skip ?? [])]),
    ext =
      options.ext === undefined
        ? undefined
        : new Set(options.ext.map((value) => value.toLowerCase()));
  function* visit(dir: string): Generator<string> {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!skip.has(entry.name)) yield* visit(full);
      } else if (entry.isFile() && (ext === undefined || ext.has(extOf(entry.name))))
        yield full;
    }
  }
  yield* visit(root);
}

function extOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
}

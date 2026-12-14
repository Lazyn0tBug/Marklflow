import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';

/**
 * **契约 JSON 的导入要带属性** ✓ ⇒⇒ 少了它浏览器与 node 都读不了 ⇒⇒ ⇒④
 *
 * **它是什么** ⇒⇒ `import x from './x.json'` 在浏览器与 node 的 ESM 里需要
 * `with {type: 'json'}` ⇒⇒ 没有它 ⇒⇒ 模块加载时就说"需要导入属性" ⇒⇒ ⇒④
 *
 * **为什么要有这道门** ⇒⇒ 开发服务器把 JSON 变成一个**原生模块** ⇒⇒ ⇒④
 * ⇒⇒ 端到端跑的是**开发服务器** ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 少了属性 ⇒⇒ **端到端一条都跑不起来** ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 而**单测是绿的** ⇒⇒ ⇒④ ⇒⇒  单元测试在 node/bun 里跑 ⇒⇒ 那里不较真 ⇒⇒
 *
 * **判据** ⇒⇒ 每个导入 `docs/contracts/*.json` 的地方都带着 `with {type: 'json'}` ⇒⇒ ⇒④
 */

const IMPORT = /from\s+['"]([^'"]*contracts\/[^'"]+\.json)['"]/g;

function walk(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/** 一个文件里那些导入契约 JSON 的地方，带属性的与没带属性的。 */
export function contractImports(source: string): {missing: string[]; total: number} {
  const missing: string[] = [];
  let total = 0;
  for (const match of source.matchAll(IMPORT)) {
    total++;
    const after = source.slice(match.index ?? 0, (match.index ?? 0) + 160);
    if (!/with\s*\{\s*type\s*:\s*['"]json['"]/.test(after)) missing.push(match[1] ?? '');
  }
  return {missing, total};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.cwd();
  const failures: string[] = [];
  let total = 0;
  for (const file of walk(join(root, 'src'), [])) {
    const source = readFileSync(file, 'utf8');
    const result = contractImports(source);
    total += result.total;
    for (const spec of result.missing)
      failures.push(
        `${relative(root, file)} 导入 ${spec} 没有带 with {type: 'json'} ⇒⇒ 开发服务器与浏览器读不了它 ⇒⇒ 端到端会整个跑不起来`,
      );
  }
  if (failures.length) {
    console.error('契约 JSON 的导入缺属性：\n' + failures.join('\n'));
    process.exitCode = 1;
  } else console.log(`契约 JSON 的导入：${total} 处，都带着 with {type: 'json'} ✓`);
}

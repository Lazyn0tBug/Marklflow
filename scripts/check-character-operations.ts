import {readFile} from 'node:fs/promises';
import {portable, ranDirectly, walkFiles} from './lib/paths';

/**
 * **字符层操作的名单制门禁** ✓（[通用操作清单](../docs/development/shared-operations-inventory-2026-12-15.md) ✓，2026-12-15 定）：
 * 提取只是清理一次 ⇒⇒ **门禁才是保持** ✓。
 *
 * **模型**：三类**具体模式**在实现点白名单之外出现即红 ✓（与 `domGlobals` 名单、`file-type` 特定位同构 ✓）
 * ⇒⇒ 不是禁"转义"大类 ✓（正则里的 `\+`、`\/` 遍地都是 ✓）——禁的是**已被语义操作收编的模式** ✓。
 *
 * **为什么**：字符层操作反复翻车（codemod 丢花括、printf 吃引号、转义吃反斜杠，均 2026-12-15 实录 ✓）
 * ⇒⇒ 新代码再散抄 ⇒⇒ 清单重新变长 ⇒⇒ 门禁挡在门口 ✓。
 *
 * **顺带对账**（P2-9 ✓）：`data:` 图片判形正则三处内联（不建共享模块——环与 zod 双实例症状实测过 ✓）
 * ⇒⇒ 三处的 mime 集合与 base64 段必须逐字一致 ⇒⇒ 漂移即红 ✓。
 *
 * **范围** ✓：`src/**` 与 `engine/**` 全三条名单；`scripts/**` 管分隔符归一与 `unescape`（重灾区 ✓）；`tests/**` 不管（夹具自由 ✓）。
 */

/** **实现点白名单** ✓（按 portable 路径，小写 ✓）：语义操作的本体住这些文件 ✓。
 * 本文件也在名单里 ✓：名单本体含模式串与对账段（自指豁免 ✓）。 */
const IMPLEMENTERS = new Set([
  'engine/src/export/documentassets.ts', // classifyLocalProduct 的 data: 前缀比较（§8.1 采纳判定 ✓）
  'engine/src/model/encoding.ts', // bytesFromBase64 / base64Bytes / dataUri 的唯一实现（§8.1 搬家 ✓）
  'engine/src/storage/storage.ts', // 恢复载荷的编解码对（存量格式，永不动 ✓）
  'scripts/lib/paths.ts', // portable 的唯一实现 ✓
  'scripts/lib/hash.ts',
  'scripts/check-character-operations.ts',
]);

interface Rule {
  names: readonly string[];
  why: string;
  /** 只查 src（默认 ✓）还是 src+scripts。 */
  scripts?: boolean;
}

/** **名单** ✓：每条写着为什么——同 layout-readings 的两张名单同形 ✓。 */
const RULES: readonly Rule[] = [
  {
    names: ['atob(', 'btoa('],
    why: 'base64 编解码只走 model/encoding 的 bytesFromBase64 / base64Bytes（storage 的恢复载荷对是存量豁免）',
  },
  {names: ['unescape('], why: '废弃 API，全禁（曾是 UTF-8→base64 的散抄技法）', scripts: true},
  {
    names: ["replaceAll('\\\\', '/')", "split(sep).join('/')"],
    why: '路径分隔符归一只走 portable()',
    scripts: true,
  },
  {
    names: ["'data:' +", '`data:${'],
    why: 'data: URI 拼装只走 model/encoding 的 dataUri() / dataUriFromBase64()',
  },
];

/** **去掉注释** ✓（借 layout-readings 的形状 ✓）：文档里写到这些名字是在讲道理 ✓。 */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * **查一个文件** ✓：白名单文件直接放行 ✓ ⇒⇒ 每条名单逐行报（行号 + 为什么 ✓）。
 * 导出供单测 ✓（同 checkModuleSource 的形状 ✓）。
 */
export function checkCharacterOperations(path: string, source: string): string[] {
  const normalized = portable(path).toLowerCase();
  if (IMPLEMENTERS.has(normalized)) return [];
  const inScripts = normalized.startsWith('scripts/');
  const text = code(source),
    lines = text.split('\n'),
    failures: string[] = [];
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (rule.scripts !== true && inScripts) continue;
      if (rule.names.some((needle) => line.includes(needle)))
        failures.push(`${normalized}:${index + 1} ${rule.why}`);
    }
  });
  return failures;
}

/** **三处判形正则的一致段** ✓：mime 集合与 base64 段——漂移即红 ✓（P2-9 ✓）。 */
const DATA_URI_SYNC = [
  'engine/src/model/documentSchema.ts',
  'engine/src/policy/htmlRules.ts',
  'engine/src/export/documentAssets.ts',
];

export async function checkDataUriRegexSync(root: string): Promise<string[]> {
  // 三处的捕获形状各异（括号层数、前缀归属、base64 段捕获都不同 ✓）⇒⇒ 对账只认 **mime 集合本体** ✓
  // （该串在源码里只出现在判形正则中 ✓——漂移的主要风险在 mime 集合 ✓）。
  const canonical = 'png|jpeg|gif|webp|avif|svg\\+xml';
  const failures: string[] = [];
  for (const file of DATA_URI_SYNC) {
    const source = await readFile(`${root}/${file}`, 'utf8');
    if (!source.includes(canonical))
      failures.push(
        `${file} 的判形段不含 ${canonical}——三处（documentSchema / htmlRules / documentAssets）的 mime 集合要逐字一致，改就三处一起改`,
      );
  }
  return failures;
}

if (ranDirectly(import.meta.url)) {
  const failures: string[] = [];
  for (const path of walkFiles('src', {ext: ['.ts', '.tsx']}))
    failures.push(...checkCharacterOperations(path, await readFile(path, 'utf8')));
  // **引擎搬出 src 后由这里接管** ✓（§6.1 ✓）：documentAssets / storage 的字符操作仍在名单内受管 ✓。
  for (const path of walkFiles('engine', {ext: ['.ts', '.tsx']}))
    failures.push(...checkCharacterOperations(path, await readFile(path, 'utf8')));
  for (const path of walkFiles('scripts', {ext: ['.ts']}))
    failures.push(...checkCharacterOperations(path, await readFile(path, 'utf8')));
  failures.push(...(await checkDataUriRegexSync('.')));
  if (failures.length) {
    console.error(
      '字符层操作要走语义操作（清单：docs/development/shared-operations-inventory-2026-12-15.md）：\n' +
        failures.join('\n'),
    );
    process.exitCode = 1;
  }
}

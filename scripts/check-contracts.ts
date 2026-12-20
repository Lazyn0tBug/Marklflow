/**
 * **契约的对账** ✓ ⇒⇒
 *
 * **管什么** ⇒⇒ `docs/contracts/` 的 JSON 契约与 md 规则表 ⇒⇒ 两册契约章的强制点表 ⇒⇒⇒④
 * ⇒⇒⇒④ `docs/design/contracts/` 的骨架 JSON 已随 2026-12-20 终态删除（正文入册，本门改读册表）⇒⇒⇒④
 * ⇒⇒ 声明了强制点的地方，那一处**必须真的写着那个编号** ⇒⇒⇒④
 *
 * **为什么要有这道门** ⇒⇒ 契约写在文档里 ⇒⇒ 文档不会自己跟代码跑偏 ⇒⇒⇒④
 * ⇒⇒⇒④ "一份契约、多处强制"这件事**靠人记不住** ⇒⇒⇒④
 * ⇒⇒⇒④ 所以：契约说某处强制 ⇒⇒ 那处必须真的强制 ⇒⇒ 对不上就红 ✓ ⇒⇒⇒④
 *
 * **对两件事** ⇒⇒
 * 1. **提到的** ⇒⇒ 每个强制点里都写着那个编号 ⇒⇒⇒④
 * 2. **挂着的** ⇒⇒ 每个要求**至少有一处**强制点把编号写进了**命名位置** ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 第 2 条是后来加的 ⇒⇒⇒④ ⇒⇒ 原因见下面"命名位置"那一段 ✓ ⇒⇒⇒④
 *
 * **不归它管** ⇒⇒ 契约**内容**对不对（那是各层用例的事 ✓）⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 产物那份的后缀与 MIME（`check-export-artifacts.ts` 管 ✓）⇒⇒⇒④
 *
 * **出处**：AGENTS.md「二、§4.5」（2026-12-20 自 flow-decomposition-and-localization-2026-12-13.md §5 迁入 ✓）⇒⇒⇒④
 */

import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot} from './lib/paths';

/** 仓库根。 */
const repo = repoRoot();

/** 应用/校验器读的配置与矩阵留在 `docs/contracts/`（2026-12-19 批次 C 边界 ✓）。 */
const contractsDirs = [{dir: join(repo, 'docs/contracts'), display: 'docs/contracts/'}];

/** 册表那两处 ✓：设计类契约的正文（编号/规则/强制点 三列同构表），2026-12-20 迁并后的事实源。 */
const contractTables = [
  join(repo, 'docs/design/workbench-and-document-2026-12-20.md'),
  join(repo, 'docs/design/output-delivery-observability-2026-12-20.md'),
];

/**
 * **册表纳门的那些族** ✓ ⇒⇒ 2026-12-20 骨架 JSON 终态删除时交接的 20 族 ⇒⇒⇒④
 * ⇒⇒⇒④ 其余族（IMG/WB/CHROME/LOG/TEST/NATIVE/AR…）是**不变量清单** ⇒⇒ 由代码注释与专门门禁承载 ⇒⇒ 不归这道门 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 新增契约族：加进这份清单 + 在册表写三列同构行 ⇒⇒ 门自动接管 ✓ ⇒⇒⇒④
 */
const gatedFamilies = new Set([
  'BOX',
  'CLOSE',
  'DRAFT',
  'EDIT',
  'HTML',
  'IMPORT',
  'LOGDIR',
  'NOTIFY',
  'OUTLINE',
  'PAGE',
  'PCACHE',
  'PREVIEW',
  'QUALITY',
  'SAVE',
  'SAVEUI',
  'SELECT',
  'SESSION',
  'STORE',
  'SYNC',
  'TB',
  'THEME',
]);

interface RequirementContract {
  id: string;
  /** 册表行只带编号与强制点 ⇒⇒ 规则正文就在册表那一格里 ✓ ⇒⇒⇒④ */
  text?: string;
  checkedBy?: readonly string[];
}

interface ContractFile {
  version: number;
  scope: string;
  requirements?: readonly RequirementContract[];
}

/**
 * **把源码里的注释去掉** ✓ ⇒⇒ 只留代码与字符串 ✓ ⇒⇒⇒④
 *
 * **为什么要有它** ⇒⇒ 编号常常只写在**注释**里 ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 而注释**不是强制点** ⇒⇒⇒④ ⇒⇒ 注释留着、断言删了 ⇒⇒ 门照样绿 ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ **注释里的编号不算数** ⇒⇒⇒④ ⇒⇒ 编号得进**字符串**或**函数名** ✓ ⇒⇒⇒④
 *
 * **怎么去** ⇒⇒ 逐字符扫一遍 ⇒⇒ 认得字符串与模板 ⇒⇒ 不在字符串里的 `//` 才是注释 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 字符串里的 `//`（网址 ✓）不算注释 ⇒⇒⇒④
 */
export function stripComments(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const char = source[i]!;
    const next = source[i + 1];
    if (char === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (char === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      out += char;
      i++;
      while (i < source.length) {
        const inner = source[i]!;
        if (inner === '\\') {
          out += inner + (source[i + 1] ?? '');
          i += 2;
          continue;
        }
        out += inner;
        i++;
        if (inner === quote) break;
      }
      continue;
    }
    out += char;
    i++;
  }
  return out;
}

/** **源码里的那些字符串字面量** ✓ ⇒⇒ 注释已经去掉了 ✓ ⇒⇒⇒④ */
export function stringLiterals(source: string): string[] {
  const stripped = stripComments(source);
  return [...stripped.matchAll(/(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g)].map(
    (match) => match[2] ?? '',
  );
}

/** **Rust 的那些函数名** ✓ ⇒⇒⇒④ */
export function rustFunctionNames(source: string): string[] {
  return [...source.matchAll(/\bfn\s+([A-Za-z0-9_]+)/g)].map((match) => match[1] ?? '');
}

/**
 * **编号写成 Rust 的函数名那样** ✓ ⇒⇒ `INV-ART-PDF-2` ⇒⇒ `inv_art_pdf_2` ⇒⇒⇒④
 *
 * **为什么这样写** ⇒⇒ Rust 的函数名是 snake_case ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 而编号本身带连字符 ⇒⇒⇒④ ⇒⇒ 直接写进函数名会触发 lint ⇒⇒⇒④
 */
export function snakeRequirementId(id: string): string {
  return id.replace(/-/g, '_').toLowerCase();
}

/**
 * **那个编号有没有写在"命名位置"** ✓ ⇒⇒⇒④
 *
 * **命名位置是什么** ⇒⇒
 * 1. **TypeScript/JS** ⇒⇒ 一个**字符串字面量**里 ⇒⇒⇒④
 *    ⇒⇒ 用例的标题 ✓、断言自带的那句话 ✓、门禁打印的那句 ✓ ⇒⇒⇒④
 * 2. **Rust** ⇒⇒ 一个**函数名**里（编号写成 snake_case ✓）⇒⇒⇒④
 *
 * **为什么不是"文件里出现过"** ⇒⇒ 那是**提到过** ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 提到过不等于**强制着** ⇒⇒⇒④ ⇒⇒ 注释里那个不算 ✓ ⇒⇒⇒④
 */
export function idInNamingPosition(path: string, source: string, id: string): boolean {
  if (path.endsWith('.rs'))
    return rustFunctionNames(source).some((name) => name.includes(snakeRequirementId(id)));
  return stringLiterals(source).some((literal) => literal.includes(id));
}

/**
 * **一份契约里的问题** ✓ ⇒⇒ 返回人话版的清单 ✓ ⇒⇒ 空数组表示一致 ✓ ⇒⇒⇒④
 *
 * **只认那个形状** ✓ ⇒⇒ 没有 `requirements` 的契约不归这道门管 ✓ ⇒⇒⇒④
 */
export function contractGaps(
  contract: ContractFile,
  contractPath: string,
  hasFile: (path: string) => boolean,
  fileText: (path: string) => string,
): string[] {
  const problems: string[] = [];
  const requirements = contract.requirements ?? [];
  const ids = requirements.map((requirement) => requirement.id);
  if (new Set(ids).size !== ids.length) problems.push(contractPath + '：要求的编号重了');
  for (const requirement of requirements) {
    const checkedBy = requirement.checkedBy ?? [];
    if (checkedBy.length === 0) {
      problems.push(contractPath + '：要求「' + requirement.id + '」没有强制点');
      continue;
    }
    for (const path of checkedBy) {
      if (!hasFile(path)) {
        problems.push(contractPath + '：要求「' + requirement.id + '」的强制点不存在：' + path);
        continue;
      }
      if (!fileText(path).includes(requirement.id))
        problems.push(
          contractPath + '：要求「' + requirement.id + '」的强制点没有引用那个编号：' + path,
        );
    }
    // **挂着的** ⇒⇒ 至少有一处把编号写进了**命名位置** ⇒⇒⇒④
    // ⇒⇒⇒④ ⇒⇒ 只在注释里提到 ⇒⇒ 那不算强制 ⇒⇒⇒④
    // ⇒⇒⇒④ ⇒⇒ **人工验收的清单不算** ⇒⇒ 它证明的是"有人被要求核对" ⇒⇒⇒④
    // ⇒⇒⇒④ ⇒⇒⇒④ 不是"核对过了" ⇒⇒⇒④ ⇒⇒ 那正是它本来的意思 ✓ ⇒⇒⇒④
    const executable = checkedBy.filter((path) => !path.endsWith('.md'));
    if (executable.length === 0) {
      problems.push(
        contractPath + '：要求「' + requirement.id + '」只有人工验收的强制点 ⇒⇒ 没有自动强制点',
      );
      continue;
    }
    const named = executable.some((path) => {
      if (!hasFile(path)) return false;
      return idInNamingPosition(path, fileText(path), requirement.id);
    });
    if (!named)
      problems.push(
        contractPath +
          '：要求「' +
          requirement.id +
          '」没有一处强制点把编号写进命名位置（用例标题 ✓、断言的那句话 ✓、门禁打印的那句 ✓）',
      );
  }
  return problems;
}

/** **哪些契约文件归这道门管** ✓ ⇒⇒ 认形状 ⇒⇒ 新的照这个形状写就自动被管住 ✓ ⇒⇒⇒④ */
export function contractsWithRequirements(files: readonly string[]): string[] {
  return files.filter((name) => name.endsWith('.json') && name !== 'known-failures.md');
}

/** **册表里的一行要求** ✓ ⇒⇒ 编号 + 声明的强制点路径 ✓ ⇒⇒⇒④ */
export interface TableRequirement {
  id: string;
  checkedBy: readonly string[];
}

/**
 * **从册表解析要求** ✓ ⇒⇒ 三列同构表：| 编号 | 规则 | 强制点 | ⇒⇒⇒④
 *
 * **怎么认** ⇒⇒ 行首格里反引号包着 `INV-*`/`AR*` 编号 ⇒⇒ 整行里出现的 `.ts`/`.tsx`/`.rs` 路径都是强制点候选 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 候选按 **exists 能解析到** 过滤 ⇒⇒ 裸文件名（`viewSync.ts` 这类旧短名 ✓）解析不到就不算 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 整行没有可解析的代码路径 ⇒⇒ 那条由实现或人工承载 ⇒⇒ **不纳门** ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 主流程会报出条数 ⇒⇒ 不静默缩水 ✓ ⇒⇒⇒④
 */
export function tableRequirements(
  md: string,
  exists: (path: string) => boolean = () => true,
): {requirements: readonly TableRequirement[]; withoutPaths: number} {
  const requirements: TableRequirement[] = [];
  let withoutPaths = 0;
  let skipTable = false;
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    // **豁免标记** ✓ ⇒⇒ 表前一行写 `<!-- 契约门：不纳 -->` ⇒⇒ 那张表整张不纳门 ✓ ⇒⇒⇒④
    // ⇒⇒⇒④ 用途：验收条目清单（引用列是带行号的证据不是强制点声明 ✓）⇒⇒⇒④
    if (line.includes('契约门：不纳')) {
      skipTable = true;
      continue;
    }
    if (skipTable && !line.startsWith('|')) skipTable = false;
    if (skipTable) continue;
    if (!line.startsWith('|')) continue;
    // **编号必须在第一格** ✓ ⇒⇒⇒④ 事实表（文件在第2格、编号在说明格里 ✓）那种不是契约行 ⇒⇒ 不纳门 ✓ ⇒⇒⇒④
    const cells = line.split('|');
    const firstCell = (cells[1] ?? '').trim();
    const idMatch = firstCell.match(/^`((?:INV|AR)[A-Za-z0-9-]+)`$/);
    if (!idMatch) continue;
    const family = (idMatch[1]!.match(/^INV-([A-Z0-9]+)-/) ?? [])[1];
    if (family === undefined || !gatedFamilies.has(family)) continue;
    // **恰好三格**（四根分隔线）⇒⇒ 编号/规则/强制点 ✓ ⇒⇒⇒④
    // ⇒⇒⇒④ 四格以上的表（如 §16.11 验收二十条的 编号/定义/范围/引用 ✓）是**不变量清单** ⇒⇒ 不纳门 ✓ ⇒⇒⇒④
    if ((line.match(/\|/g) ?? []).length !== 4) continue;
    const candidates = [
      ...new Set([...line.matchAll(/[\w][\w/.\\-]*\.(?:ts|tsx|rs)/g)].map((m) => m[0])),
    ];
    const paths = candidates.filter((candidate) => exists(candidate));
    if (paths.length === 0) {
      withoutPaths++;
      continue;
    }
    requirements.push({id: idMatch[1]!, checkedBy: paths});
  }
  return {requirements, withoutPaths};
}

const problems: string[] = [];
for (const {dir, display} of contractsDirs) {
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const path = join(dir, name);
    let contract: ContractFile;
    try {
      contract = JSON.parse(readFileSync(path, 'utf-8')) as ContractFile;
    } catch {
      continue; // 不是这份形状的契约（机器矩阵等 ✓）⇒⇒ 不归这道门管 ✓
    }
    if (!Array.isArray(contract.requirements)) continue;
    problems.push(
      ...contractGaps(
        contract,
        display + name,
        (relative) => existsSync(join(repo, relative)),
        (relative) => readFileSync(join(repo, relative), 'utf-8'),
      ),
    );
  }
}

let tableWithoutPaths = 0;
const mdSources = [
  ...contractTables,
  ...readdirSync(join(repo, 'docs/contracts'))
    .filter((name) => name.endsWith('.md'))
    .map((name) => join(repo, 'docs/contracts', name)),
];
for (const path of mdSources) {
  const {requirements, withoutPaths} = tableRequirements(readFileSync(path, 'utf-8'), (relative) =>
    existsSync(join(repo, relative)),
  );
  tableWithoutPaths += withoutPaths;
  problems.push(
    ...contractGaps(
      {version: 1, scope: path, requirements},
      path.replace(repo + '/', ''),
      (relative) => existsSync(join(repo, relative)),
      (relative) => readFileSync(join(repo, relative), 'utf-8'),
    ),
  );
}
if (tableWithoutPaths > 0)
  console.log(
    '册表里 ' + tableWithoutPaths + ' 条不变量行没有代码强制点（由实现或人工承载，未纳门）',
  );

if (problems.length > 0) {
  console.error('契约对不上：');
  for (const problem of problems) console.error('  ' + problem);
  process.exit(1);
}

console.log('契约对账：带强制点的契约里，每个强制点都真的引用了那个编号 ✓');

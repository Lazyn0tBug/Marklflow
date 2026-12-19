/**
 * **契约的对账** ✓ ⇒⇒
 *
 * **管什么** ⇒⇒ `docs/contracts/` 与 `docs/design/contracts/` 下那些**带强制点**的契约 ⇒⇒⇒④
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
 * **出处**：`docs/development/analysis-and-verification.md` §4.5（2026-12-20 自 flow-decomposition-and-localization-2026-12-13.md §5 迁入 ✓）⇒⇒⇒④
 */

import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot} from './lib/paths';

/** 仓库根。 */
const repo = repoRoot();

/** 契约那两处 ✓：应用/校验器读的配置与矩阵留在 `docs/contracts/`，设计类契约在 `docs/design/contracts/`（2026-12-19 迁出，见《1.0.0 文档清理审查》）。两处都归这道门管。 */
const contractsDirs = [
  {dir: join(repo, 'docs/contracts'), display: 'docs/contracts/'},
  {dir: join(repo, 'docs/design/contracts'), display: 'docs/design/contracts/'},
];

interface RequirementContract {
  id: string;
  text: string;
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

if (problems.length > 0) {
  console.error('契约对不上：');
  for (const problem of problems) console.error('  ' + problem);
  process.exit(1);
}

console.log('契约对账：带强制点的契约里，每个强制点都真的引用了那个编号 ✓');

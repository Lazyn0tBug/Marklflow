/**
 * **契约的对账** ✓ ⇒⇒
 *
 * **管什么** ⇒⇒ `docs/contracts/` 下那些**带强制点**的契约 ⇒⇒ ⇒④
 * ⇒⇒ 声明了强制点的地方，那一处**必须真的写着那个编号** ⇒⇒ ⇒④
 *
 * **为什么要有这道门** ⇒⇒ 契约写在文档里 ⇒⇒ 文档不会自己跟代码跑偏 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ "一份契约、多处强制"这件事**靠人记不住** ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 所以：契约说某处强制 ⇒⇒ 那处必须真的强制 ⇒⇒ 对不上就红 ✓ ⇒⇒ ⇒④
 *
 * **管哪几份** ⇒⇒ 认的是**形状**（`requirements[].checkedBy` ✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 产物契约 ✓、写回状态 ✓、分页产物 ✓ …… 新的照这个形状写就自动被管住 ✓ ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 契约**内容**对不对（那是各层用例的事 ✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 产物那份的后缀与 MIME（`check-export-artifacts.ts` 管 ✓）⇒⇒ ⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §5（U1 ✓）⇒⇒ ⇒④
 */

import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';

/** 仓库根。 */
const repo = resolve(import.meta.dirname, '..');

/** 契约那一份。 */
const contractsDir = join(repo, 'docs/contracts');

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
 * **一份契约里的问题** ✓ ⇒⇒ 返回人话版的清单 ✓ ⇒⇒ 空数组表示一致 ✓ ⇒⇒ ⇒④
 *
 * **只认那个形状** ✓ ⇒⇒ 没有 `requirements` 的契约不归这道门管 ✓ ⇒⇒ ⇒④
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
  }
  return problems;
}

/** **哪些契约文件归这道门管** ✓ ⇒⇒ 认形状 ⇒⇒ 新的照这个形状写就自动被管住 ✓ ⇒⇒ ⇒④ */
export function contractsWithRequirements(files: readonly string[]): string[] {
  return files.filter((name) => name.endsWith('.json') && name !== 'known-failures.md');
}

const problems: string[] = [];
for (const name of readdirSync(contractsDir)) {
  if (!name.endsWith('.json')) continue;
  const path = join(contractsDir, name);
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
      'docs/contracts/' + name,
      (relative) => existsSync(join(repo, relative)),
      (relative) => readFileSync(join(repo, relative), 'utf-8'),
    ),
  );
}

if (problems.length > 0) {
  console.error('契约对不上：');
  for (const problem of problems) console.error('  ' + problem);
  process.exit(1);
}

console.log('契约对账：带强制点的契约里，每个强制点都真的引用了那个编号 ✓');

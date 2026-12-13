/**
 * **产物契约的对账** ✓ ⇒⇒
 *
 * **管什么** ⇒⇒ `docs/contracts/export-artifacts.json` 与**两侧实现**对不对得上 ✓ ⇒⇒
 * ⇒⇒ 以及契约里声明的**强制点是不是真的存在** ✓ ⇒⇒ ⇒④
 *
 * **为什么要有这道门** ⇒⇒ 契约写在文档里 ⇒⇒ 文档不会自己跟实现跑偏 ⇒⇒ ⇒④
 * ⇒⇒ 而"一份契约、多处强制"这件事**靠人记不住** ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 所以：契约说某处强制 ⇒⇒ 那处必须真的写着那个编号 ⇒⇒ 对不上就红 ✓ ⇒⇒ ⇒④
 *
 * **对三件事** ⇒⇒
 * 1. **产物的名单** ⇒⇒ 契约里那份 = 前端那份 = 原生侧那份 ⇒⇒ 三方相等 ✓ ⇒⇒ ⇒④
 * 2. **后缀与 MIME** ⇒⇒ 契约里那份 = 实现给用户的**那份**（`exportFile` ✓）⇒⇒ ⇒④
 * 3. **强制点** ⇒⇒ 每条要求至少有一处 ⇒⇒ 那一处必须写着那个编号 ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 还没强制的**要写明是哪个单元** ⇒⇒ 不许悄悄空着 ✓ ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 产物**内容**对不对（那是各层用例的事 ✓）⇒⇒
 * ⇒⇒ 文件名清洗与预算（`exportFile` 自己管 ✓）⇒⇒ ⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §5（U1 ✓）⇒⇒ ⇒④
 */

import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {exportFile} from '../src/application/exports/exportFile';
import {EXPORT_FORMATS} from '../src/core/model/exportFormats';
import {readFormatVocabulary} from './check-message-vocabulary';

/** 仓库根。 */
const repo = resolve(import.meta.dirname, '..');

/** 契约那一份。 */
const contractPath = join(repo, 'docs/contracts/export-artifacts.json');

interface ArtifactContract {
  id: string;
  extension: string;
  mime: string;
  implementation: readonly string[];
  requirements: readonly string[];
  requirementsPendingIn?: string;
}

interface RequirementContract {
  id: string;
  text: string;
  checkedBy: readonly string[];
  pending?: readonly {where: string; unit: string}[];
}

interface ArtifactsContract {
  version: number;
  artifacts: readonly ArtifactContract[];
  requirements: readonly RequirementContract[];
}

const contract = JSON.parse(readFileSync(contractPath, 'utf-8')) as ArtifactsContract;

/** 实施单元的编号形状 ✓ ⇒⇒ 写不出这个形状就是没写清是哪个单元 ✓ ⇒⇒ ⇒④ */
const unitShape = /^U\d+$/;

/**
 * **契约与实现对账** ⇒⇒ 返回人话版的问题清单 ✓ ⇒⇒ 空数组表示一致 ✓ ⇒⇒ ⇒④
 */
export function artifactGaps(
  contractFile: ArtifactsContract,
  webFormats: readonly string[],
  nativeFormats: readonly string[],
  fileExtension: (id: string) => {extension: string; mime: string},
  hasFile: (path: string) => boolean,
  fileText: (path: string) => string,
): string[] {
  const problems: string[] = [];
  const ids = contractFile.artifacts.map((artifact) => artifact.id);

  // **名单三方相等** ⇒⇒ 少一个、多一个、重一个都要说出来 ✓ ⇒⇒ ⇒④
  for (const [label, list] of [
    ['原生侧', nativeFormats],
    ['前端', webFormats],
  ] as const) {
    for (const name of list) {
      if (!ids.includes(name)) problems.push(`${label}有产物「${name}」，契约里没有`);
    }
  }
  for (const id of ids) {
    if (!webFormats.includes(id)) problems.push(`契约有产物「${id}」，前端那份没有`);
    if (!nativeFormats.includes(id)) problems.push(`契约有产物「${id}」，原生侧那份没有`);
  }
  if (new Set(ids).size !== ids.length) problems.push('契约里产物重了');

  // **要求那一份的编号不许重** ⇒⇒ 重了就说不清是哪一条 ✓ ⇒⇒ ⇒④
  const requirementIds = contractFile.requirements.map((requirement) => requirement.id);
  if (new Set(requirementIds).size !== requirementIds.length) problems.push('契约里要求的编号重了');

  for (const artifact of contractFile.artifacts) {
    // **后缀与 MIME 以实现给用户的那份为准** ⇒⇒ 契约错了就红 ✓ ⇒⇒ ⇒④
    const actual = fileExtension(artifact.id);
    if (actual.extension !== artifact.extension)
      problems.push(
        `产物「${artifact.id}」的后缀：契约写 ${artifact.extension}，实现给 ${actual.extension}`,
      );
    if (actual.mime !== artifact.mime)
      problems.push(
        `产物「${artifact.id}」的 MIME：契约写 ${artifact.mime}，实现给 ${actual.mime}`,
      );

    // **实现路径要真的在** ⇒⇒ 契约写着的那处不能没有 ✓ ⇒⇒ ⇒④
    for (const path of artifact.implementation) {
      if (!hasFile(path)) problems.push(`产物「${artifact.id}」的实现路径不存在：${path}`);
    }

    // **这条产物引用的要求要存在** ⇒⇒ 引了没有的编号就是漂了 ✓ ⇒⇒ ⇒④
    for (const requirement of artifact.requirements) {
      if (!requirementIds.includes(requirement))
        problems.push(`产物「${artifact.id}」引用了没有的要求「${requirement}」`);
    }
    // **没有要求 ⇒⇒ 得写明是哪个单元来做** ⇒⇒ 不许悄悄空着 ✓ ⇒⇒ ⇒④
    if (artifact.requirements.length === 0 && !artifact.requirementsPendingIn)
      problems.push(`产物「${artifact.id}」既没有要求，也没写哪个单元来做`);
    if (artifact.requirementsPendingIn && !unitShape.test(artifact.requirementsPendingIn))
      problems.push(
        `产物「${artifact.id}」写的单元「${artifact.requirementsPendingIn}」不是 U<n> 的形状`,
      );
  }

  for (const requirement of contractFile.requirements) {
    // **强制点里那个编号必须真的写着** ⇒⇒ 声明了就要真的强制 ✓ ⇒⇒ ⇒④
    for (const path of requirement.checkedBy) {
      if (!hasFile(path)) {
        problems.push(`要求「${requirement.id}」的强制点不存在：${path}`);
        continue;
      }
      if (!fileText(path).includes(requirement.id))
        problems.push(`要求「${requirement.id}」的强制点没有引用那个编号：${path}`);
    }
    // **还没强制的要写明是哪个单元** ⇒⇒ 否则就是没人做 ✓ ⇒⇒ ⇒④
    if (requirement.checkedBy.length === 0 && !requirement.pending?.length)
      problems.push(`要求「${requirement.id}」既没有强制点，也没写哪个单元来做`);
    for (const entry of requirement.pending ?? []) {
      if (!unitShape.test(entry.unit))
        problems.push(`要求「${requirement.id}」写的单元「${entry.unit}」不是 U<n> 的形状`);
    }
  }
  return problems;
}

/** **还没强制的那些** ⇒⇒ 每次跑都看得见 ⇒⇒ 不许悄悄空着 ✓ ⇒⇒ ⇒④ */
export function pendingRequirements(contractFile: ArtifactsContract): string[] {
  const lines: string[] = [];
  for (const requirement of contractFile.requirements) {
    for (const entry of requirement.pending ?? [])
      lines.push(`${requirement.id}：${entry.where} ⇒⇒ ${entry.unit}`);
  }
  for (const artifact of contractFile.artifacts) {
    if (artifact.requirements.length === 0 && artifact.requirementsPendingIn)
      lines.push(`产物「${artifact.id}」还没有要求 ⇒⇒ ${artifact.requirementsPendingIn}`);
  }
  return lines;
}

const problems = artifactGaps(
  contract,
  [...EXPORT_FORMATS],
  readFormatVocabulary(repo).native,
  (id) => {
    const file = exportFile('contract', id as never);
    return {extension: file.extension, mime: file.mime};
  },
  (path) => existsSync(join(repo, path)),
  (path) => readFileSync(join(repo, path), 'utf-8'),
);

if (problems.length > 0) {
  console.error('产物契约对不上：');
  for (const problem of problems) console.error('  ' + problem);
  process.exit(1);
}

const pending = pendingRequirements(contract);
console.log(
  `产物契约对齐：产物 ${contract.artifacts.length} 个 ✓；要求 ${contract.requirements.length} 条 ✓；强制点都在 ✓`,
);
if (pending.length > 0) {
  console.log('还没被强制的（每个都写了是哪个单元）：');
  for (const line of pending) console.log('  ' + line);
}

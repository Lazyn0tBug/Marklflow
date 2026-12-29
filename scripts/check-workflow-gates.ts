import {readdir, readFile} from 'node:fs/promises';
import {basename, join} from 'pathe';
import {parse} from 'yaml';
import {ranDirectly} from './lib/paths';

/**
 * 工作流文件自己的门（故障档案 CI-14；见 docs/development/workflow-lint.md）
 *
 * **为什么要有这道门** ⇒⇒ 工作流文件决定"什么会被执行、什么会被发布" ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 而它们自己原来没有门** ⇒⇒ **⇒⇒ 那道门 2026-11-30 撤掉了**（CI-14）⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 撤掉的理由是"依赖在线服务"** ⇒⇒ **⇒⇒ 那就不依赖** ⇒⇒⇒④
 *
 * **它只查文件里的字面量** ⇒⇒ 零网络 ⇒⇒ 本地与 CI 是同一道门 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 查不动的那些留在本地**（actionlint 的语法与表达式、zizmor 的在线审计）⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作流自身的门：怎么用](../docs/development/workflow-lint.md) §2（那几个坑）⇒⇒⇒④
 *
 * **判别力** ⇒⇒ 每条规则都有一条例外 ⇒⇒ 改回去就红 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 单测喂合成的源码**（`tests/unit/workflow-gates.test.ts`）⇒⇒⇒④
 */

/** **工作流目录** ⇒⇒ 门只看这里 ⇒⇒⇒④ */
const WORKFLOW_ROOT = '.github/workflows';

/** **钉住的样子** ⇒⇒ action 的 SHA 是 40 位十六进制 ⇒⇒⇒④ */
const PINNED = /@[0-9a-f]{40}$/;

/** **本地工作流引用** ⇒⇒ 它不是 action、钉不了 SHA ⇒⇒⇒④ */
const LOCAL_WORKFLOW = /^\.\//;

/**
 * **每一条 step 的形状** ⇒⇒ 我们只认这几个键 ⇒⇒⇒④
 */
interface Step {
  readonly name?: string;
  readonly uses?: string;
  readonly run?: string;
  readonly shell?: string;
  readonly with?: Record<string, unknown>;
  readonly env?: Record<string, string>;
}

interface Job {
  readonly permissions?: Record<string, string>;
  readonly uses?: string;
  readonly steps?: Step[];
}

interface Workflow {
  readonly permissions?: Record<string, string>;
  readonly jobs?: Record<string, Job>;
}

/**
 * **一个 action 有没有钉住** ⇒⇒ 钉到 SHA 才算 ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ tag 会被人挪走 ⇒⇒ 同一份提交在不同时候跑的是不同的东西 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 而 tag 构建会把产物发出去** ⇒⇒⇒④
 */
export function checkPinned(file: string, line: number, uses: string): string[] {
  if (LOCAL_WORKFLOW.test(uses)) return [];
  if (PINNED.test(uses)) return [];
  return [`${file}:${line} 这个 action 没钉到 SHA：${uses}`];
}

/**
 * **setup-bun 有没有关缓存** ⇒⇒ 关了才算 ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ runner 的缓存是**跨分支共享**的 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 一次投毒能让后面的构建拿到被换过的 bun** ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 而 tag 构建会把产物发出去** ⇒⇒⇒④
 */
export function checkNoCache(file: string, line: number, step: Step): string[] {
  if (!step.uses?.startsWith('oven-sh/setup-bun@')) return [];
  if (step.with?.['no-cache'] === true) return [];
  return [`${file}:${line} setup-bun 必须 no-cache: true：缓存是跨分支共享的`];
}

/**
 * **用了 `$VAR` 的步骤有没有显式声明 shell** ⇒⇒ 声明了才算 ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ runner 的默认 shell 按平台不同 ⇒⇒ Linux 是 bash、Windows 是
 * PowerShell ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 而 `"$VAR"` 在 PowerShell 里是字面量** ⇒⇒ 传下去的是那六个字符 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 跨平台跑的步骤一律显式声明** ⇒⇒⇒④
 */
export function checkShell(file: string, line: number, step: Step): string[] {
  const body = step.run ?? '';
  if (!/\$\{?[A-Za-z_][A-Za-z0-9_]*\}?/.test(body)) return [];
  if (step.shell !== undefined) return [];
  return [`${file}:${line} 这一步用了 $VAR 却没有显式声明 shell`];
}

/**
 * **`run:` 里有没有直接展开的模板** ⇒⇒ 展开了才算 ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ `${{ matrix.* }}` 直接进命令行 ⇒⇒ **模板注入这条路就存在** ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 值走环境变量** ⇒⇒ 这条路不存在 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ "今天安全"不等于"以后安全"** ⇒⇒ 形状本身要改 ⇒⇒⇒④
 */
export function checkNoTemplateInRun(file: string, line: number, step: Step): string[] {
  const body = step.run ?? '';
  if (!body.includes('${{')) return [];
  return [`${file}:${line} run: 里不要直接展开模板：值走环境变量`];
}

/**
 * **权限是不是最小** ⇒⇒ 只读才算 ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ 权限过大是能被利用的形状 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 这一项 zizmor 的在线审计不管了** ⇒⇒ **⇒⇒ 它是文件里的字面量 ⇒⇒ 这里查** ⇒⇒⇒④
 */
export function checkPermissions(file: string, workflow: Workflow): string[] {
  const declared = workflow.permissions;
  if (declared === undefined) return [`${file} 没有声明 permissions`];
  return Object.entries(declared)
    .filter(([, value]) => value !== 'read')
    .map(([scope, value]) => `${file} permissions 的 ${scope} 是 ${value}：这一项要只读`);
}

/**
 * **唯一放行的写权限** ✓：发布 job 创建 GitHub Release 并上传安装包与校验值
 * ⇒⇒ `contents: write` 是它的职责本身 ✓ ⇒⇒ 键是「文件：job 键：scope」✓（job 键＝YAML 里的键 ✓
 * ⇒⇒ 不是 `name:` 那个显示名 ✓）⇒⇒ 清单外的任何写权限照旧红 ✓
 * ⇒⇒ 要加例外就改这份清单并写明为什么 ✓。
 */
const WRITABLE_EXCEPTIONS = new Set(['tauri-build.yml:release:contents']);

/**
 * **job 自己能不能放大权限** ⇒⇒ 默认不能 ⇒⇒⇒④
 *
 * **为什么** ⇒⇒ 工作流顶层的 `permissions` 是**上限** ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 而 job 里再写一个 `permissions` 就是另开一个口子** ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 它能让那个 job 拿到比顶层更多的权限** ⇒⇒⇒④
 * ⇒⇒ **例外只认 `WRITABLE_EXCEPTIONS` 里点名的那个** ✓。
 */
export function checkJobPermissions(
  file: string,
  line: number,
  declared: Record<string, string>,
  jobName = '',
): string[] {
  // **文件名交给 pathe 的 basename** ✓：pathe 恒按 `/` 归一 ✓ ⇒⇒ 例外键在两边长得一样 ✓
  // （手写 replace/split 是重复库已实现的语义 ✓）。
  const base = basename(file);
  return Object.entries(declared)
    .filter(
      ([scope, value]) =>
        value !== 'read' && !WRITABLE_EXCEPTIONS.has(`${base}:${jobName}:${scope}`),
    )
    .map(
      ([scope, value]) =>
        `${file}:${line} 这个 job 的 permissions 的 ${scope} 是 ${value}：这一项要只读`,
    );
}

/**
 * **查一个文件** ⇒⇒ 返回它的问题 ⇒⇒⇒④
 *
 * **给单测用** ⇒⇒ 喂一段合成的源码 ⇒⇒ 不用碰仓库里的文件 ⇒⇒⇒④
 */
export function inspectSource(file: string, source: string): string[] {
  const lines = source.split('\n');
  /** **解析** ⇒⇒ 解析不了就是它自己有问题 ⇒⇒⇒④ */
  let workflow: Workflow;
  try {
    workflow = parse(source) as Workflow;
  } catch (error) {
    return [`${file} 这个文件不是合法的 YAML：${(error as Error).message.split('\n')[0]}`];
  }
  const found: string[] = [...checkPermissions(file, workflow)];
  /** **每个 job 的 step 在文件里的行号** ⇒⇒ 报告要指到具体那一步 ⇒⇒⇒④ */
  const stepLines = stepLinesOf(lines);
  /** **每个 job 自己的那几行** ⇒⇒ 报告要指到具体那个 job ⇒⇒⇒④ */
  const jobLines = jobLinesOf(lines);
  let step = 0;
  for (const [name, job] of Object.entries(workflow.jobs ?? {})) {
    if (job === null || typeof job !== 'object') continue;
    const where = jobLines.get(name) ?? {uses: 1, permissions: 1};
    /** **job 自己也能引用工作流** ⇒⇒ 那是另一种 action ⇒⇒⇒④ */
    if (job.uses !== undefined) found.push(...checkPinned(file, where.uses, job.uses));
    /** **job 自己也能声明权限** ⇒⇒ 那是在顶层的上限之外另开一个口子 ⇒⇒⇒④ */
    if (job.permissions !== undefined)
      found.push(...checkJobPermissions(file, where.permissions, job.permissions, name));
    for (const one of job.steps ?? []) {
      if (one === null || typeof one !== 'object') continue;
      const line = stepLines[step] ?? 1;
      step += 1;
      if (one.uses !== undefined) found.push(...checkPinned(file, line, one.uses));
      found.push(...checkNoCache(file, line, one));
      found.push(...checkShell(file, line, one));
      found.push(...checkNoTemplateInRun(file, line, one));
    }
  }
  return found;
}

/** **查仓库里的一个文件** ⇒⇒⇒④ */
export async function inspect(file: string): Promise<string[]> {
  return inspectSource(file, await readFile(file, 'utf8'));
}

/**
 * **每一步在哪一行** ⇒⇒ 报告要指到它 ⇒⇒⇒④
 *
 * **怎么找** ⇒⇒ 只数 `steps:` 之后、job 块之内的那一层 `- ` ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 不按缩进猜** ⇒⇒ 矩阵里的列表项也是 `- `、缩进更深 ⇒⇒ 会数错 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 也不靠键名反查** ⇒⇒ 键被删掉就找不到了 ⇒⇒⇒④
 */
function stepLinesOf(lines: string[]): number[] {
  const found: number[] = [];
  /** **在 `steps:` 里吗** ⇒⇒⇒④ */
  let inSteps = false;
  /** **`steps:` 的缩进** ⇒⇒ 它的子项比它多 ⇒⇒⇒④ */
  let stepsIndent = 0;
  for (const [number, text] of lines.entries()) {
    const indent = text.length - text.trimStart().length;
    if (/^\s*steps:\s*$/.test(text)) {
      inSteps = true;
      stepsIndent = indent;
      continue;
    }
    if (!inSteps) continue;
    if (text.trim() === '') continue;
    if (indent <= stepsIndent) {
      // **出了 `steps:` 那一层** ⇒⇒ 下一个 job 开始了 ⇒⇒⇒④
      inSteps = false;
      continue;
    }
    if (/^\s*- /.test(text)) found.push(number + 1);
  }
  return found;
}

/**
 * **每个 job 自己那几行在哪** ⇒⇒ 报告要指到它 ⇒⇒⇒④
 *
 * **找什么** ⇒⇒ `uses:` 与 `permissions:` 各自的行号 ⇒⇒⇒④
 *
 * **怎么找** ⇒⇒ 只认 `jobs:` 下面**紧挨着那一层**的键 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 不按缩进猜** ⇒⇒ job 的步骤里的键缩进更深 ⇒⇒ 会数错 ⇒⇒⇒④
 *
 * **按名字认** ⇒⇒ 不用按序号对 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 序号对不上就整体错位** ⇒⇒ 少一个 job 就全错 ⇒⇒⇒④
 */
function jobLinesOf(lines: string[]): Map<string, {uses: number; permissions: number}> {
  const found = new Map<string, {uses: number; permissions: number}>();
  /** **在 `jobs:` 里吗** ⇒⇒⇒④ */
  let inJobs = false;
  /** **`jobs:` 的缩进** ⇒⇒ 它的子项比它多 ⇒⇒⇒④ */
  let jobsIndent = 0;
  /** **当前那个 job** ⇒⇒⇒④ */
  let current: {uses: number; permissions: number} | undefined;
  for (const [number, text] of lines.entries()) {
    const indent = text.length - text.trimStart().length;
    if (/^\s*jobs:\s*$/.test(text)) {
      inJobs = true;
      jobsIndent = indent;
      continue;
    }
    if (!inJobs) continue;
    if (text.trim() === '') continue;
    if (indent <= jobsIndent) {
      inJobs = false;
      current = undefined;
      continue;
    }
    /** **job 自己那一层** ⇒⇒ 比 `jobs:` 深一层 ⇒⇒⇒④ */
    if (indent === jobsIndent + 2) {
      const name = text.trim().replace(/:.*$/, '');
      current = {uses: number + 1, permissions: number + 1};
      found.set(name, current);
      continue;
    }
    if (current === undefined) continue;
    if (indent !== jobsIndent + 4) continue;
    if (/^\s*uses:\s*\S/.test(text)) current.uses = number + 1;
    if (/^\s*permissions:/.test(text)) current.permissions = number + 1;
  }
  return found;
}

/**
 * **被直接执行才跑** ⇒⇒ 单测 import 它时不会顺手把仓库的门跑一遍 ⇒⇒⇒④
 *
 * **为什么不用 `import.meta.main`** ⇒⇒ 那是 Bun 的写法 ⇒⇒ 单测跑在 node 上 ⇒⇒⇒④
 * ⇒⇒ **而这个脚本两边都要能跑** ⇒⇒⇒④ ⇒⇒ 用仓库里其余脚本同一个判法 ✓
 */
if (ranDirectly(import.meta.url)) {
  const failures: string[] = [];
  for (const entry of await readdir(WORKFLOW_ROOT, {withFileTypes: true}))
    if (entry.isFile() && entry.name.endsWith('.yml'))
      failures.push(...(await inspect(join(WORKFLOW_ROOT, entry.name))));

  if (failures.length) {
    console.error('工作流文件自己有问题：\n' + failures.join('\n'));
    process.exitCode = 1;
  }
}

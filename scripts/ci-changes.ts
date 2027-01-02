/**
 * CI 的第一步：算出这次要跑哪几块，写进 job 输出（skip、rust、e2e、full）。
 *
 * 比较的基准是"这条分支上一次 CI 全绿的提交"，不是上一次推送：上一次推送的运行可能
 * 被新推送取消、也可能红着，只比上一次推送会把那次的改动漏掉。找不到基准就全跑。
 *
 * 同树已验放行：对非强制全跑的 push / pull_request，先算本次改动需要的档位（rust / e2e），
 * 再查近期真正跑绿且未跳过重 job 的 CI 运行；若存在同一代码树（HEAD^{tree}）且已覆盖
 * 本次所需档位的绿 run，则输出 skip=true，让下游 5 个重 job 通过 if 跳过（约 15 秒变绿）。
 *
 * 永不跳过的情形：打 tag（tauri-build.yml quality 发版门，口径 A）、定时（nightly）、
 * 手动触发（workflow_dispatch）、调用方要求（inputs.full），或查不到历史（宁多跑不漏跑）。
 *
 * 环境变量（工作流传入）：EVENT_NAME、GIT_REF、HEAD_SHA、INPUT_REF、BRANCH、PR_BASE_SHA、
 * BEFORE_SHA、FULL、REPOSITORY、GITHUB_TOKEN、GITHUB_RUN_ID。
 */
import {appendFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {ranDirectly} from './lib/paths';
import {classifyChanges} from './lib/changes';

const ZERO = /^0*$/;
const RECENT_RUNS_LIMIT = 20;
const MAX_REMOTE_TREE_LOOKUPS = 5;
const MAX_JOB_LOOKUPS = 5;
const API_TIMEOUT_MS = 10_000;

const REQUIRED_BASE_JOBS = ['Typecheck and build', 'Windows check'] as const;
const REQUIRED_RUST_JOBS = ['Rust build', 'Rust build macOS', 'Windows build'] as const;
const E2E_STEP_NAME = 'Production HTML end-to-end tests';

export interface CiInput {
  readonly event: string;
  readonly gitRef: string;
  readonly headSha: string;
  readonly inputRef: string;
  readonly branch: string;
  readonly prBaseSha: string;
  readonly beforeSha: string;
  readonly full: string;
  readonly runId: string;
}

export type CiBase = {readonly sha: string; readonly why: string} | {readonly full: string};

export interface GreenRun {
  readonly id: number;
  readonly headSha: string;
  readonly event: string;
}

export interface RunJob {
  readonly name: string;
  readonly conclusion: string;
  readonly steps?: readonly {readonly name: string; readonly conclusion: string}[];
}

export interface MergedPull {
  readonly headSha: string;
  readonly baseSha: string;
}

export interface VerifiedMatch {
  readonly runId: number;
  readonly headSha: string;
  readonly event: string;
  readonly tree: string;
}

export interface CiPlan {
  readonly skip: boolean;
  readonly rust: boolean;
  readonly e2e: boolean;
  readonly full: boolean;
  readonly lines: readonly string[];
  readonly verifiedBy: VerifiedMatch | null;
}

export interface CiDeps {
  readonly git: (args: readonly string[]) => string | null;
  readonly isAncestor: (base: string, head: string) => boolean;
  readonly lastGreen: (branch: string) => Promise<string | null>;
  readonly fetchGreenRuns: () => Promise<readonly GreenRun[]>;
  readonly fetchRunJobs: (runId: number) => Promise<readonly RunJob[] | null>;
  readonly fetchCommitTree: (sha: string) => Promise<string | null>;
  readonly fetchCommitPulls: (sha: string) => Promise<readonly MergedPull[]>;
}

function git(args: readonly string[]): string | null {
  const result = spawnSync('git', args, {encoding: 'utf8'});
  if (result.status !== 0) return null;
  const out = result.stdout.trim();
  return out ? out : null;
}

function isAncestor(base: string, head: string): boolean {
  return spawnSync('git', ['merge-base', '--is-ancestor', base, head]).status === 0;
}

async function githubJson<T>(path: string): Promise<T | null> {
  const repository = process.env.REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  if (!repository || !token) return null;
  const url = `https://api.github.com/repos/${repository}/${path}`;
  try {
    const response = await fetch(url, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/** 这条分支上一次 CI 全绿的提交（GitHub API；拿不到返回 null）。 */
async function lastGreen(branch: string): Promise<string | null> {
  if (!branch) return null;
  const body = await githubJson<{workflow_runs?: {head_sha?: string}[]}>(
    `actions/workflows/ci.yml/runs?branch=${encodeURIComponent(branch)}&status=success&per_page=5`,
  );
  for (const run of body?.workflow_runs ?? []) if (run.head_sha) return run.head_sha;
  return null;
}

async function fetchGreenRuns(): Promise<readonly GreenRun[]> {
  const body = await githubJson<{
    workflow_runs?: {id?: number; head_sha?: string; event?: string}[];
  }>(`actions/workflows/ci.yml/runs?status=success&per_page=${RECENT_RUNS_LIMIT}`);
  const runs: GreenRun[] = [];
  for (const run of body?.workflow_runs ?? []) {
    if (typeof run.id === 'number' && run.head_sha && run.event) {
      runs.push({id: run.id, headSha: run.head_sha, event: run.event});
    }
  }
  return runs;
}

async function fetchRunJobs(runId: number): Promise<readonly RunJob[] | null> {
  const body = await githubJson<{
    jobs?: {
      name?: string;
      conclusion?: string | null;
      steps?: {name?: string; conclusion?: string | null}[];
    }[];
  }>(`actions/runs/${runId}/jobs`);
  if (!body?.jobs) return null;
  return body.jobs
    .filter(
      (
        job,
      ): job is {
        name: string;
        conclusion: string | null;
        steps?: {name?: string; conclusion?: string | null}[];
      } => Boolean(job.name),
    )
    .map((job) => ({
      name: job.name,
      conclusion: job.conclusion ?? '',
      steps: (job.steps ?? [])
        .filter((step): step is {name: string; conclusion: string | null} => Boolean(step.name))
        .map((step) => ({name: step.name, conclusion: step.conclusion ?? ''})),
    }));
}

async function fetchCommitTree(sha: string): Promise<string | null> {
  const body = await githubJson<{tree?: {sha?: string}}>(`commits/${encodeURIComponent(sha)}`);
  return body?.tree?.sha ?? null;
}

async function fetchCommitPulls(sha: string): Promise<readonly MergedPull[]> {
  const body = await githubJson<
    {
      merged_at?: string | null;
      head?: {sha?: string};
      base?: {sha?: string};
    }[]
  >(`commits/${encodeURIComponent(sha)}/pulls`);
  const pulls: MergedPull[] = [];
  for (const pr of body ?? []) {
    if (pr.merged_at && pr.head?.sha && pr.base?.sha) {
      pulls.push({headSha: pr.head.sha, baseSha: pr.base.sha});
    }
  }
  return pulls;
}

/** 返回基准提交与它的来历；null 表示全跑。 */
export async function baseOf(
  input: CiInput,
  head: string,
  deps: Pick<CiDeps, 'git' | 'isAncestor' | 'lastGreen'>,
): Promise<CiBase> {
  const event = input.event;
  if (input.full === 'true') return {full: '调用方要求全跑'};
  if (['schedule', 'workflow_dispatch'].includes(event)) return {full: `${event} 触发，全跑`};
  if (input.gitRef.startsWith('refs/tags/')) return {full: '打 tag，全跑'};
  if (event === 'pull_request') {
    const base = input.prBaseSha;
    const fork = base ? deps.git(['merge-base', base, head]) : null;
    return fork
      ? {sha: fork, why: `PR 的分叉点 ${fork.slice(0, 8)}`}
      : {full: '算不出 PR 的分叉点，全跑'};
  }
  if (event === 'push') {
    const green = await deps.lastGreen(input.branch);
    if (
      green &&
      deps.git(['cat-file', '-e', `${green}^{commit}`]) !== null &&
      deps.isAncestor(green, head)
    )
      return {sha: green, why: `这条分支上次全绿的 ${green.slice(0, 8)}`};
    const before = input.beforeSha;
    if (
      !ZERO.test(before) &&
      deps.git(['cat-file', '-e', `${before}^{commit}`]) !== null &&
      deps.isAncestor(before, head)
    )
      return {full: `找不到上次全绿的提交（上次推送是 ${before.slice(0, 8)}），全跑`};
    return {full: '新分支或改写过历史，全跑'};
  }
  return {full: `${event || '未知'} 事件，全跑`};
}

/** 核对某次历史 CI 运行是否真正执行并覆盖了本次所需档位（自动排除自身被跳过的空绿 run）。 */
export function runCoversAreas(
  jobs: readonly RunJob[],
  areas: {readonly rust: boolean; readonly e2e: boolean},
): boolean {
  const byName = new Map(jobs.map((job) => [job.name, job]));
  for (const name of REQUIRED_BASE_JOBS) {
    if (byName.get(name)?.conclusion !== 'success') return false;
  }
  if (areas.rust) {
    for (const name of REQUIRED_RUST_JOBS) {
      if (byName.get(name)?.conclusion !== 'success') return false;
    }
  }
  if (areas.e2e) {
    const checkJob = byName.get('Typecheck and build');
    const e2eRan = checkJob?.steps?.some(
      (step) => step.name === E2E_STEP_NAME && step.conclusion === 'success',
    );
    if (!e2eRan) return false;
  }
  return true;
}

function isDedupEligible(input: CiInput): boolean {
  if (input.full === 'true') return false;
  if (input.event !== 'push' && input.event !== 'pull_request') return false;
  if (input.gitRef.startsWith('refs/tags/')) return false;
  return true;
}

async function findVerifiedRun(
  input: CiInput,
  head: string,
  areas: {readonly rust: boolean; readonly e2e: boolean},
  deps: CiDeps,
): Promise<VerifiedMatch | null> {
  if (!isDedupEligible(input)) return null;

  const headTree = deps.git(['rev-parse', '--verify', 'HEAD^{tree}']);
  if (!headTree) return null;

  const allRuns = await deps.fetchGreenRuns();
  const eligibleRuns = allRuns.filter(
    (run) =>
      (run.event === 'push' || run.event === 'pull_request') &&
      String(run.id) !== input.runId &&
      Boolean(run.headSha),
  );
  if (eligibleRuns.length === 0) return null;

  // 优先核对 push（实打实跑了 head_sha 本身），再核对同基线的 pull_request。
  const pushRuns = eligibleRuns.filter((run) => run.event === 'push');
  const prRuns = eligibleRuns.filter((run) => run.event === 'pull_request');

  const remoteTreeBudget = {left: MAX_REMOTE_TREE_LOOKUPS};
  const jobLookupBudget = {left: MAX_JOB_LOOKUPS};
  const treeCache = new Map<string, string | null>();

  const treeOf = async (sha: string): Promise<string | null> => {
    if (treeCache.has(sha)) return treeCache.get(sha) ?? null;
    const local = deps.git(['rev-parse', '--verify', `${sha}^{tree}`]);
    if (local) {
      treeCache.set(sha, local);
      return local;
    }
    if (remoteTreeBudget.left <= 0) {
      treeCache.set(sha, null);
      return null;
    }
    remoteTreeBudget.left -= 1;
    const remote = await deps.fetchCommitTree(sha);
    treeCache.set(sha, remote);
    return remote;
  };

  const verifyRun = async (run: GreenRun): Promise<VerifiedMatch | null> => {
    if (jobLookupBudget.left <= 0) return null;
    jobLookupBudget.left -= 1;
    const jobs = await deps.fetchRunJobs(run.id);
    if (!jobs || !runCoversAreas(jobs, areas)) return null;
    return {runId: run.id, headSha: run.headSha, event: run.event, tree: headTree};
  };

  // 第一轮：push 绿 run（head_sha 即被测提交本身）+ 已证实同基线的合并 PR 绿 run。
  const allowedPrHeads = new Set<string>();
  const parent1 = input.event === 'push' ? deps.git(['rev-parse', '--verify', 'HEAD^1']) : null;
  const parent2 = input.event === 'push' ? deps.git(['rev-parse', '--verify', 'HEAD^2']) : null;
  if (parent2) {
    const baseForMerge = parent1 ?? input.prBaseSha;
    if (
      baseForMerge &&
      deps.isAncestor(baseForMerge, parent2) &&
      (await treeOf(parent2)) === headTree
    ) {
      allowedPrHeads.add(parent2);
    }
  } else if (parent1 && deps.isAncestor(parent1, head)) {
    // 单亲提交（如 Rebase / Fast-forward 落地 main）：parent1 是 head 的祖先，PR 合并树即 head 本身。
    allowedPrHeads.add(head);
  }

  for (const run of pushRuns) {
    if ((await treeOf(run.headSha)) !== headTree) continue;
    const matched = await verifyRun(run);
    if (matched) return matched;
  }

  for (const run of prRuns) {
    if (!allowedPrHeads.has(run.headSha)) continue;
    const matched = await verifyRun(run);
    if (matched) return matched;
  }

  // 第二轮：仅针对非合并提交的 push（如 Squash Merge 生成新 commit id），反查关联已合 PR。
  if (input.event === 'push' && !parent2) {
    const pulls = await deps.fetchCommitPulls(head);
    for (const pull of pulls) {
      if ((await treeOf(pull.headSha)) !== headTree) continue;
      const baseForMerge = pull.baseSha || parent1;
      const sameBase = Boolean(baseForMerge && deps.isAncestor(baseForMerge, pull.headSha));
      for (const run of pushRuns) {
        if (run.headSha !== pull.headSha) continue;
        const matched = await verifyRun(run);
        if (matched) return matched;
      }
      if (!sameBase) continue;
      for (const run of prRuns) {
        if (run.headSha !== pull.headSha) continue;
        const matched = await verifyRun(run);
        if (matched) return matched;
      }
    }
  }

  return null;
}

/** 计算 CI 决策：先定基准与所需档位，再判断是否命中同树已验绿 run。 */
export async function resolveCiPlan(input: CiInput, deps: CiDeps): Promise<CiPlan> {
  const head =
    (input.inputRef ? deps.git(['rev-parse', 'HEAD']) : input.headSha) ||
    deps.git(['rev-parse', 'HEAD']) ||
    'HEAD';
  const base = await baseOf(input, head, deps);

  let rust = true;
  let e2e = true;
  let full = true;
  const lines: string[] = [];

  if ('full' in base) {
    lines.push(base.full);
  } else {
    const files = (deps.git(['diff', '--name-only', base.sha, head]) ?? '')
      .split('\n')
      .filter(Boolean);
    const areas = classifyChanges(files);
    rust = areas.rust;
    e2e = areas.e2e;
    full = false;
    lines.push(`基准：${base.why}，改了 ${files.length} 个文件`);
    lines.push(...areas.reasons);
    if (!rust && !e2e) lines.push('只涉及静态与单元两档');
  }

  const verified = await findVerifiedRun(input, head, {rust, e2e}, deps);
  if (verified) {
    return {
      skip: true,
      rust: false,
      e2e: false,
      full: false,
      verifiedBy: verified,
      lines: [
        `跳过重复执行：与 CI #${verified.runId}（${verified.event} ${verified.headSha.slice(0, 8)}，tree ${verified.tree.slice(0, 12)}）内容树一致，已覆盖本次所需检查`,
        ...lines,
      ],
    };
  }

  return {skip: false, rust, e2e, full, verifiedBy: null, lines};
}

async function main(): Promise<void> {
  const env = process.env;
  const input: CiInput = {
    event: env.EVENT_NAME ?? '',
    gitRef: env.GIT_REF ?? '',
    headSha: env.HEAD_SHA ?? '',
    inputRef: env.INPUT_REF ?? '',
    branch: env.BRANCH ?? '',
    prBaseSha: env.PR_BASE_SHA ?? '',
    beforeSha: env.BEFORE_SHA ?? '',
    full: env.FULL ?? '',
    runId: env.GITHUB_RUN_ID ?? '',
  };

  const plan = await resolveCiPlan(input, {
    git,
    isAncestor,
    lastGreen,
    fetchGreenRuns,
    fetchRunJobs,
    fetchCommitTree,
    fetchCommitPulls,
  });

  const outputs = {skip: plan.skip, rust: plan.rust, e2e: plan.e2e, full: plan.full};
  console.log(`改动范围：skip=${plan.skip} rust=${plan.rust} e2e=${plan.e2e} full=${plan.full}`);
  for (const line of plan.lines) console.log(`  ${line}`);

  if (env.GITHUB_OUTPUT) {
    appendFileSync(
      env.GITHUB_OUTPUT,
      Object.entries(outputs)
        .map(([key, value]) => `${key}=${value}\n`)
        .join(''),
    );
  }
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      [
        '### 这次跑哪几块',
        '',
        ...(plan.skip ? ['- 重复检查：跳过（同树已验）'] : []),
        `- Rust（三个平台）：${plan.rust ? '跑' : '跳过'}`,
        `- 端到端（Linux）：${plan.e2e ? '跑' : '跳过'}`,
        `- 端到端（Windows）：${plan.full ? '跑' : '跳过（每日、打 tag 与手动触发时跑）'}`,
        '',
        ...plan.lines.map((line) => `> ${line}  `),
        '',
      ].join('\n'),
    );
  }
}

if (ranDirectly(import.meta.url)) {
  await main();
}

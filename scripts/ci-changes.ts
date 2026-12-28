/**
 * CI 的第一步：算出这次要跑哪几块，写进 job 输出（rust、e2e、full）。
 *
 * 比较的基准是"这条分支上一次 CI 全绿的提交"，不是上一次推送：上一次推送的运行可能
 * 被新推送取消、也可能红着，只比上一次推送会把那次的改动漏掉。找不到基准就全跑。
 *
 * 全跑的情形：打 tag、定时、手动触发、调用方要求（inputs.full），或算不出基准。
 * 路径怎么归块见 scripts/lib/changes.ts（推送前的钩子用同一份）。
 *
 * 环境变量（工作流传入）：EVENT_NAME、GIT_REF、HEAD_SHA、INPUT_REF、BRANCH、PR_BASE_SHA、BEFORE_SHA、
 * FULL、REPOSITORY、GITHUB_TOKEN。
 */
import {appendFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {classifyChanges} from './lib/changes';

const env = process.env;
const ZERO = /^0*$/;

function git(args: readonly string[]): string | null {
  const result = spawnSync('git', args, {encoding: 'utf8'});
  return result.status === 0 ? result.stdout.trim() : null;
}

function isAncestor(base: string, head: string): boolean {
  return spawnSync('git', ['merge-base', '--is-ancestor', base, head]).status === 0;
}

/** 这条分支上一次 CI 全绿的提交（GitHub API；拿不到返回 null）。 */
async function lastGreen(branch: string): Promise<string | null> {
  const repository = env.REPOSITORY;
  const token = env.GITHUB_TOKEN;
  if (!repository || !token || !branch) return null;
  const url =
    `https://api.github.com/repos/${repository}/actions/workflows/ci.yml/runs` +
    `?branch=${encodeURIComponent(branch)}&status=success&per_page=5`;
  try {
    const response = await fetch(url, {
      headers: {authorization: `Bearer ${token}`, accept: 'application/vnd.github+json'},
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {workflow_runs?: {head_sha?: string}[]};
    for (const run of body.workflow_runs ?? []) if (run.head_sha) return run.head_sha;
  } catch {
    return null;
  }
  return null;
}

/** 返回基准提交与它的来历；null 表示全跑。 */
async function baseOf(head: string): Promise<{sha: string; why: string} | {full: string}> {
  const event = env.EVENT_NAME ?? '';
  if (env.FULL === 'true') return {full: '调用方要求全跑'};
  if (['schedule', 'workflow_dispatch'].includes(event)) return {full: `${event} 触发，全跑`};
  if ((env.GIT_REF ?? '').startsWith('refs/tags/')) return {full: '打 tag，全跑'};
  if (event === 'pull_request') {
    const base = env.PR_BASE_SHA ?? '';
    const fork = base ? git(['merge-base', base, head]) : null;
    return fork
      ? {sha: fork, why: `PR 的分叉点 ${fork.slice(0, 8)}`}
      : {full: '算不出 PR 的分叉点，全跑'};
  }
  if (event === 'push') {
    const green = await lastGreen(env.BRANCH ?? '');
    if (green && git(['cat-file', '-e', `${green}^{commit}`]) !== null && isAncestor(green, head))
      return {sha: green, why: `这条分支上次全绿的 ${green.slice(0, 8)}`};
    const before = env.BEFORE_SHA ?? '';
    if (
      !ZERO.test(before) &&
      git(['cat-file', '-e', `${before}^{commit}`]) !== null &&
      isAncestor(before, head)
    )
      return {full: `找不到上次全绿的提交（上次推送是 ${before.slice(0, 8)}），全跑`};
    return {full: '新分支或改写过历史，全跑'};
  }
  return {full: `${event || '未知'} 事件，全跑`};
}

async function main(): Promise<void> {
  // 调用方指定了 ref 时，检出的是那个 ref，github.sha 是调用方自己的提交。
  const head =
    (env.INPUT_REF ? git(['rev-parse', 'HEAD']) : env.HEAD_SHA) ||
    git(['rev-parse', 'HEAD']) ||
    'HEAD';
  const base = await baseOf(head);
  let rust = true;
  let e2e = true;
  let full = true;
  const lines: string[] = [];
  if ('full' in base) {
    lines.push(base.full);
  } else {
    const files = (git(['diff', '--name-only', base.sha, head]) ?? '').split('\n').filter(Boolean);
    const areas = classifyChanges(files);
    rust = areas.rust;
    e2e = areas.e2e;
    full = false;
    lines.push(`基准：${base.why}，改了 ${files.length} 个文件`);
    lines.push(...areas.reasons);
    if (!rust && !e2e) lines.push('只涉及静态与单元两档');
  }
  const outputs = {rust, e2e, full};
  console.log(`改动范围：rust=${rust} e2e=${e2e} full=${full}`);
  for (const line of lines) console.log(`  ${line}`);
  if (env.GITHUB_OUTPUT)
    appendFileSync(
      env.GITHUB_OUTPUT,
      Object.entries(outputs)
        .map(([key, value]) => `${key}=${value}\n`)
        .join(''),
    );
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      [
        '### 这次跑哪几块',
        '',
        `- Rust（三个平台）：${rust ? '跑' : '跳过'}`,
        `- 端到端（Linux）：${e2e ? '跑' : '跳过'}`,
        `- 端到端（Windows）：${full ? '跑' : '跳过（每日、打 tag 与手动触发时跑）'}`,
        '',
        ...lines.map((line) => `> ${line}  `),
        '',
      ].join('\n'),
    );
}

await main();

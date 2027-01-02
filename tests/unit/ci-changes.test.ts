// @vitest-environment node
import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {parse} from 'yaml';
import {
  resolveCiPlan,
  runCoversAreas,
  type CiDeps,
  type CiInput,
  type GreenRun,
  type MergedPull,
  type RunJob,
} from '../../scripts/ci-changes';

interface FakeRepoOptions {
  readonly headSha: string;
  readonly headTree: string;
  readonly parents?: readonly string[];
  readonly commits?: Record<string, {tree: string; parents?: readonly string[]}>;
  readonly diffs?: Record<string, readonly string[]>;
  readonly ancestors?: readonly (readonly [string, string])[];
  readonly lastGreenByBranch?: Record<string, string | null>;
  readonly greenRuns?: readonly GreenRun[];
  readonly jobsByRun?: Record<number, readonly RunJob[] | null>;
  readonly remoteTrees?: Record<string, string | null>;
  readonly pullsByCommit?: Record<string, readonly MergedPull[]>;
}

function fullGreenJobs(): RunJob[] {
  return [
    {name: 'Detect changes', conclusion: 'success'},
    {
      name: 'Typecheck and build',
      conclusion: 'success',
      steps: [
        {name: 'Static and contract gates', conclusion: 'success'},
        {name: 'Unit and contract tests', conclusion: 'success'},
        {name: 'Production HTML end-to-end tests', conclusion: 'success'},
      ],
    },
    {name: 'Windows check', conclusion: 'success'},
    {name: 'Rust build', conclusion: 'success'},
    {name: 'Rust build macOS', conclusion: 'success'},
    {name: 'Windows build', conclusion: 'success'},
  ];
}

function staticUnitOnlyJobs(): RunJob[] {
  return [
    {name: 'Detect changes', conclusion: 'success'},
    {
      name: 'Typecheck and build',
      conclusion: 'success',
      steps: [
        {name: 'Static and contract gates', conclusion: 'success'},
        {name: 'Unit and contract tests', conclusion: 'success'},
        {name: 'Production HTML end-to-end tests', conclusion: 'skipped'},
      ],
    },
    {name: 'Windows check', conclusion: 'success'},
    {name: 'Rust build', conclusion: 'skipped'},
    {name: 'Rust build macOS', conclusion: 'skipped'},
    {name: 'Windows build', conclusion: 'skipped'},
  ];
}

function skippedPassThroughJobs(): RunJob[] {
  return [
    {name: 'Detect changes', conclusion: 'success'},
    {name: 'Typecheck and build', conclusion: 'skipped'},
    {name: 'Windows check', conclusion: 'skipped'},
    {name: 'Rust build', conclusion: 'skipped'},
    {name: 'Rust build macOS', conclusion: 'skipped'},
    {name: 'Windows build', conclusion: 'skipped'},
  ];
}

function makeDeps(options: FakeRepoOptions): CiDeps {
  const commits = options.commits ?? {
    [options.headSha]: {tree: options.headTree, parents: options.parents ?? []},
  };
  const ancestors = new Set((options.ancestors ?? []).map(([a, b]) => `${a}->${b}`));
  return {
    git(args) {
      if (args[0] === 'rev-parse' && args[1] === '--verify') {
        const spec = args[2] ?? '';
        if (spec === 'HEAD^{tree}') return options.headTree;
        if (spec === 'HEAD^1') return options.parents?.[0] ?? null;
        if (spec === 'HEAD^2') return options.parents?.[1] ?? null;
        const treeMatch = /^([^]+)\^\{tree\}$/.exec(spec);
        if (treeMatch?.[1]) return commits[treeMatch[1]]?.tree ?? null;
        return null;
      }
      if (args[0] === 'rev-parse' && args[1] === 'HEAD') return options.headSha;
      if (args[0] === 'merge-base' && args[1] && args[2]) return args[1];
      if (args[0] === 'cat-file' && args[1] === '-e' && args[2]) {
        const sha = args[2].replace(/\^\{commit\}$/, '');
        return sha in commits ? '' : null;
      }
      if (args[0] === 'diff' && args[1] === '--name-only' && args[2]) {
        return (options.diffs?.[args[2]] ?? []).join('\n');
      }
      return null;
    },
    isAncestor(base, head) {
      return ancestors.has(`${base}->${head}`) || base === head;
    },
    async lastGreen(branch) {
      return options.lastGreenByBranch?.[branch] ?? null;
    },
    async fetchGreenRuns() {
      return options.greenRuns ?? [];
    },
    async fetchRunJobs(runId) {
      return options.jobsByRun?.[runId] ?? null;
    },
    async fetchCommitTree(sha) {
      return options.remoteTrees?.[sha] ?? commits[sha]?.tree ?? null;
    },
    async fetchCommitPulls(sha) {
      return options.pullsByCommit?.[sha] ?? [];
    },
  };
}

function baseInput(overrides: Partial<CiInput> = {}): CiInput {
  return {
    event: 'push',
    gitRef: 'refs/heads/command-dock',
    headSha: 'aaaa1111',
    inputRef: '',
    branch: 'command-dock',
    prBaseSha: '',
    beforeSha: '',
    full: '',
    runId: '9999',
    ...overrides,
  };
}

describe('runCoversAreas: 历史绿 run 档位覆盖与防透传跳过', () => {
  it('全绿 run 覆盖任意档位，纯静态单元绿 run 只覆盖静态单元', () => {
    expect(runCoversAreas(fullGreenJobs(), {rust: true, e2e: true})).toBe(true);
    expect(runCoversAreas(fullGreenJobs(), {rust: false, e2e: false})).toBe(true);

    expect(runCoversAreas(staticUnitOnlyJobs(), {rust: false, e2e: false})).toBe(true);
    expect(runCoversAreas(staticUnitOnlyJobs(), {rust: true, e2e: false})).toBe(false);
    expect(runCoversAreas(staticUnitOnlyJobs(), {rust: false, e2e: true})).toBe(false);
  });

  it('自身通过同树去重跳过重 job 的空绿 run 不能再为后续运行背书', () => {
    expect(runCoversAreas(skippedPassThroughJobs(), {rust: false, e2e: false})).toBe(false);
    expect(runCoversAreas(skippedPassThroughJobs(), {rust: true, e2e: true})).toBe(false);
  });

  it('缺少任意一个必需 Rust 平台时不得判为覆盖 rust', () => {
    const missingMac = fullGreenJobs().map((job) =>
      job.name === 'Rust build macOS' ? {...job, conclusion: 'skipped'} : job,
    );
    expect(runCoversAreas(missingMac, {rust: true, e2e: false})).toBe(false);
    expect(runCoversAreas(missingMac, {rust: false, e2e: true})).toBe(true);
  });
});

describe('resolveCiPlan: 同树已验放行与强制全跑边界', () => {
  it('push -> PR（main 未推进、tree 相同）命中前次 push 绿 run 并跳过', async () => {
    const plan = await resolveCiPlan(
      baseInput({
        event: 'pull_request',
        gitRef: 'refs/pull/10/merge',
        headSha: 'merge001',
        prBaseSha: 'main0001',
        branch: '10/merge',
      }),
      makeDeps({
        headSha: 'merge001',
        headTree: 'tree-d943',
        parents: ['main0001', 'feat001'],
        commits: {
          main0001: {tree: 'tree-main'},
          feat001: {tree: 'tree-d943'},
          merge001: {tree: 'tree-d943', parents: ['main0001', 'feat001']},
        },
        diffs: {main0001: ['.github/workflows/ci.yml']},
        greenRuns: [{id: 101, headSha: 'feat001', event: 'push'}],
        jobsByRun: {101: fullGreenJobs()},
      }),
    );

    expect(plan.skip).toBe(true);
    expect(plan.rust).toBe(false);
    expect(plan.e2e).toBe(false);
    expect(plan.verifiedBy?.runId).toBe(101);
  });

  it('PR 合入 main（合并提交）跳过空绿的 PR run 并命中真实跑过的 push run', async () => {
    const plan = await resolveCiPlan(
      baseInput({
        event: 'push',
        gitRef: 'refs/heads/main',
        headSha: 'mainMerge',
        branch: 'main',
      }),
      makeDeps({
        headSha: 'mainMerge',
        headTree: 'tree-d943',
        parents: ['main0001', 'feat001'],
        ancestors: [['main0001', 'feat001']],
        commits: {
          main0001: {tree: 'tree-main'},
          feat001: {tree: 'tree-d943'},
          mainMerge: {tree: 'tree-d943', parents: ['main0001', 'feat001']},
        },
        lastGreenByBranch: {main: 'main0001'},
        diffs: {main0001: ['.github/workflows/ci.yml']},
        greenRuns: [
          {id: 202, headSha: 'feat001', event: 'pull_request'},
          {id: 101, headSha: 'feat001', event: 'push'},
        ],
        jobsByRun: {
          202: skippedPassThroughJobs(),
          101: fullGreenJobs(),
        },
      }),
    );

    expect(plan.skip).toBe(true);
    expect(plan.verifiedBy?.runId).toBe(101);
  });

  it('PR 合入 main 且此前没有 push run 时，同基线的绿 PR run 也可放行合并提交', async () => {
    const plan = await resolveCiPlan(
      baseInput({
        event: 'push',
        gitRef: 'refs/heads/main',
        headSha: 'mainMerge',
        branch: 'main',
      }),
      makeDeps({
        headSha: 'mainMerge',
        headTree: 'tree-pr',
        parents: ['main0001', 'fork001'],
        ancestors: [['main0001', 'fork001']],
        commits: {
          main0001: {tree: 'tree-main'},
          fork001: {tree: 'tree-pr'},
          mainMerge: {tree: 'tree-pr', parents: ['main0001', 'fork001']},
        },
        lastGreenByBranch: {main: 'main0001'},
        diffs: {main0001: ['src/App.tsx']},
        greenRuns: [{id: 303, headSha: 'fork001', event: 'pull_request'}],
        jobsByRun: {303: fullGreenJobs()},
      }),
    );

    expect(plan.skip).toBe(true);
    expect(plan.verifiedBy?.runId).toBe(303);
  });

  it('Squash Merge 生成新 commit id 时通过关联已合 PR 核对同树并跳过', async () => {
    const plan = await resolveCiPlan(
      baseInput({
        event: 'push',
        gitRef: 'refs/heads/main',
        headSha: 'squash01',
        branch: 'main',
      }),
      makeDeps({
        headSha: 'squash01',
        headTree: 'tree-sq',
        parents: ['main0001'],
        ancestors: [['main0001', 'prHead01']],
        commits: {
          main0001: {tree: 'tree-main'},
          squash01: {tree: 'tree-sq', parents: ['main0001']},
        },
        lastGreenByBranch: {main: 'main0001'},
        diffs: {main0001: ['src/App.tsx']},
        greenRuns: [{id: 404, headSha: 'prHead01', event: 'pull_request'}],
        jobsByRun: {404: fullGreenJobs()},
        remoteTrees: {prHead01: 'tree-sq'},
        pullsByCommit: {
          squash01: [{headSha: 'prHead01', baseSha: 'main0001'}],
        },
      }),
    );

    expect(plan.skip).toBe(true);
    expect(plan.verifiedBy?.runId).toBe(404);
  });

  it('Squash Merge 且原分支已删（本地无该提交）时，仍可通过远端 tree 与绿 push run 跳过', async () => {
    const plan = await resolveCiPlan(
      baseInput({
        event: 'push',
        gitRef: 'refs/heads/main',
        headSha: 'squash02',
        branch: 'main',
      }),
      makeDeps({
        headSha: 'squash02',
        headTree: 'tree-sq-del',
        parents: ['main0001'],
        commits: {
          main0001: {tree: 'tree-main'},
          squash02: {tree: 'tree-sq-del', parents: ['main0001']},
        },
        lastGreenByBranch: {main: 'main0001'},
        diffs: {main0001: ['src-tauri/src/lib.rs']},
        greenRuns: [{id: 405, headSha: 'deletedPrHead', event: 'push'}],
        jobsByRun: {405: fullGreenJobs()},
        remoteTrees: {deletedPrHead: 'tree-sq-del'},
        pullsByCommit: {
          squash02: [{headSha: 'deletedPrHead', baseSha: 'main0001'}],
        },
      }),
    );

    expect(plan.skip).toBe(true);
    expect(plan.verifiedBy?.runId).toBe(405);
  });

  it('main 在 PR 期间推进（tree 变化或非祖先）时不得跳过', async () => {
    const plan = await resolveCiPlan(
      baseInput({
        event: 'pull_request',
        gitRef: 'refs/pull/11/merge',
        headSha: 'mergeNew',
        prBaseSha: 'main0002',
        branch: '11/merge',
      }),
      makeDeps({
        headSha: 'mergeNew',
        headTree: 'tree-combined-new',
        parents: ['main0002', 'feat001'],
        commits: {
          main0002: {tree: 'tree-main-2'},
          feat001: {tree: 'tree-d943'},
          mergeNew: {tree: 'tree-combined-new', parents: ['main0002', 'feat001']},
        },
        diffs: {main0002: ['src/App.tsx']},
        greenRuns: [{id: 101, headSha: 'feat001', event: 'push'}],
        jobsByRun: {101: fullGreenJobs()},
      }),
    );

    expect(plan.skip).toBe(false);
    expect(plan.e2e).toBe(true);
    expect(plan.rust).toBe(false);
  });

  it('合并提交的 parent1 不是 parent2 的祖先时，不得信任旧 PR run', async () => {
    const plan = await resolveCiPlan(
      baseInput({
        event: 'push',
        gitRef: 'refs/heads/main',
        headSha: 'mainMerge',
        branch: 'main',
      }),
      makeDeps({
        headSha: 'mainMerge',
        headTree: 'tree-pr',
        parents: ['main0002', 'fork001'],
        ancestors: [], // main0002 不是 fork001 的祖先
        commits: {
          main0002: {tree: 'tree-main-2'},
          fork001: {tree: 'tree-pr'},
          mainMerge: {tree: 'tree-pr', parents: ['main0002', 'fork001']},
        },
        lastGreenByBranch: {main: 'main0002'},
        diffs: {main0002: ['src/App.tsx']},
        greenRuns: [{id: 303, headSha: 'fork001', event: 'pull_request'}],
        jobsByRun: {303: fullGreenJobs()},
      }),
    );

    expect(plan.skip).toBe(false);
    expect(plan.e2e).toBe(true);
  });

  it('前次绿 run 仅覆盖静态单元，但本次改动需要 Rust 时不得跳过', async () => {
    const plan = await resolveCiPlan(
      baseInput({
        event: 'pull_request',
        gitRef: 'refs/pull/12/merge',
        headSha: 'mergeRust',
        prBaseSha: 'main0001',
        branch: '12/merge',
      }),
      makeDeps({
        headSha: 'mergeRust',
        headTree: 'tree-rust',
        parents: ['main0001', 'rust001'],
        commits: {
          main0001: {tree: 'tree-main'},
          rust001: {tree: 'tree-rust'},
          mergeRust: {tree: 'tree-rust', parents: ['main0001', 'rust001']},
        },
        diffs: {main0001: ['src-tauri/src/lib.rs']},
        greenRuns: [{id: 505, headSha: 'rust001', event: 'push'}],
        jobsByRun: {505: staticUnitOnlyJobs()},
      }),
    );

    expect(plan.skip).toBe(false);
    expect(plan.rust).toBe(true);
  });

  it('打 tag（quality 发版门，口径 A）、定时、手动触发与 full=true 永不跳过', async () => {
    const cases: Partial<CiInput>[] = [
      {event: 'push', gitRef: 'refs/tags/1.1.0', branch: '1.1.0'},
      {event: 'schedule', gitRef: 'refs/heads/main', branch: 'main'},
      {event: 'workflow_dispatch', gitRef: 'refs/heads/main', branch: 'main'},
      {event: 'push', gitRef: 'refs/heads/main', branch: 'main', full: 'true'},
    ];
    for (const overrides of cases) {
      const plan = await resolveCiPlan(
        baseInput(overrides),
        makeDeps({
          headSha: 'aaaa1111',
          headTree: 'tree-d943',
          commits: {aaaa1111: {tree: 'tree-d943'}},
          greenRuns: [{id: 101, headSha: 'aaaa1111', event: 'push'}],
          jobsByRun: {101: fullGreenJobs()},
        }),
      );
      expect(plan.skip).toBe(false);
      expect(plan.full).toBe(true);
      expect(plan.rust).toBe(true);
      expect(plan.e2e).toBe(true);
    }
  });

  it('API 失败或拿不到树哈希时安全回退为不跳过', async () => {
    const plan = await resolveCiPlan(
      baseInput({event: 'pull_request', gitRef: 'refs/pull/13/merge', prBaseSha: 'main0001'}),
      makeDeps({
        headSha: 'merge001',
        headTree: 'tree-d943',
        diffs: {main0001: ['src/App.tsx']},
        greenRuns: [{id: 101, headSha: 'feat001', event: 'push'}],
        jobsByRun: {101: null},
      }),
    );
    expect(plan.skip).toBe(false);
    expect(plan.e2e).toBe(true);
  });
});

describe('.github/workflows/ci.yml: 同树跳过输出与 5 个重 job 接线一致性', () => {
  it('changes 暴露 skip 输出，且全部 5 个重 job 均受 skip != true 守卫', () => {
    const workflow = parse(readFileSync('.github/workflows/ci.yml', 'utf8')) as {
      jobs: Record<string, {needs?: string; if?: string; outputs?: Record<string, string>}>;
    };
    expect(workflow.jobs.changes?.outputs?.skip).toBe('${{ steps.areas.outputs.skip }}');

    const heavyJobs = ['check', 'windows-check', 'rust', 'rust-macos', 'windows-print-chain'];
    for (const jobKey of heavyJobs) {
      const condition = workflow.jobs[jobKey]?.if ?? '';
      expect(condition, `${jobKey} 缺少 skip 守卫`).toContain(
        "needs.changes.outputs.skip != 'true'",
      );
    }
    for (const rustKey of ['rust', 'rust-macos', 'windows-print-chain']) {
      expect(workflow.jobs[rustKey]?.if ?? '').toContain("needs.changes.outputs.rust == 'true'");
    }
  });
});

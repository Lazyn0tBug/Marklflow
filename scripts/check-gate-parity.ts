/**
 * 门禁对账：本地与 CI 跑的是同一份门清单（`scripts/lanes.ts`）。
 *
 * 来由：CI-15（新加的门第一次跑才红）与 CI-16（本地跑的是子集）都出在"两处各写一份清单"。
 * 现在清单只有 `scripts/lanes.ts` 一份，这道门核对其余各处都指向它：
 *
 * 1. package.json 的 lane、分组与聚合脚本都交给 `scripts/run-lane.ts`，不在脚本里另写一份链；
 * 2. 清单里的每一步都是 package.json 里存在的脚本；
 * 3. 每个 `check:*` 脚本都在某条 lane 里，或明确列为按需（防止"写了门却没人跑"）；
 * 4. CI 在每条 lane 声明的每个平台上都调到了它，且 CI 只调 lane、不手抄门命令；
 * 5. 各工作流钉的 Rust 工具链与 rust-toolchain.toml 一致（CI-7）。
 *
 * 门的顺序不再单独钉死：顺序只写在清单里，执行器一步不落地跑完。
 */
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {AGGREGATES, GROUPS, LANES, ON_DEMAND} from './lanes';
import {ranDirectly} from './lib/paths';

const WORKFLOW = '.github/workflows/ci.yml';
const RUNNER = 'bun scripts/run-lane.ts';

/** CI 里允许出现的、带参数的准备命令（装浏览器）。 */
const SETUP_RUNS = new Set(['playwright']);

/** 这些命令只该出现在 lane 里，不该抄进工作流。 */
const INLINED_GATE_COMMANDS = [
  'cargo test',
  'cargo clippy',
  'cargo fmt',
  'playwright test',
  'vitest',
  'tsc --noEmit',
];

interface Job {
  key: string;
  platform: string;
  runs: string[];
}

/** runner 标签归到平台：ubuntu-24.04 → ubuntu，windows-2025 → windows，macos-15 → macos。 */
export function platformOf(runner: string): string {
  for (const platform of ['ubuntu', 'windows', 'macos'])
    if (runner.startsWith(platform)) return platform;
  return runner;
}

function parseJobs(source: string): Job[] {
  const jobs: Job[] = [];
  let current: Job | null = null;
  for (const line of source.split('\n')) {
    const jobKey = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (jobKey?.[1]) {
      current = {key: jobKey[1], platform: '', runs: []};
      jobs.push(current);
      continue;
    }
    if (!current) continue;
    const runner = /^ {4}runs-on:\s*(\S+)\s*$/.exec(line);
    if (runner?.[1]) {
      current.platform = platformOf(runner[1]);
      continue;
    }
    const run = /^ {6,}run:\s*(.+)$/.exec(line);
    if (run?.[1]) current.runs.push(run[1].trim());
  }
  return jobs;
}

function invokedScripts(command: string): {name: string; flags: string}[] {
  return [...command.matchAll(/bun run ((?:--[\w-]+ )*)([\w:.-]+)/g)].map((match) => ({
    name: match[2] ?? '',
    flags: match[1] ?? '',
  }));
}

export function auditGateParity(sources: {
  scripts: Record<string, string>;
  workflow: string;
  toolchainToml: string;
  toolchainWorkflows: {file: string; text: string}[];
}): string[] {
  const {scripts, workflow, toolchainToml, toolchainWorkflows} = sources;
  const problems: string[] = [];

  // 1. lane、分组与聚合都交给执行器。
  const entries: [string, string][] = [
    ...Object.keys(LANES).map((lane): [string, string] => [`lane:${lane}`, lane]),
    ...Object.keys(AGGREGATES).map((name): [string, string] => [name, name]),
    ['typecheck', 'typecheck'],
    ['format:check', 'format'],
    ['lint', 'lint'],
  ];
  for (const [script, target] of entries) {
    const expected = `${RUNNER} ${target}`;
    if (scripts[script] !== expected)
      problems.push(
        `${script} 应当是 "${expected}"，现在是 "${scripts[script] ?? '（不存在）'}"（清单只写在 scripts/lanes.ts）`,
      );
  }

  // 2. 清单里的每一步都存在。
  const listed = new Set<string>([
    ...Object.values(LANES).flatMap((lane) => lane.steps),
    ...Object.values(GROUPS).flat(),
  ]);
  for (const step of listed)
    if (!scripts[step]) problems.push(`清单里的步骤在 package.json 里不存在：${step}`);

  // 3. 没有落单的 check:* 脚本。
  const accounted = new Set<string>([...listed, ...Object.keys(AGGREGATES), ...ON_DEMAND]);
  for (const name of Object.keys(scripts))
    if (name.startsWith('check:') && !accounted.has(name))
      problems.push(`${name} 不在任何 lane 里：放进 scripts/lanes.ts 的某一组，或列进 ON_DEMAND`);

  // 4. CI 在声明的平台上调到每条 lane；CI 只调 lane。
  const jobs = parseJobs(workflow);
  for (const [lane, {platforms}] of Object.entries(LANES)) {
    for (const platform of platforms) {
      const covered = jobs.some(
        (job) =>
          job.platform === platform &&
          invokedScripts(job.runs.join('\n')).some((run) => run.name === `lane:${lane}`),
      );
      if (!covered)
        problems.push(
          `lane:${lane} 没有在 ${platform} 上被 CI 调到（CI 的门清单与 lane 清单不一致）`,
        );
    }
  }
  const laneScripts = new Set(Object.keys(LANES).map((lane) => `lane:${lane}`));
  for (const job of jobs) {
    for (const command of job.runs) {
      for (const invoked of invokedScripts(command)) {
        if (invoked.flags) {
          if (!SETUP_RUNS.has(invoked.name))
            problems.push(`${job.key} 里出现了带参数的非准备命令：bun run ${invoked.name}`);
          continue;
        }
        if (!laneScripts.has(invoked.name))
          problems.push(`${job.key} 里的门步骤不是 lane：bun run ${invoked.name}`);
      }
      for (const inlined of INLINED_GATE_COMMANDS)
        if (command.includes(inlined))
          problems.push(`${job.key} 里手抄了门命令 "${inlined}"（门只有 lane 这一处定义）`);
    }
  }

  // 5. 工具链钉版一致。
  const channel = /(?:^|\n)\s*channel\s*=\s*"([^"]+)"/.exec(toolchainToml)?.[1];
  if (!channel) problems.push('rust-toolchain.toml 里没有 channel，本地没有钉住的版本可对');
  for (const {file, text} of toolchainWorkflows) {
    const drifted = new Set<string>();
    for (const match of text.matchAll(/^\s*toolchain:\s*'?([\w.-]+)'?\s*$/gm)) {
      const declared = match[1] ?? '';
      if (channel && declared !== channel && !drifted.has(declared)) {
        drifted.add(declared);
        problems.push(
          `${file} 钉的工具链是 ${declared}，仓库钉的是 ${channel}：rustfmt 与 clippy 跟版本走，两边会分裂`,
        );
      }
    }
  }

  return problems;
}

if (ranDirectly(import.meta.url)) {
  const workflowFiles = readdirSync('.github/workflows', {withFileTypes: true})
    .filter((entry) => entry.isFile() && /\.ya?ml$/.test(entry.name))
    .map((entry) => ({
      file: entry.name,
      text: readFileSync(join('.github/workflows', entry.name), 'utf8'),
    }));
  const problems = auditGateParity({
    scripts: JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>,
    workflow: readFileSync(WORKFLOW, 'utf8'),
    toolchainToml: readFileSync('rust-toolchain.toml', 'utf8'),
    toolchainWorkflows: workflowFiles,
  });
  if (problems.length) {
    console.error('门禁对账：本地与 CI 的门不一致');
    for (const problem of problems) console.error(`  · ${problem}`);
    process.exitCode = 1;
  } else {
    const platforms = [...new Set(Object.values(LANES).flatMap((lane) => lane.platforms))].join(
      '/',
    );
    console.log(
      `门禁对账：${Object.keys(LANES).length} 条 lane，平台 ${platforms}，工具链一致（${workflowFiles.length} 个工作流）`,
    );
  }
}

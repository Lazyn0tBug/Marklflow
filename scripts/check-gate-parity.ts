/**
 * **本地与 CI 的门必须同一份** ✓ ⇒⇒ 差一处就红 ✓ ⇒⇒ 而不是靠文档记着 ✓。
 *
 * **为什么要有这道门** ✓：[故障档案](../docs/ci-incidents.md) 的 **CI-15**（新加的门，第一次跑才红 ✓）
 * 与 **CI-16**（本地跑的是子集，CI 跑的是整档 ✓）栽过同一个坑 ✓ ⇒⇒ 而根子是
 * **两处各写一份清单** ✓ ⇒⇒ 人保持一致 ⇒⇒ 人会漏 ✓。
 *
 * **这一道问的是"跑了哪些"** ✓：[工作流自身的检查](../docs/ci.md) 里那道（`check:workflow-gates` ✓）
 * 问的是**字面量**（action 钉没钉 SHA ✓、缓存关没关 ✓、`permissions` ✓）⇒⇒ 两道各问一半 ✓
 * ⇒⇒ **"CI 少跑了一个门"这件事，之前没有人问过** ✓ ⇒⇒ 现在有人问了 ✓。
 *
 * **清单只有一份** ✓：**lane 清单写在这份脚本里** ✓ ⇒⇒ 本地跑它 ✓、CI 跑它 ✓
 * ⇒⇒ 聚合器（`check:full` ✓）也由它核对 ✓ ⇒⇒ 三处一致由这道门保证 ✓。
 *
 * **五条规则** ✓：
 *
 * 1. **每个 lane 都在它该跑的那些平台上被 CI 调到** ✓ ⇒⇒ 某平台少一道 ⇒⇒ 这道门红 ✓。
 * 2. **CI 里每个门步骤都是某个 lane** ✓ ⇒⇒ 手抄的门命令（`cargo test` ✓、`playwright test` ✓）⇒⇒ 红 ✓。
 * 3. **聚合器恰好是那些 lane** ✓ ⇒⇒ 漏一个 lane ⇒⇒ 全面门就不是全面 ⇒⇒ 红 ✓。
 * 4. **快车道是全面门的子集** ✓ ⇒⇒ 快车道里不许出现全面门之外的东西 ✓ ⇒⇒ "子集冒充整档"被挡住 ✓。
 * 5. **工作流钉的工具链就是仓库钉的工具链** ✓ ⇒⇒ rustfmt 的排版与 clippy 的 lint
 *    集合跟着版本走 ✓ ⇒⇒ 两处各钉各的 ⇒⇒ "本地绿 CI 红"（CI-7 ✓）与三方排版分裂
 *    （2026-12-27 实测 ✓）都会回来 ✓ ⇒⇒ 一处事实（`rust-toolchain.toml` ✓）⇒⇒ 每个
 *    工作流的 `toolchain:` 声明都要等于它 ✓。
 *
 * **为什么平台这件事要写死** ✓：原生侧那三道（Linux ✓、macOS ✓、Windows ✓）跑的是同一道门 ✓
 * ⇒⇒ 只在开发机上验过的那一半 ⇒⇒ 交付平台上没人知道 ✓ ⇒⇒ 平台是清单的一部分 ✓
 * ⇒⇒ 少一个平台 ⇒⇒ 这道门红 ✓（CI-8 ✓、CI-10 ✓ 记的就是这件事 ✓）。
 */
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {ranDirectly} from './lib/paths';

/** **CI 的工作流** ✓ ⇒⇒ 门的那一份清单在这里 ✓。 */
const WORKFLOW = '.github/workflows/ci.yml';

/**
 * **lane 清单** ✓：**一条 lane 是一组门** ✓ ⇒⇒ 同一组门在每个平台上跑的是**同一道** ✓。
 *
 * **平台这一维是写死的** ✓：不是"CI 上有就行" ✓ ⇒⇒ 是"该跑它的平台都得跑" ✓。
 *
 * **两条 lane 的平台是窄的** ✓ ⇒⇒ 那是它们**天生如此** ✓ ⇒⇒ 不是"漏了" ✓：
 *
 * - `lane:build` 只在 ubuntu 上 ✓ ⇒⇒ 因为**发布产物**只有那条路上有 ✓
 *   （tag 才发 ✓ ⇒⇒ 别的平台上没有产物可发 ✓ ⇒⇒ 建了也没地方去 ✓）。
 * - `lane:windows` 只在 windows 上 ✓ ⇒⇒ 它交叉编译的是 **Windows 专属那半边** ✓
 *   ⇒⇒ 在别的平台上它要么跳过、要么要额外装 1GB 的目标树 ✓ ⇒⇒
 *   **它是 Windows 那条 job 唯一的编译证据** ✓ ⇒⇒ 只能在 Windows 上跑 ✓
 *   （见 `scripts/check-windows-com.ts` 的说明 ✓）。
 */
const LANES = [
  {name: 'lane:static', platforms: ['ubuntu', 'windows']},
  {name: 'lane:unit', platforms: ['ubuntu', 'windows']},
  {name: 'lane:build', platforms: ['ubuntu']},
  {name: 'lane:e2e', platforms: ['ubuntu', 'windows']},
  {name: 'lane:native', platforms: ['ubuntu', 'macos', 'windows']},
  {name: 'lane:windows', platforms: ['windows']},
] as const;

/** **全面门** ✓：**本地跑的那一道** ✓ ⇒⇒ 它的节点就是那些 lane ✓。 */
const AGGREGATOR = 'check:full';

/**
 * **快车道** ✓：**编辑期跑的那一道** ✓ ⇒⇒ 它必须是全面门的**子集** ✓
 * ⇒⇒ 否则"子集冒充整档"这件事又回来了 ✓。
 */
const FAST_LANES = ['check', 'check:sync'] as const;

/** **CI 里允许出现的非门命令** ✓：**段 1 构建准备**那一类 ✓ ⇒⇒ 它们不是门 ✓ ⇒⇒ 不参与对账 ✓。 */
const SETUP_RUNS = new Set(['playwright']);

/** **手抄的门命令** ✓：它们**不该**出现在工作流里 ✓ ⇒⇒ 出现就是漂移 ✓。 */
const INLINED_GATE_COMMANDS = [
  'cargo test',
  'cargo clippy',
  'cargo fmt',
  'playwright test',
  'vitest',
  'tsc --noEmit',
];

/** **runner 标签 ⇒ 平台** ✓。 */
const PLATFORM_BY_RUNNER: Record<string, string> = {
  'ubuntu-24.04': 'ubuntu',
  'macos-latest': 'macos',
  'windows-latest': 'windows',
};

interface Job {
  key: string;
  platform: string;
  runs: string[];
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
      current.platform = PLATFORM_BY_RUNNER[runner[1]] ?? runner[1];
      continue;
    }
    const run = /^ {6,}run:\s*(.+)$/.exec(line);
    if (run?.[1]) current.runs.push(run[1].trim());
  }
  return jobs;
}

/** **一条命令里 `bun run` 的那些脚本名** ✓ ⇒⇒ 带参数的（`bun run --bun playwright` ✓）也认得 ✓。 */
function invokedScripts(command: string): {name: string; flags: string}[] {
  return [...command.matchAll(/bun run ((?:--[\w-]+ )*)([\w:.-]+)/g)].map((match) => ({
    name: match[2] ?? '',
    flags: match[1] ?? '',
  }));
}

const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
const workflow = readFileSync(WORKFLOW, 'utf8');
/** **钉住的版本** ✓：仓库根那份是唯一事实 ✓（`check-toolchain.ts` 同读一份 ✓）。 */
const toolchainToml = readFileSync('rust-toolchain.toml', 'utf8');
/**
 * **全部工作流** ✓：**枚举目录** ✓ 不是硬编码清单 ✓ ⇒⇒ 新增的工作流自动入对 ✓
 * ⇒⇒ 漏列一个文件的那类漂移不存在 ✓。
 */
const toolchainWorkflows = readdirSync('.github/workflows', {withFileTypes: true})
  .filter((entry) => entry.isFile() && /\.ya?ml$/.test(entry.name))
  .map((entry) => ({
    file: entry.name,
    text: readFileSync(join('.github/workflows', entry.name), 'utf8'),
  }));

/**
 * **对账那一下** ✓ ⇒⇒ 返回不一致的地方 ✓ ⇒⇒ 空数组 = 一致 ✓。
 *
 * **为什么做成一个函数** ✓：这条门**自己也要被证** ✓ ⇒⇒
 * "它该红的时候红不红"要有用例钉住 ✓ ⇒⇒ 那就要能喂它假的清单 ✓
 * ⇒⇒ 见 `tests/unit/gate-parity.test.ts` ✓。
 */
export function auditGateParity(sources: {
  scripts: Record<string, string>;
  workflow: string;
  toolchainToml: string;
  toolchainWorkflows: {file: string; text: string}[];
}): string[] {
  const {
    scripts: scriptTable,
    workflow: workflowSource,
    toolchainToml: pinnedToml,
    toolchainWorkflows: workflowFiles,
  } = sources;
  const jobs = parseJobs(workflowSource);
  const problems: string[] = [];

  // **规则 3** ⇒⇒ 聚合器恰好是那些 lane ✓。
  const aggregatorRuns = invokedScripts(scriptTable[AGGREGATOR] ?? '').map((run) => run.name);
  const laneNames = LANES.map((lane) => lane.name);
  if (aggregatorRuns.join(',') !== laneNames.join(',')) {
    problems.push(
      `${AGGREGATOR} 的节点与 lane 清单不一致：\n  聚合器：${aggregatorRuns.join(', ') || '（空）'}\n  清单：  ${laneNames.join(', ')}`,
    );
  }

  // **规则 1** ⇒⇒ 每个 lane 在它该跑的那些平台上都被 CI 调到 ✓。
  for (const lane of LANES) {
    for (const platform of lane.platforms) {
      const covered = jobs.some(
        (job) =>
          job.platform === platform &&
          invokedScripts(job.runs.join('\n')).some((run) => run.name === lane.name),
      );
      if (!covered) {
        problems.push(
          `${lane.name} 没有在 ${platform} 上被 CI 调到（CI 的门清单与 lane 清单不一致）`,
        );
      }
    }
  }

  // **规则 2** ⇒⇒ CI 里每个门步骤都是某个 lane ✓ ⇒⇒ 手抄的门命令也要红 ✓。
  const laneSet = new Set<string>(laneNames);
  for (const job of jobs) {
    for (const command of job.runs) {
      for (const invoked of invokedScripts(command)) {
        if (invoked.flags) {
          // **带参数的那一条是段 1 的准备** ✓ ⇒⇒ 只认白名单里的那几个 ✓。
          if (!SETUP_RUNS.has(invoked.name)) {
            problems.push(`${job.key} 里出现了带参数的非准备命令：bun run ${invoked.name}`);
          }
          continue;
        }
        if (!laneSet.has(invoked.name)) {
          problems.push(`${job.key} 里的门步骤不是 lane：bun run ${invoked.name}`);
        }
      }
      for (const inlined of INLINED_GATE_COMMANDS) {
        if (command.includes(inlined)) {
          problems.push(`${job.key} 里手抄了门命令 "${inlined}"（门只有 lane 这一处定义）`);
        }
      }
    }
  }

  // **规则 4** ⇒⇒ 快车道是全面门的子集 ✓。
  const comprehensive = new Set<string>(laneNames);
  for (const lane of LANES) {
    for (const invoked of invokedScripts(scriptTable[lane.name] ?? ''))
      comprehensive.add(invoked.name);
  }
  for (const fast of FAST_LANES) {
    for (const invoked of invokedScripts(scriptTable[fast] ?? '')) {
      if (!comprehensive.has(invoked.name)) {
        problems.push(`${fast} 里有全面门之外的东西：bun run ${invoked.name}`);
      }
    }
  }

  // **规则 5** ⇒⇒ 工作流钉的工具链就是仓库钉的工具链 ✓。
  const channel = /(?:^|\n)\s*channel\s*=\s*"([^"]+)"/.exec(pinnedToml)?.[1];
  if (!channel) {
    problems.push('rust-toolchain.toml 里没有 channel ⇒⇒ 本地没有钉住的版本可对');
  }
  for (const {file, text} of workflowFiles) {
    // **同文件同版本的重复声明只报一次** ✓：三道 rust job 各写一条 ✓
    // ⇒⇒ 每条都是漂移点 ✓ 但同一句话念三遍是噪音 ✓。
    const drifted = new Set<string>();
    for (const match of text.matchAll(/^\s*toolchain:\s*'?([\w.-]+)'?\s*$/gm)) {
      const declared = match[1] ?? '';
      if (channel && declared !== channel && !drifted.has(declared)) {
        drifted.add(declared);
        problems.push(
          `${file} 钉的工具链是 ${declared}，仓库钉的是 ${channel} ⇒⇒ ` +
            'rustfmt 的排版与 clippy 的 lint 跟版本走 ⇒⇒ 两边各排各的必分裂',
        );
      }
    }
  }

  // **每个 lane 都要真的存在** ✓。
  for (const lane of LANES) {
    if (!scriptTable[lane.name]) problems.push(`lane 不存在：${lane.name}`);
  }

  return problems;
}

/**
 * **被直接执行才跑** ✓ ⇒⇒ 单测 import 它时不会顺手把仓库的门跑一遍 ✓。
 *
 * **为什么不用 `import.meta.main`** ⇒⇒ 那是 Bun 的写法 ⇒⇒ 单测跑在 node 上 ⇒⇒⇒④
 * ⇒⇒ **而这个脚本两边都要能跑** ⇒⇒⇒④ ⇒⇒ 用仓库里其余脚本同一个判法 ✓
 */
if (ranDirectly(import.meta.url)) {
  const problems = auditGateParity({scripts, workflow, toolchainToml, toolchainWorkflows});
  if (problems.length) {
    console.error('门禁对账：本地与 CI 的门不一致');
    for (const problem of problems) console.error(`  · ${problem}`);
    process.exitCode = 1;
  } else {
    console.log(
      `门禁对账：${LANES.length} 条 lane ✓；聚合器 ${AGGREGATOR} ✓；平台覆盖 ${[...new Set(LANES.flatMap((lane) => lane.platforms))].join('/')} ✓；工具链钉版一致（${toolchainWorkflows.length} 个工作流） ✓`,
    );
  }
}

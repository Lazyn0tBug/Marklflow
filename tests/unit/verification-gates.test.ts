// @vitest-environment node
import {expect, it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {AGGREGATES, FORMAT, LANES, LINT, NATIVE, TYPECHECK} from '../../scripts/lanes';

/**
 * 各档跑哪些门：清单在 scripts/lanes.ts，这里核清单的形状（格式单列、原生两种形状、
 * 收口档的顺序），以及 CI、分支保护与它一致。lint 组里各道门的先后不再逐个钉死，
 * 漏门由对账门（check:gate-parity）的"每个 check:* 都要在某条 lane 里"挡住。
 */
const scripts = JSON.parse(await readFile('package.json', 'utf8')).scripts as Record<
  string,
  string
>;

/** CI 工作流（门在 CI 上的那份清单）。 */
const workflow = await readFile('.github/workflows/ci.yml', 'utf8');

/**
 * **分支保护的定义** ✓：仓库里这一份 = GitHub 上那一条 ✓ ⇒⇒ 改它就改那里 ✓。
 *
 * **为什么它在仓库里** ✓：GitHub 侧那份改了没人看得见 ⇒⇒ 而"必需检查的名字"与
 * **job 的显示名**是一一对应的 ⇒⇒ 改了 job 名而没改这里 ⇒⇒ GitHub **静默不匹配**
 * ⇒⇒ 门形同虚设 ⇒⇒ 那要有人盯着 ⇒⇒ 就是下面那两条测试 ✓。
 */
const ruleset = JSON.parse(await readFile('.github/ruleset.json', 'utf8')) as {
  name: string;
  target: string;
  enforcement: string;
  bypass_actors: unknown[];
  conditions: {ref_name: {include: string[]; exclude: string[]}};
  rules: {type: string; parameters: {required_status_checks: {context: string}[]}}[];
};

/** 工作流里跑的那些 `bun run …` ✓。 */
function workflowRuns(): string[] {
  return [...workflow.matchAll(/run:\s*(bun run[^\n]*)/g)].map((match) => match[1] ?? '');
}

it('runs the format check as a step of the everyday tier, before lint', () => {
  // 格式检查是独立的步骤，不是 lint 的子项："跑了 lint"不等于"格式过了"。
  const order = [...LANES.static.steps];
  for (const step of FORMAT) expect(order).toContain(step);
  expect(order.indexOf('format:check:ts')).toBeLessThan(order.indexOf('check:source'));
  for (const step of FORMAT) expect(LINT).not.toContain(step);
});

it('keeps every step of the everyday tier in the tier the doc names', () => {
  expect(AGGREGATES.check).toEqual(['static', 'unit', 'build']);
  expect(LANES.unit.steps).toEqual(['test:unit']);
  expect(LANES.build.steps).toEqual(['build']);
  expect(LANES.e2e.steps).toEqual(['test:e2e']);
  for (const step of TYPECHECK) expect(LANES.static.steps).toContain(step);
  expect(LANES.static.steps).toContain('check:engine-package');
});

it('ends the lint group with oxlint at zero warnings', () => {
  expect(LINT.at(-1)).toBe('lint:oxlint');
  expect(scripts['lint:oxlint'] ?? '').toContain('oxlint --deny-warnings');
});

it('keeps the closing tier in the order the dependencies require', () => {
  // 端到端跑的是生产构建，必须排在构建之后，否则测的是上一版代码（CI-2）；
  // 同时把最贵易碎的 e2e 垫后，让便宜且确定的 native/windows 先跑。
  expect(AGGREGATES['check:full']).toEqual(['static', 'unit', 'build', 'native', 'windows', 'e2e']);
  expect(AGGREGATES['check:rust']).toEqual(['native', 'windows']);
});

it('runs the same everyday nodes in CI as the everyday tier runs locally', () => {
  // **本地整道跑 ≠ CI 整道跑** ⇒⇒ 两边漏的节点不一样 ⇒⇒ 谁都不查 ⇒⇒
  // 所以这里把两边的节点清单钉在一起 ✓（CI 少一个节点 ⇒⇒ 这条测试红 ⇒⇒ 补上）。
  const runs = workflowRuns();
  for (const lane of ['lane:static', 'lane:unit', 'lane:e2e', 'lane:native', 'lane:windows']) {
    expect(runs.some((command) => command.includes(`bun run ${lane}`))).toBe(true);
  }
  // **CI 里没有手抄的门** ✓ ⇒⇒ 清单只有一份 ✓ ⇒⇒ 这一条由对账那道门守着 ✓
  // （`scripts/check-gate-parity.ts` ✓ ⇒⇒ 它自己也有用例钉着 ✓）。
  expect(runs.some((command) => command.includes('cargo test'))).toBe(false);
  expect(runs.some((command) => command.includes('playwright test'))).toBe(false);
});

it('runs both feature shapes and the Rust format check in the native tier', () => {
  // 默认关闭的 feature 也要有人编，否则会悄悄腐烂；原生 job 只跑这条 lane，排版也得在里面。
  expect(NATIVE).toContain('check:toolchain');
  expect(NATIVE).toContain('check:frozen-inputs');
  expect(NATIVE).toContain('format:check:rust');
  expect(scripts['test:rust:all-features'] ?? '').toContain(
    'cargo test --manifest-path src-tauri/Cargo.toml --locked --all-features',
  );
  expect(scripts['clippy:rust:all-features'] ?? '').toContain(
    'cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets --all-features -- -D warnings',
  );
  for (const step of [
    'test:rust',
    'test:rust:all-features',
    'clippy:rust',
    'clippy:rust:all-features',
  ])
    expect(NATIVE).toContain(step);
  expect(workflow).toContain('bun run lane:native');
});

it('formats and checks the same set on both sides of the language line', () => {
  // 写的那一套与查的那一套一样：format 改 TS、箭头与 Rust，format:check 查同样三项。
  expect(scripts['format'] ?? '').toContain('format:ts');
  expect(scripts['format'] ?? '').toContain('format:arrows');
  expect(scripts['format'] ?? '').toContain('format:rust');
  expect(FORMAT).toEqual(['format:check:ts', 'format:check:arrows', 'format:check:rust']);
  expect(scripts['format:check:rust'] ?? '').toContain('cargo fmt --check');
  expect(scripts['format:rust'] ?? '').toContain('cargo fmt');
});

it('pins the same Rust toolchain locally and in CI', async () => {
  // **本地闸门必须和 CI 的闸门是同一个** ✓ ⇒⇒ 同一个工具链版本 ✓ ⇒⇒
  // 改一处就要改另一处 ✓（这条测试就是那个"改一处"的提醒 ✓）。
  const pinned = /channel\s*=\s*"([^"]+)"/.exec(await readFile('rust-toolchain.toml', 'utf8'))?.[1];
  expect(pinned).toBeTruthy();
  expect(workflow).toContain(`toolchain: '${pinned}'`);
});

/**
 * 工作流里的 job **显示名** ✓ ⇒⇒ 那就是 GitHub 上 check 的名字 ✓。
 *
 * **它就是必需检查要写的那几个字** ✓ ⇒⇒ 改显示名 ⇒⇒ 必需检查对不上 ⇒⇒
 * GitHub **静默不匹配** ⇒⇒ 门形同虚设 ⇒⇒ 所以下面把两边钉在一起 ✓。
 */
function jobNames(text: string): string[] {
  return [...text.matchAll(/^ {2}[A-Za-z0-9_-]+:\n {4}name: (.+)$/gm)].map(
    (match) => match[1]?.trim() ?? '',
  );
}

it('requires exactly the jobs the workflows run', () => {
  // **必需检查 = 工作流里的 job 全部** ✓ ⇒⇒ 少一个 ⇒⇒ 那条 job 可以被跳过 ✓
  // ⇒⇒ 多一个 ⇒⇒ GitHub 找不到那个名字 ⇒⇒ **永远合不进去** ✓ ⇒⇒ 两头都要挡住 ✓。
  const required = (ruleset.rules[0]?.parameters.required_status_checks ?? []).map(
    (check) => check.context,
  );
  const jobs = jobNames(workflow);
  expect(required.sort()).toEqual(jobs.sort());
});

it('keeps the ruleset on main with nobody able to bypass it', () => {
  // **它只保护落地的那条分支** ✓ ⇒⇒ 工作分支要的是直接 push ⇒⇒ 放进去会把那条路堵死 ✓。
  expect(ruleset.conditions.ref_name.include).toEqual(['refs/heads/main']);
  // **没有人能绕过** ✓ ⇒⇒ 含管理员 ✓ ⇒⇒ 否则"必需检查"就能被跳过 ⇒⇒
  // 那正是 CI-15 记的"一条会被跳过的门比没有门更糟"⇒⇒ **要放开就改这里** ✓ ⇒⇒
  // 改的时候记得把理由写进来 ✓（文档在 [docs/ci.md](../../../docs/ci.md) ✓）。
  expect(ruleset.bypass_actors).toEqual([]);
  expect(ruleset.enforcement).toBe('active');
});

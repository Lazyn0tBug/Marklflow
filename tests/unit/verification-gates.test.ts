// @vitest-environment node
import {expect, it} from 'vitest';
import {readFile} from 'node:fs/promises';

/**
 * **流程节点的清单** ✓：**每一档跑哪些门，写在脚本里** ✓ ⇒⇒ 清单就是那几条命令 ✓。
 *
 * **为什么要有这条测试** ✓：档是"整道跑"的单位 ✓ ⇒⇒ 漏一个节点 ⇒⇒ 那一档就不完整 ✓
 * ⇒⇒ 而"不完整"没人看得出来 ✓ ⇒⇒ 除非有一条东西盯着它 ✓ ⇒⇒ 就是这条 ✓。
 *
 * **格式检查必须是节点** ✓ ⇒⇒ **不是 lint 里的一个子项** ✓ ⇒⇒ "我跑了 lint"不等于"格式过了" ✓
 * ⇒⇒ 少一个节点 ⇒⇒ 那一档就不完整 ✓ ⇒⇒ 所以它单列 ✓。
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

/** 一条命令里提到的那些脚本名 ✓。 */
function steps(command: string): string[] {
  return [...command.matchAll(/bun run ([\w:.-]+)/g)].map((match) => match[1] ?? '');
}

/** 工作流里跑的那些 `bun run …` ✓。 */
function workflowRuns(): string[] {
  return [...workflow.matchAll(/run:\s*(bun run[^\n]*)/g)].map((match) => match[1] ?? '');
}

it('runs the format check as a step of the everyday tier', () => {
  // **日常档含格式检查** ✓ ⇒⇒ 那一档整道跑 ⇒⇒ 格式一定被查过 ✓。
  // **它在 lane:static 里** ✓ ⇒⇒ 日常档的第一条 lane 就是那一组 ✓。
  expect(steps(scripts['check'] ?? '')).toContain('lane:static');
  const order = steps(scripts['lane:static'] ?? '');
  expect(order).toContain('format:check');
  // **它在 lint 之前** ✓ ⇒⇒ 排版不对时**先看见它** ✓ ⇒⇒ 不用等后面几道才发现 ✓。
  expect(order.indexOf('format:check')).toBeLessThan(order.indexOf('lint'));
});

it('keeps the format check out of lint so the two are separate steps', () => {
  // **lint 不含它** ✓ ⇒⇒ "跑了 lint"不等于"格式过了" ✓ ⇒⇒ 少一个节点那一档就不完整 ✓。
  expect(steps(scripts['lint'] ?? '')).not.toContain('format:check');
});

it('keeps every step of the everyday tier in the tier the doc names', () => {
  // **日常档的节点清单** ✓ ⇒⇒ 文档里写的那几个一字不差 ✓ ⇒⇒ 文档与脚本不会各说各话 ✓。
  expect(steps(scripts['check'] ?? '')).toEqual(['lane:static', 'lane:unit', 'lane:build']);
  // **每条 lane 的节点** ✓ ⇒⇒ 清单只有一份 ✓ ⇒⇒ 少一个节点那条 lane 就不完整 ✓。
  expect(steps(scripts['lane:static'] ?? '')).toEqual([
    'typecheck',
    'check:engine-package',
    'format:check',
    'lint',
  ]);
  expect(steps(scripts['lane:unit'] ?? '')).toEqual(['test:unit']);
  expect(steps(scripts['lane:build'] ?? '')).toEqual(['build']);
  expect(steps(scripts['lane:e2e'] ?? '')).toEqual(['test:e2e']);
});

it('keeps the native and closing tiers on top of the everyday one', () => {
  // **原生档** ✓ ⇒⇒ Rust 那两道的命令在 lane:native 里 ✓ ⇒⇒ 日常档之外再加它 ✓。
  const native = scripts['lane:native'] ?? '';
  expect(native).toContain('cargo test');
  expect(native).toContain('cargo clippy');
  // **冻结输入门在原生档里** ✓：被测内容＝提交内容 ✓（CI-28 ✓）⇒⇒ 少了它
  // ⇒⇒ "本机磁盘上的锁被改对、提交里是旧锁"这件事没人拦 ✓（docs/ci.md §5.3 ✓）。
  expect(native).toContain('check:frozen-inputs');
  // **Windows 专属那半边是另一条 lane** ✓ ⇒⇒ 本地那一档把两条都加上 ✓。
  expect(steps(scripts['check:rust'] ?? '')).toEqual(['lane:native', 'lane:windows']);
  // **收口档** ✓ ⇒⇒ 每一条 lane 都在里面 ✓ ⇒⇒ 每一档都是整道的 ✓。
  const closing = steps(scripts['check:full'] ?? '');
  for (const lane of [
    'lane:static',
    'lane:unit',
    'lane:build',
    'lane:e2e',
    'lane:native',
    'lane:windows',
  ]) {
    expect(closing).toContain(lane);
  }
});

it('pins the nodes of the lint chain so the tier cannot lose one silently', () => {
  // **段 0：节点清单要有一份事实来源** ✓ ⇒⇒ 差一处就红 ✓ ⇒⇒ 而不是靠文档记着 ✓
  // （[CI 脚本的分段模型](../../docs/development/ci-script-model.md) §3 段 0 ✓）。
  // **这条链以前只写在文档里** ✓ ⇒⇒ 少一个节点没人知道 ⇒⇒ 下面这行把它钉住 ✓。
  expect(steps(scripts['lint'] ?? '')).toEqual([
    'check:source',
    'check:contracts',
    'check:notify-surface',
    'check:native-failures',
    'check:sync-model',
    'check:boundaries',
    'check:character-operations',
    'check:native',
    'check:commands',
    'check:vocabulary',
    'check:export-artifacts',
    'check:palette',
    'check:buttons',
    'check:version',
    'check:css-knowledge',
    'check:layout-readings',
    'check:e2e-editor',
    'check:probe-ratchet',
    'check:empty-arrows',
    'check:arrow-style',
    'check:workflow-gates',
    'check:gate-parity',
  ]);
  // **oxlint 是链的最后一环** ✓ ⇒⇒ 它不是 `bun run` ⇒⇒ 上面那条抓不到它 ⇒⇒ 单独钉 ✓。
  expect(scripts['lint'] ?? '').toContain('oxlint --deny-warnings');
});

it('keeps the closing tier in the order the dependencies require', () => {
  // **收口档的顺序不是随意的** ✓ ⇒⇒ 静态 → 单元 → 构建 → 端到端 → 原生 ✓ ⇒⇒
  // 端到端跑的是**生产构建** ⇒⇒ 所以它必须在构建之后 ✓ ⇒⇒
  // 换了顺序 ⇒⇒ 端到端测的就是上一版代码 ⇒⇒ 钉住 ✓（见 CI-2 ✓）。
  expect(steps(scripts['check:full'] ?? '')).toEqual([
    'lane:static',
    'lane:unit',
    'lane:build',
    'lane:e2e',
    'lane:native',
    'lane:windows',
  ]);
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

it('has a Rust job that covers both feature shapes', () => {
  // **默认关闭的 feature 必须有人编** ✓ ⇒⇒ 没人编的 feature 会静悄悄腐烂 ✓ ⇒⇒
  // 两种形状各跑一遍 lint 与测试 ✓ ⇒⇒ **命令写在 lane 里** ✓ ⇒⇒ CI 调的是那条 lane ✓。
  expect(scripts['lane:native'] ?? '').toContain('format:check:rust');
  expect(scripts['lane:native'] ?? '').toContain(
    'cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets --all-features -- -D warnings',
  );
  expect(scripts['lane:native'] ?? '').toContain(
    'cargo test --manifest-path src-tauri/Cargo.toml --locked --all-features',
  );
  expect(workflow).toContain('bun run lane:native');
});

it('keeps the native tier on the same gates CI runs', () => {
  // **本地那一档与 CI 必须是同一道门** ✓ ⇒⇒ 工具链、格式、两种 feature 形状 ✓。
  const native = scripts['lane:native'] ?? '';
  expect(native).toContain('check:toolchain');
  expect(native).toContain('format:check:rust');
  expect(native).toContain('--all-features');
});

it('formats and checks the same set on both sides of the language line', () => {
  // **"格式"这一项此前只有 TS 那一半** ✓ ⇒⇒ `format` 只跑 oxfmt ✓ ⇒⇒
  // Rust 的排版藏在 `check:rust` 里 ✓ ⇒⇒⇒⇒ **日常档够不到它** ✓ ⇒⇒
  // ⇒⇒ 那是"子集冒充整档"（CI-27 那一族 ✓）⇒⇒ ⇒④
  //
  // **写的那一套与查的那一套必须一样** ✓ ⇒⇒ 否则"格式过了"又是一句各说各话 ✓ ⇒⇒⇒④
  // **命令只写一处** ✓ ⇒⇒ `format:check:rust` 是那份事实 ✓ ⇒⇒
  // **日常档与原生档都调它** ✓ ⇒⇒⇒⇒ 日常档（`lane:static` 经 `format:check` ✓）
  // 与 CI 的三个原生 job（经 `lane:native` ✓）⇒⇒ 两边都在查 ✓ ⇒⇒⇒④
  expect(scripts['format'] ?? '').toContain('format:rust');
  expect(scripts['format:check'] ?? '').toContain('format:check:rust');
  expect(scripts['format:check:rust'] ?? '').toContain('cargo fmt --check');
  expect(scripts['format:rust'] ?? '').toContain('cargo fmt');
  // **原生档自己也要查排版** ✓ ⇒⇒ CI 的三个原生 job 只跑它 ✓ ⇒⇒
  // ⇒⇒ 少了这一条，CI 就不再查 Rust 的排版了 ✓ ⇒⇒⇒④
  expect(scripts['lane:native'] ?? '').toContain('format:check:rust');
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

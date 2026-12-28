// @vitest-environment node
import {expect, it} from 'vitest';
import {readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {auditGateParity} from '../../scripts/check-gate-parity';

/**
 * **门禁对账那一条** ✓ ⇒⇒ **它自己也要被证** ✓。
 *
 * **为什么要给它写用例** ✓：[故障档案](../../../docs/ci-incidents.md) 的 **CI-16**
 * 栽的就是"本地跑的是子集" ✓ ⇒⇒ 而这一条门**就是防那个的** ✓
 * ⇒⇒ **它自己要是恒绿的，它就什么都不防** ✓ ⇒⇒ 它该红的时候必须红 ✓
 * ⇒⇒ 那要有用例钉住 ✓ ⇒⇒ **负向用例比正向的更要紧** ✓。
 *
 * **正例** ✓：仓库当前状态是齐的 ✓。
 * 负例：CI 少调一条 lane、CI 手抄一道门、lane 或聚合器另写一份链、门不在任何 lane 里、
 * 清单里的步骤没有脚本、工作流钉错工具链、钉版文件缺 channel。
 */
const scripts = JSON.parse(await readFile('package.json', 'utf8')).scripts as Record<
  string,
  string
>;
const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
const toolchainToml = await readFile('rust-toolchain.toml', 'utf8');
const toolchainWorkflows = await Promise.all(
  (await readdir('.github/workflows', {withFileTypes: true}))
    .filter((entry) => entry.isFile() && /\.ya?ml$/.test(entry.name))
    .map(async (entry) => ({
      file: entry.name,
      text: await readFile(join('.github/workflows', entry.name), 'utf8'),
    })),
);

it('the local gates and the CI gates are the same list right now', () => {
  expect(auditGateParity({scripts, workflow, toolchainToml, toolchainWorkflows})).toEqual([]);
});

it('a CI job that stops running a lane is caught', () => {
  // **CI 少调一条 lane** ✓ ⇒⇒ 那个平台上那道门就没人跑了 ✓ ⇒⇒ 必红 ✓。
  const drifted = workflow.replaceAll('run: bun run lane:e2e', 'run: bun run test:e2e');
  expect(drifted).not.toBe(workflow);
  const problems = auditGateParity({
    scripts,
    workflow: drifted,
    toolchainToml,
    toolchainWorkflows,
  });
  expect(problems.join('\n')).toContain('lane:e2e 没有在');
});

it('a gate command written by hand into the workflow is caught', () => {
  // **手抄一道门** ✓ ⇒⇒ 清单就有两份了 ✓ ⇒⇒ 必红 ✓。
  const drifted = workflow.replaceAll(
    'run: bun run lane:native',
    'run: cargo clippy --locked --all-targets -- -D warnings',
  );
  expect(drifted).not.toBe(workflow);
  const problems = auditGateParity({
    scripts,
    workflow: drifted,
    toolchainToml,
    toolchainWorkflows,
  });
  expect(problems.join('\n')).toContain('手抄了门命令');
});

it('an aggregator written as its own chain is caught', () => {
  const drifted = {...scripts, 'check:full': 'bun run lane:static && bun run lane:unit'};
  const problems = auditGateParity({scripts: drifted, workflow, toolchainToml, toolchainWorkflows});
  expect(problems.join('\n')).toContain('check:full 应当是 "bun scripts/run-lane.ts check:full"');
});

it('a lane written as its own chain is caught', () => {
  const drifted = {...scripts, 'lane:static': 'bun run typecheck && bun run lint'};
  const problems = auditGateParity({scripts: drifted, workflow, toolchainToml, toolchainWorkflows});
  expect(problems.join('\n')).toContain('lane:static 应当是');
});

it('a gate that no lane runs is caught', () => {
  const drifted = {...scripts, 'check:new-gate': 'bun scripts/check-new-gate.ts'};
  const problems = auditGateParity({scripts: drifted, workflow, toolchainToml, toolchainWorkflows});
  expect(problems.join('\n')).toContain('check:new-gate 不在任何 lane 里');
});

it('a listed step without a script is caught', () => {
  const {['check:palette']: _dropped, ...drifted} = scripts;
  const problems = auditGateParity({scripts: drifted, workflow, toolchainToml, toolchainWorkflows});
  expect(problems.join('\n')).toContain('清单里的步骤在 package.json 里不存在：check:palette');
});

it('a workflow that pins a different toolchain is caught', () => {
  // **工作流钉错版本** ✓ ⇒⇒ rustfmt 的排版与 clippy 的 lint 跟版本走 ✓ ⇒⇒ 必红 ✓。
  const driftedFiles = toolchainWorkflows.map((entry) => ({
    ...entry,
    text: entry.text.replace(/toolchain:\s*'[\w.-]+'/, "toolchain: '1.89.0'"),
  }));
  expect(driftedFiles.some((entry, index) => entry.text !== toolchainWorkflows[index]?.text)).toBe(
    true,
  );
  const problems = auditGateParity({
    scripts,
    workflow,
    toolchainToml,
    toolchainWorkflows: driftedFiles,
  });
  expect(problems.join('\n')).toContain('钉的工具链是 1.89.0');
});

it('a toolchain file without a channel is caught', () => {
  // **钉版文件缺 channel** ✓ ⇒⇒ 本地就没有"钉住的版本"这个事实了 ✓ ⇒⇒ 必红 ✓。
  const drifted = toolchainToml.replace(/^\s*channel\s*=\s*"[^"]+"\s*\n/m, '');
  expect(drifted).not.toBe(toolchainToml);
  const problems = auditGateParity({
    scripts,
    workflow,
    toolchainToml: drifted,
    toolchainWorkflows,
  });
  expect(problems.join('\n')).toContain('没有 channel');
});

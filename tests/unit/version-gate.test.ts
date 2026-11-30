// @vitest-environment node
import {expect, it} from 'vitest';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {
  checkVersion,
  changelogSectionMissing,
  msiVersionProblem,
} from '../../scripts/check-version';

/**
 * **这条门必须会红** ✓ ⇒ ⇒ 一个恒绿的门比没有门更糟 ✓（[故障档案](../../docs/ci-incidents.md)
 * 的元规则 1 ✓）⇒ ⇒ 所以这里**造出不一致的状态**并断言它红 ✓。
 */

/** 造一份仓库：几处版本、CHANGELOG ✓。 */
function makeRepo(options: {
  version?: string;
  cargoVersion?: string;
  confVersion?: string;
  lockVersion?: string;
  changelog?: string;
  native?: boolean;
}): string {
  const root = mkdtempSync(join(tmpdir(), 'version-gate-'));
  const version = options.version ?? '0.9.9';
  writeFileSync(join(root, 'package.json'), JSON.stringify({name: 'x', version}));
  writeFileSync(
    join(root, 'CHANGELOG.md'),
    options.changelog ?? `# Changelog\n\n## [${version}] - 2026-11-30\n\n- 有一条记录\n`,
  );
  if (options.native !== false) {
    mkdirSync(join(root, 'src-tauri'), {recursive: true});
    writeFileSync(
      join(root, 'src-tauri/Cargo.toml'),
      `name = "markflow"\nversion = "${options.cargoVersion ?? version}"\n`,
    );
    writeFileSync(
      join(root, 'src-tauri/tauri.conf.json'),
      JSON.stringify({version: options.confVersion ?? version}),
    );
    writeFileSync(
      join(root, 'src-tauri/Cargo.lock'),
      `[[package]]\nname = "markflow"\nversion = "${options.lockVersion ?? version}"\n`,
    );
  }
  return root;
}

const roots: string[] = [];
function repo(options: Parameters<typeof makeRepo>[0]): string {
  const root = makeRepo(options);
  roots.push(root);
  return root;
}

it('passes when every site agrees and the changelog has the section', () => {
  expect(() => checkVersion(repo({}))).not.toThrow();
});

it('fails when two sites disagree', () => {
  // **少改一处** ⇒ ⇒ 应用自报一个、产物名带另一个 ⇒ ⇒ ⇒⇒ 这里要红 ✓。
  expect(() => checkVersion(repo({cargoVersion: '0.9.8'}))).toThrow(/对不上/);
});

it('fails when the changelog has no section for the current version', () => {
  expect(() => checkVersion(repo({changelog: '# Changelog\n\n## [0.9.1] - 2026-10-25\n'}))).toThrow(
    /CHANGELOG/,
  );
});

it('rejects a pre-release identifier that the MSI target cannot express', () => {
  // **`pre1` 不是纯数字** ⇒ ⇒ MSI 的第四段装不下 ⇒ ⇒ ⇒⇒ 这就是这次 tag 撞上的那条 ✓。
  expect(() => checkVersion(repo({version: '0.9.9-pre1'}))).toThrow(/MSI/);
});

it('accepts a numeric pre-release identifier', () => {
  // **数字预发布号可以** ⇒ ⇒ 那是 MSI 装得下的那种 ✓。
  expect(() => checkVersion(repo({version: '0.9.9-1'}))).not.toThrow();
});

it('says the gate does not apply when the branch has no native side', () => {
  // **明说不适用** ⇒ ⇒ 不静默跳过 ✓ ⇒ ⇒ 退出码是 0 ✓ ⇒ ⇒ 别的分支不会因此红 ✓。
  expect(() => checkVersion(repo({native: false}))).not.toThrow();
});

it('reports the MSI problem in words', () => {
  const problem = msiVersionProblem('0.9.9-pre1');
  expect(problem).toContain('0.9.9-pre1');
  expect(problem).toContain('纯数字');
  expect(msiVersionProblem('0.9.9')).toBeNull();
  expect(msiVersionProblem('0.9.9-1')).toBeNull();
  expect(msiVersionProblem('0.9.9-70000')).toContain('65535');
  expect(msiVersionProblem('not-a-version')).toContain('semver');
});

it('finds the section by its exact heading', () => {
  expect(changelogSectionMissing('## [0.9.9] - 2026-11-30\n', '0.9.9')).toBe(false);
  expect(changelogSectionMissing('## [0.9.9-pre1] - 2026-11-30\n', '0.9.9')).toBe(true);
  expect(changelogSectionMissing('## 0.9.9 - 2026-11-30\n', '0.9.9')).toBe(true);
});

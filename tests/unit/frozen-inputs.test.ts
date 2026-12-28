// @vitest-environment node
import {expect, it} from 'vitest';
import {driftedFrozenInputs} from '../../scripts/check-frozen-inputs';

/**
 * **冻结输入门自己也要被证** ✓（`docs/ci.md` §5.3 ✓）：
 * **它该红的时候必须红** ✓ ⇒⇒ **负向用例比正向的更要紧** ✓。
 *
 * **正例** ✓：普通源码漂移、未跟踪的普通文件都不算冻结输入 ✓。
 * **负例** ✓：清单与锁的漂移必须被点名 ✓（CI-28 的真实形状 ✓）。
 */
it('flags a lockfile that drifted without being committed', () => {
  expect(driftedFrozenInputs([' M src-tauri/Cargo.lock'])).toContain('src-tauri/Cargo.lock');
});

it('flags manifests, the lock and the toolchain pin when they drift', () => {
  const status = [
    ' M package.json',
    ' M bun.lock',
    ' M rust-toolchain.toml',
    ' M src-tauri/Cargo.toml',
    '?? src-tauri/Cargo.lock',
  ];
  expect(driftedFrozenInputs(status)).toEqual([
    'package.json',
    'bun.lock',
    'rust-toolchain.toml',
    'src-tauri/Cargo.toml',
    'src-tauri/Cargo.lock',
  ]);
});

it('ignores ordinary source drift and untracked test files', () => {
  expect(
    driftedFrozenInputs([' M src/components/editor/Editor.tsx', '?? tests/e2e/zz-probe.spec.ts']),
  ).toEqual([]);
});

it('matches staged and untracked states alike', () => {
  // porcelain 的两列状态（暂存/工作区）都算漂移 ✓；未跟踪（??）也算 ✓。
  expect(driftedFrozenInputs(['M  bun.lock', '?? rust-toolchain.toml'])).toEqual([
    'bun.lock',
    'rust-toolchain.toml',
  ]);
});

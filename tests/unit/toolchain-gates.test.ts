// @vitest-environment node
import {expect, it} from 'vitest';
import {
  clippyMinor,
  pinnedChannel,
  toolchainProblem,
  versionOf,
  type ToolchainReport,
} from '../../scripts/check-toolchain';

/**
 * 工具链那道门**必须能红** ✓。
 *
 * 一个恒绿的检查比没有检查更糟 ✓：它给的是虚假的安全感 ✓。
 * 所以这里把"该拦下来的几种情况"各写一条 ✓ —— 拦不住就说明这道门坏了 ✓。
 */
function report(overrides: Partial<ToolchainReport> = {}): ToolchainReport {
  return {
    pinned: '1.94.0',
    rustc: '1.94.0',
    clippy: '0.1.94',
    clippyMinor: '94',
    rustfmt: 'rustfmt 1.8.0',
    sameToolchainDir: true,
    ...overrides,
  };
}

it('reads the pinned channel out of rust-toolchain.toml', () => {
  expect(pinnedChannel('[toolchain]\nchannel = "1.94.0"\n')).toBe('1.94.0');
});

it('reads a version out of a tool banner', () => {
  expect(versionOf('rustc 1.94.0 (4a4ef493e 2026-03-02)')).toBe('1.94.0');
  expect(clippyMinor('clippy 0.1.94')).toBe('94');
});

it('passes when the local toolchain is the pinned one', () => {
  expect(toolchainProblem(report())).toBeUndefined();
});

it('blocks a local rustc that is not the pinned one', () => {
  const problem = toolchainProblem(report({rustc: '1.95.0'}));
  expect(problem).toContain('本地 rustc 是 1.95.0');
  expect(problem).toContain('1.94.0');
});

it('blocks a missing clippy', () => {
  expect(toolchainProblem(report({clippy: undefined, clippyMinor: undefined}))).toContain('clippy');
});

it('blocks a missing rustfmt', () => {
  expect(toolchainProblem(report({rustfmt: undefined}))).toContain('rustfmt');
});

it('blocks a clippy that is not from the same release as the rustc', () => {
  expect(toolchainProblem(report({clippy: '0.1.95', clippyMinor: '95'}))).toContain(
    '不是同一个发行',
  );
});

it('blocks a rustfmt that comes from another toolchain', () => {
  expect(toolchainProblem(report({sameToolchainDir: false}))).toContain('同一个工具链');
});

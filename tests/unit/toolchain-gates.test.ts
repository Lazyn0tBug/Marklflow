// @vitest-environment node
import {expect, it} from 'vitest';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, join} from 'node:path';
import {
  clippyMinor,
  findOnPath,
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

it('finds the executable with and without the .exe suffix', () => {
  // **Windows 上 PATH 里放的是 `rustc.exe`** ✓ ⇒⇒ 只找无扩展名的那个 ⇒⇒
  // 那道门在 Windows 上会误报"找不到 rustc" ⇒⇒ 原生档在那边根本跑不起来 ⇒⇒
  // 两个名字都要找 ✓。
  const root = mkdtempSync(join(tmpdir(), 'mf-toolchain-path-'));
  try {
    writeFileSync(join(root, 'rustc.exe'), '');
    writeFileSync(join(root, 'rustfmt.exe'), '');
    expect(findOnPath('rustc', root)).toBe(join(root, 'rustc.exe'));
    expect(findOnPath('rustfmt', root)).toBe(join(root, 'rustfmt.exe'));
    expect(findOnPath('cargo', root)).toBeUndefined();
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

it('splits the PATH by the separator of the platform it runs on', () => {
  const first = mkdtempSync(join(tmpdir(), 'mf-toolchain-path-a-'));
  const second = mkdtempSync(join(tmpdir(), 'mf-toolchain-path-b-'));
  try {
    writeFileSync(join(second, 'rustc.exe'), '');
    // **平台自己的分隔符** ✓：Windows 上是 `;` ✓ ⇒⇒ 用 `:` 切 ⇒⇒ 整条 PATH 变成一项
    // ⇒⇒ 什么也找不到 ⇒⇒ 而盘符里那个 `:` 又把一项劈成两半 ✓ ⇒⇒
    // 那道门在发布目标上永远报"找不到 rustc" ⇒⇒ 原生档在那边根本跑不起来 ✓。
    expect(findOnPath('rustc', `${first}${delimiter}${second}`)).toBe(join(second, 'rustc.exe'));
    // **Windows 那个分隔符也要认** ✓ ⇒⇒ 这一条在 macOS 上也能验 ✓ ⇒⇒
    // 不用等"哪天在 Windows 上红了"才知道 ✓。
    expect(findOnPath('rustc', `${first};${second}`, ';')).toBe(join(second, 'rustc.exe'));
  } finally {
    rmSync(first, {recursive: true, force: true});
    rmSync(second, {recursive: true, force: true});
  }
});

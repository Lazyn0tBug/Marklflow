import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {delimiter, dirname, join} from 'node:path';
import {repoRoot} from './lib/paths';

/**
 * 核对本地 Rust 工具链与仓库钉住的是**同一个**。
 *
 * **为什么这道门存在** ✓：lint 集合跟着编译器走 ✓ ⇒⇒ 本地 1.9x 与 CI 1.94 各查各的 ✓
 * ⇒⇒ "本地 clippy 全绿"不代表 CI 也绿 ✓ ⇒⇒ 两边的门就不是同一道门 ✓。
 * CI 用 `dtolnay/rust-toolchain` 显式钉住版本（.github/workflows/ci.yml）✓，
 * 本地由 `rust-toolchain.toml` 钉住 ✓ —— 但**包管理器装的 rustc 不认那个文件** ✓
 * （Homebrew、发行版自带的 ✓）⇒⇒ 所以这里直接问**实际的版本** ✓。
 *
 * **它必须能红** ✓：版本对不上就退出非零 ✓ ⇒⇒ 给出一条能照着做的修法 ✓。
 * 一个恒绿的检查比没有检查更糟 ✓（它给的是虚假的安全感 ✓）。
 *
 * 用法：bun scripts/check-toolchain.ts
 */
const repo = repoRoot();

/** 仓库根的 `rust-toolchain.toml`（钉住的版本在那里）。 */
const PIN_FILE = join(repo, 'rust-toolchain.toml');

/** 仓库根。 */
export function repositoryRoot(): string {
  return repo;
}

/** 从 `rust-toolchain.toml` 里读出钉住的版本。 */
export function pinnedChannel(text: string): string {
  const match = text.match(/^\s*channel\s*=\s*"([^"]+)"/m);
  if (!match?.[1]) throw new Error(`rust-toolchain.toml 里没有 channel：${PIN_FILE}`);
  return match[1];
}

/** 钉住的文件里写着哪个版本。 */
export function readPinnedChannel(file: string = PIN_FILE): string {
  return pinnedChannel(readFileSync(file, 'utf8'));
}

/** `rustc -V` 的输出里取版本号（`rustc 1.94.0 (hash date)`）。 */
export function versionOf(output: string): string | undefined {
  return output.match(/\b(\d+\.\d+\.\d+)\b/)?.[1];
}

/** 跑一条命令，取它的第一行输出；命令不存在时返回 undefined。 */
function probe(command: string, args: string[]): string | undefined {
  try {
    return execFileSync(command, args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']})
      .split('\n')[0]
      ?.trim();
  } catch {
    return undefined;
  }
}

/**
 * 在 PATH 里找一个可执行文件，返回它的绝对路径。
 *
 * **`.exe` 也要找** ✓：Windows 上 PATH 里放的是 `rustc.exe` ✓ ⇒⇒ 只找无扩展名的那个
 * ⇒⇒ 在 Windows 上这道门会误报"找不到 rustc" ✓ ⇒⇒ 于是原生档在 Windows 上根本跑
 * 不起来 ✓ ⇒⇒ 两个名字都找 ✓（同一个目录里无扩展名的那个优先 ✓）。
 *
 * **分隔符是平台自己的那个** ✓：Windows 上 PATH 用 `;` 分 ✓ ⇒⇒ 用 `:` 切 ⇒⇒
 * 整条 PATH 变成一项 ⇒⇒ 什么也找不到 ⇒⇒ 而盘符里那个 `:` 又会把一项劈成两半 ✓
 * ⇒⇒ 那道门在 Windows 上永远报"找不到 rustc" ✓ ⇒⇒ 原生档在发布目标上根本跑不起来 ✓
 * ⇒⇒ 所以这里问 `node:path` 要那个分隔符 ✓（单测可以显式给一个来验 ✓）。
 */
export function findOnPath(
  name: string,
  path: string = process.env.PATH ?? '',
  separator: string = delimiter,
): string | undefined {
  for (const dir of path.split(separator)) {
    if (!dir) continue;
    for (const candidate of [name, `${name}.exe`]) {
      try {
        const full = join(dir, candidate);
        if (existsSync(full)) return full;
      } catch {
        // 目录不可读就跳过。
      }
    }
  }
  return undefined;
}

/** clippy 的版本号是 `0.1.<rustc 的次版本>`（`clippy 0.1.94`）。 */
export function clippyMinor(output: string): string | undefined {
  return output.match(/clippy\s+0\.1\.(\d+)/)?.[1];
}

/** 本地工具链的实况。 */
export interface ToolchainReport {
  pinned: string;
  rustc: string | undefined;
  clippy: string | undefined;
  /** clippy 报的次版本号（要跟 rustc 的次版本一致）。 */
  clippyMinor: string | undefined;
  rustfmt: string | undefined;
  /** rustc 与 rustfmt 是不是同一个工具链目录里的两个程序。 */
  sameToolchainDir: boolean;
}

/** 本地装了什么。 */
export function inspectToolchain(): ToolchainReport {
  const rustcPath = findOnPath('rustc');
  const rustfmtPath = findOnPath('rustfmt');
  const clippyOutput = probe('cargo', ['clippy', '--version']) ?? '';
  return {
    pinned: readPinnedChannel(),
    rustc: versionOf(probe('rustc', ['-V']) ?? ''),
    clippy: versionOf(clippyOutput),
    clippyMinor: clippyMinor(clippyOutput),
    rustfmt: probe('rustfmt', ['--version']),
    sameToolchainDir:
      rustcPath !== undefined &&
      rustfmtPath !== undefined &&
      dirname(rustcPath) === dirname(rustfmtPath),
  };
}

/** 为什么这道门该拦下来；没有理由时返回 undefined。 */
export function toolchainProblem(report: ToolchainReport): string | undefined {
  if (!report.rustc)
    return '找不到 rustc ⇒⇒ 本地没有原生侧的门 ⇒⇒ 装一个（版本见 rust-toolchain.toml）';
  if (report.rustc !== report.pinned)
    return (
      `本地 rustc 是 ${report.rustc}，仓库钉的是 ${report.pinned} ⇒⇒ 两边查的不是同一套 lint ⇒⇒ ` +
      '本地绿不代表 CI 绿 ⇒⇒ 装一个匹配的（rustup toolchain install ' +
      `${report.pinned} && rustup override set ${report.pinned}）`
    );
  if (!report.clippy)
    return `rustc 是 ${report.rustc}，但没有 clippy ⇒⇒ 原生侧的 lint 那一道门跑不起来 ⇒⇒ rustup component add clippy`;
  if (report.rustc.split('.')[1] !== report.clippyMinor)
    return (
      `rustc 是 ${report.rustc}，clippy 是 ${report.clippy} ⇒⇒ 两者不是同一个发行 ⇒⇒ ` +
      'lint 集合与编译器对不上 ⇒⇒ rustup component add clippy'
    );
  if (!report.rustfmt)
    return `rustc 是 ${report.rustc}，但没有 rustfmt ⇒⇒ 原生侧的格式那一道门跑不起来 ⇒⇒ rustup component add rustfmt`;
  if (!report.sameToolchainDir)
    return (
      'rustfmt 与 rustc 不在同一个工具链目录里 ⇒⇒ 格式那一道门排出来的结果可能与编译器对不上 ⇒⇒ ' +
      '让它们来自同一个工具链（rustup component add rustfmt）'
    );
  return undefined;
}

export default async function checkToolchain(): Promise<void> {
  const report = inspectToolchain();
  const problem = toolchainProblem(report);
  if (problem) throw new Error(problem);
  console.log(
    `Rust 工具链一致：${report.rustc}（clippy ${report.clippy}，rustfmt ${report.rustfmt}）`,
  );
}

if (process.argv[1]?.endsWith('check-toolchain.ts')) await checkToolchain();

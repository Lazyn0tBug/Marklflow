import {execFileSync} from 'node:child_process';
import {ranDirectly, repoRoot} from './lib/paths';

/**
 * **冻结输入门** ✓：被测内容必须＝提交内容 ✓（`docs/ci.md` §5.3 ✓）。
 *
 * **为什么要有这道门** ✓：[事故档案](../docs/ci-incidents.md) **CI-28** 的真实形状 ✓
 * ——本机磁盘上的 `Cargo.lock` 被（IDE、裸 `cargo test`）悄悄改对了 ✓ ⇒⇒
 * `--locked` 的门在本机全绿 ✓ ⇒⇒ 提交里带的却是旧锁 ✓ ⇒⇒ 三个平台的原生 job 秒败 ✓。
 * **本地绿只对"磁盘上的输入"负责** ✓ ⇒⇒ 磁盘与提交不一致时，绿对远端没有意义 ✓
 * ⇒⇒ 跑原生档之前先确认冻结输入没有未提交的漂移 ✓。
 *
 * **哪些输入是冻结的** ✓：解析结果一旦变了、被验证的代码形状就变了 ✓
 * ⇒⇒ 清单与锁成对出现（`Cargo.toml`/`Cargo.lock` ✓、`package.json`/`bun.lock` ✓）
 * ⇒⇒ 另加 `rust-toolchain.toml`（工具链钉版，`check:gate-parity` 规则 5 的另一半 ✓）。
 *
 * **它必须能红** ✓：漂移未提交就退出非零 ✓ ⇒⇒ 修法写进报错里 ✓。
 */
const FROZEN_INPUTS = [
  'package.json',
  'bun.lock',
  'rust-toolchain.toml',
  'src-tauri/Cargo.toml',
  'src-tauri/Cargo.lock',
];

/** `git status --porcelain` 的行 ⇒⇒ 冻结输入里漂移未提交的那些路径 ✓。 */
export function driftedFrozenInputs(statusLines: readonly string[]): string[] {
  return FROZEN_INPUTS.filter((file) =>
    statusLines.some((line) => {
      // porcelain 每行是 `XY <path>`（X/Y 是暂存与工作区状态）⇒⇒ 按路径尾匹配 ✓
      // （带引号的路径是含空格的特例，这几个文件名都不含 ⇒⇒ 直接 endsWith 够用 ✓）。
      const path = line.slice(3).replace(/^"|"$/g, '');
      return path === file || path.endsWith(`/${file}`);
    }),
  );
}

function main(): void {
  const repo = repoRoot();
  let status = '';
  try {
    status = execFileSync('git', ['status', '--porcelain', '--', ...FROZEN_INPUTS], {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    console.error('冻结输入门：读不到 git status ⇒⇒ 不在 git 仓库里？⇒⇒ 放行不了，按红处理');
    process.exitCode = 1;
    return;
  }
  const drifted = driftedFrozenInputs(status.split('\n').filter((line) => line.trim() !== ''));
  if (drifted.length) {
    console.error('冻结输入门：冻结输入有未提交的漂移 ⇒⇒ 本地绿不代表提交内容绿（CI-28）');
    for (const file of drifted) console.error(`  · ${file}`);
    console.error(
      '  ⇒ 先把上面这些文件的改动提交（或还原），再跑 lane:native；清单改动要带重算的锁（bun run sync:lock）',
    );
    process.exitCode = 1;
    return;
  }
  console.log(`冻结输入干净：${FROZEN_INPUTS.length} 个文件与提交一致 ✓`);
}

if (ranDirectly(import.meta.url)) main();

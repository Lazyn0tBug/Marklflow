/**
 * 提交前：把暂存的文件排好版再提交，免得 CI 因为排版、箭头写法或 Cargo.lock 落后而红
 * （CI-28 那一族：12/24–12/27 补了六次 cargo fmt）。
 *
 * - 完整暂存的文件：oxfmt、箭头写法、cargo fmt 直接改好并重新暂存；
 * - 只暂存了一部分的文件：不动它（重新暂存会把没打算提交的改动带进去），只提示；
 * - 暂存了 src-tauri/Cargo.toml：让 cargo 把 Cargo.lock 补齐并一起暂存。
 *
 * 只有排版工具自己报错（多半是语法错误）才拦下提交。MARKFLOW_SKIP_HOOKS=1 跳过。
 */
import {git, paths, run, skipped} from './git';

const OXFMT_SUFFIXES = /\.(ts|tsx|js|mjs|cjs|jsx|json|jsonc|md|css|html|ya?ml|toml)$/;
const MANIFEST = 'src-tauri/Cargo.toml';
const LOCK = 'src-tauri/Cargo.lock';

function main(): number {
  if (skipped()) return 0;
  const staged = paths(git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']));
  if (!staged.length) return 0;
  const unstaged = new Set(paths(git(['diff', '--name-only', '-z'])));
  const partial = staged.filter((file) => unstaged.has(file));
  const whole = staged.filter((file) => !unstaged.has(file));

  const web = whole.filter((file) => OXFMT_SUFFIXES.test(file));
  if (web.length) {
    if (!run('bun', ['x', 'oxfmt', '--write', '--no-error-on-unmatched-pattern', ...web])) {
      console.error('提交前排版：oxfmt 报错（多半是语法错误），提交已拦下。');
      return 1;
    }
    run('bun', ['scripts/arrows.ts', '--write', ...web]);
  }

  if (whole.some((file) => file.startsWith('src-tauri/') && file.endsWith('.rs'))) {
    if (!run('cargo', ['fmt', '--manifest-path', MANIFEST])) {
      console.error('提交前排版：cargo fmt 报错（多半是语法错误），提交已拦下。');
      return 1;
    }
  }

  const relock = staged.includes(MANIFEST) && !partial.includes(LOCK);
  if (relock) {
    const resolved = run(
      'cargo',
      ['metadata', '--format-version', '1', '--manifest-path', MANIFEST],
      {
        quiet: true,
      },
    );
    if (!resolved) console.warn(`提交前：cargo 没能更新 ${LOCK}，推送前的检查会再核一次。`);
  }

  const changed = new Set(paths(git(['diff', '--name-only', '-z'])));
  const restage = whole.filter((file) => changed.has(file));
  if (relock && changed.has(LOCK)) restage.push(LOCK);
  if (restage.length) {
    git(['add', '--', ...restage]);
    console.log(`提交前排版：改好并重新暂存了 ${restage.length} 个文件：${restage.join(', ')}`);
  }
  const touchedOthers = [...changed].filter(
    (file) => !restage.includes(file) && !unstaged.has(file),
  );
  if (touchedOthers.length)
    console.log(
      `提交前排版：cargo fmt 还改了没有暂存的文件（不在这次提交里）：${touchedOthers.join(', ')}`,
    );
  if (partial.length)
    console.log(
      `提交前排版：这些文件只暂存了一部分，没有自动排版，推送前会检查：${partial.join(', ')}`,
    );
  return 0;
}

process.exitCode = main();

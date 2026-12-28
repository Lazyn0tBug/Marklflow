/**
 * 推送前：按这次要推的改动跑对应的 lane，与 CI 用同一份判断（scripts/lib/changes.ts）。
 *
 * - 总是跑 static 与 unit；动了网页侧加 build；动了原生侧加 native 与 windows；
 * - e2e 太慢，默认不跑，只提示；MARKFLOW_PUSH_E2E=1 时一起跑；
 * - 工作区有没提交的改动（含没加进来的新文件）就拦下：那时本机测的不是要推的提交
 *   （CI-28：本机锁被改对了，提交的却是旧锁）；
 * - 推的不是当前检出的提交时，本机没法测它，只提示、不拦。
 *
 * 失败时拦下推送。MARKFLOW_SKIP_HOOKS=1 跳过；人确实要推，用 git push --no-verify。
 */
import {readFileSync} from 'node:fs';
import {classifyChanges, lanesFor} from '../lib/changes';
import {git, paths, run, skipped} from './git';

const ZERO = /^0+$/;

/** 这次推送涉及的提交范围里改了哪些文件；算不出范围时返回 null（当作全跑）。 */
function changedFiles(updates: readonly string[][]): {files: string[]; pushed: string[]} | null {
  const files = new Set<string>();
  const pushed: string[] = [];
  for (const [, localSha, , remoteSha] of updates) {
    if (!localSha || ZERO.test(localSha)) continue;
    pushed.push(localSha);
    let base =
      remoteSha &&
      !ZERO.test(remoteSha) &&
      git(['cat-file', '-e', `${remoteSha}^{commit}`]) !== null
        ? remoteSha
        : null;
    if (base === null) base = git(['merge-base', localSha, 'origin/HEAD'])?.trim() || null;
    if (base === null) return null;
    for (const file of paths(git(['diff', '--name-only', '-z', base, localSha]))) files.add(file);
  }
  return {files: [...files], pushed};
}

function main(): number {
  if (skipped()) return 0;
  const updates = readFileSync(0, 'utf8')
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length === 4);
  const changes = changedFiles(updates);
  if (changes !== null && !changes.pushed.length) return 0;

  const head = git(['rev-parse', 'HEAD'])?.trim();
  if (changes !== null && changes.pushed.some((sha) => sha !== head)) {
    console.log('推送前检查：推的不是当前检出的提交，本机测不到它，交给 CI。');
    return 0;
  }

  const dirty = paths(git(['status', '--porcelain', '-z', '--untracked-files=normal']))
    .filter((entry) => entry.length > 3)
    .map((entry) => entry.slice(3));
  if (dirty.length) {
    console.error(
      '推送前检查：工作区有没提交的改动，本机检查测的就不是要推的提交，推送已拦下。\n' +
        `  ${dirty.slice(0, 10).join('\n  ')}${dirty.length > 10 ? `\n  …共 ${dirty.length} 个` : ''}\n` +
        '  提交它们、git stash -u 收起来，或加进 .gitignore 后再推。',
    );
    return 1;
  }

  const areas =
    changes === null ? classifyChanges(['（算不出推送范围）']) : classifyChanges(changes.files);
  if (changes !== null && !changes.files.length) return 0;
  const wantE2e = process.env.MARKFLOW_PUSH_E2E === '1';
  const lanes = lanesFor(areas, {e2e: wantE2e});
  console.log(`推送前检查：跑 ${lanes.join(' + ')}`);
  for (const reason of areas.reasons) console.log(`  ${reason}`);
  if (areas.e2e && !wantE2e)
    console.log(
      '  改动涉及网页侧，CI 会跑 e2e；想先在本机跑：MARKFLOW_PUSH_E2E=1 git push，或 bun run lane:e2e',
    );

  if (run('bun', ['scripts/run-lane.ts', ...lanes])) return 0;
  console.error(
    '推送前检查没过，推送已拦下：修好上面列出的步骤再推。确实要推：git push --no-verify',
  );
  return 1;
}

process.exitCode = main();

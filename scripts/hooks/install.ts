/**
 * 让 git 用仓库里的钩子（.githooks/）：`bun install` 时经 prepare 自动跑，也可 `bun run hooks:install`。
 *
 * CI 里、或不在 git 工作区里时什么都不做；已经指向别处的 core.hooksPath 不覆盖，只提示。
 */
import {git} from './git';

const HOOKS = '.githooks';

function main(): void {
  if (process.env.CI) return;
  if (git(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true') return;
  const current = git(['config', '--local', '--get', 'core.hooksPath'])?.trim() ?? '';
  if (current === HOOKS) return;
  if (current) {
    console.warn(
      `git 钩子：core.hooksPath 已经是 ${current}，没有改成 ${HOOKS}。要用仓库的钩子：git config core.hooksPath ${HOOKS}`,
    );
    return;
  }
  if (git(['config', '--local', 'core.hooksPath', HOOKS]) === null) {
    console.warn(
      `git 钩子：没能设置 core.hooksPath，可以手动执行 git config core.hooksPath ${HOOKS}`,
    );
    return;
  }
  console.log(`git 钩子：已启用 ${HOOKS}（提交前自动排版，推送前按改动跑检查）`);
}

main();

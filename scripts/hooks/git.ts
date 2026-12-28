/** 钩子共用的 git 与子进程小工具。 */
import {spawnSync, type StdioOptions} from 'node:child_process';

/** 跑一个命令，输出直接给终端（quiet 时丢掉标准输出）；返回是否成功。 */
export function run(
  command: string,
  args: readonly string[],
  options: {quiet?: boolean} = {},
): boolean {
  const stdio: StdioOptions = options.quiet ? ['inherit', 'ignore', 'inherit'] : 'inherit';
  const result = spawnSync(command, args, {stdio, shell: process.platform === 'win32'});
  return result.status === 0;
}

/** 跑 git，取标准输出；失败返回 null。 */
export function git(args: readonly string[]): string | null {
  const result = spawnSync('git', args, {encoding: 'utf8'});
  return result.status === 0 ? result.stdout : null;
}

/** `git … -z` 的输出拆成路径。 */
export function paths(output: string | null): string[] {
  return (output ?? '').split('\0').filter(Boolean);
}

/** 用户显式要求跳过钩子。 */
export function skipped(): boolean {
  return process.env.MARKFLOW_SKIP_HOOKS === '1';
}

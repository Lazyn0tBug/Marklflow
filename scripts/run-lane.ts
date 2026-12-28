/**
 * 按 `scripts/lanes.ts` 的清单跑一条或几条 lane。
 *
 * 失败不停：每一步都跑，最后列出全部结果，有一步失败就以 1 退出。这样一次推送就能看见
 * 所有问题，而不是修一个、推一次、再撞下一个（CI-28：Rust 排版先红，挡住了后面的编译错误）。
 *
 * 用法：`bun scripts/run-lane.ts <lane|分组|聚合>...  [--fail-fast]`
 * 在 GitHub Actions 里，每一步的输出折叠成一组，结果表写进 job 摘要。
 */
import {appendFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {AGGREGATES, GROUPS, LANES, stepsOf} from './lanes';
import {ranDirectly} from './lib/paths';

export interface StepResult {
  readonly step: string;
  readonly ok: boolean;
  readonly seconds: number;
}

/** 把结果排成 Markdown 表（job 摘要用）。 */
export function summaryMarkdown(title: string, results: readonly StepResult[]): string {
  const failed = results.filter((result) => !result.ok).length;
  const head = failed
    ? `### ${title}：${failed} 步失败（共 ${results.length} 步）`
    : `### ${title}：${results.length} 步全部通过`;
  const rows = results.map(
    (result) =>
      `| ${result.ok ? '✅' : '❌'} | \`${result.step}\` | ${result.seconds.toFixed(1)}s |`,
  );
  return [head, '', '| | 步骤 | 用时 |', '| - | - | - |', ...rows, ''].join('\n');
}

/** 把结果排成终端里的一张表。 */
export function summaryText(title: string, results: readonly StepResult[]): string {
  const width = Math.max(...results.map((result) => result.step.length));
  const failed = results.filter((result) => !result.ok);
  const lines = results.map(
    (result) =>
      `  ${result.ok ? 'ok  ' : 'FAIL'}  ${result.step.padEnd(width)}  ${result.seconds.toFixed(1)}s`,
  );
  const verdict = failed.length
    ? `${title}：${failed.length} 步失败 —— ${failed.map((result) => result.step).join(', ')}`
    : `${title}：${results.length} 步全部通过`;
  return ['', ...lines, '', verdict].join('\n');
}

/** 展开命令行里的名字；有不认识的名字就报错退出。 */
export function resolveSteps(names: readonly string[]): {steps: string[]; unknown: string[]} {
  const steps: string[] = [];
  const unknown: string[] = [];
  for (const name of names) {
    const found = stepsOf(name);
    if (found === null) unknown.push(name);
    else for (const step of found) if (!steps.includes(step)) steps.push(step);
  }
  return {steps, unknown};
}

function main(): void {
  const args = process.argv.slice(2);
  const failFast = args.includes('--fail-fast');
  const names = args.filter((arg) => !arg.startsWith('--'));
  const {steps, unknown} = resolveSteps(names);
  if (!names.length || unknown.length) {
    const known = [...Object.keys(LANES), ...Object.keys(GROUPS), ...Object.keys(AGGREGATES)];
    console.error(
      `${unknown.length ? `不认识：${unknown.join(', ')}\n` : ''}用法：bun scripts/run-lane.ts <${known.join('|')}>... [--fail-fast]`,
    );
    process.exitCode = 2;
    return;
  }

  const inActions = process.env.GITHUB_ACTIONS === 'true';
  const title = names.join(' + ');
  const results: StepResult[] = [];
  for (const [index, step] of steps.entries()) {
    const label = `[${index + 1}/${steps.length}] ${step}`;
    console.log(inActions ? `::group::${label}` : `\n── ${label}`);
    const started = performance.now();
    const run = spawnSync('bun', ['run', step], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    const ok = run.status === 0;
    const seconds = (performance.now() - started) / 1000;
    if (inActions) console.log('::endgroup::');
    if (!ok)
      console.log(
        inActions
          ? `::error title=${step}::${step} 失败（展开上面的分组看输出）`
          : `✗ ${step} 失败`,
      );
    results.push({step, ok, seconds});
    if (!ok && failFast) break;
  }

  console.log(summaryText(title, results));
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) appendFileSync(summaryFile, summaryMarkdown(title, results) + '\n');
  if (results.some((result) => !result.ok) || results.length < steps.length) process.exitCode = 1;
}

if (ranDirectly(import.meta.url)) main();

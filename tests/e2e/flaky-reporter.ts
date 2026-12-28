/**
 * 把"重试才过"的用例单独列出来：CI 上 e2e 重试一次，抖动不再挡住推送，但每一次都要留下记录。
 *
 * - 写 test-results/flaky.json（随现场一起上传）；
 * - 在 GitHub Actions 里给每个抖动用例一条警告注释，并在 job 摘要里列一张表；
 * - 本地不重试，这里只在有抖动时才输出。
 *
 * 同一个用例在记录里出现第二次，就按 docs/ci.md §5.6 进事故档案归因（重试不关闭事故）。
 */
import {appendFileSync, mkdirSync, writeFileSync} from 'node:fs';
import type {FullConfig, Reporter, Suite, TestCase} from '@playwright/test/reporter';

interface FlakyCase {
  readonly title: string;
  readonly file: string;
  readonly line: number;
  readonly firstError: string;
}

export function flakyCases(suite: Suite, root: string): FlakyCase[] {
  return suite
    .allTests()
    .filter((test: TestCase) => test.outcome() === 'flaky')
    .map((test: TestCase) => {
      const failed = test.results.find(
        (result) => result.status !== 'passed' && result.status !== 'skipped',
      );
      const message = failed?.error?.message ?? failed?.status ?? '';
      return {
        title: test.titlePath().filter(Boolean).slice(1).join(' › '),
        file: test.location.file.replace(root, '').replace(/\\/g, '/').replace(/^\//, ''),
        line: test.location.line,
        firstError: (message.split('\n').find((part) => part.trim()) ?? '').trim().slice(0, 200),
      };
    });
}

export default class FlakyReporter implements Reporter {
  private suite: Suite | null = null;
  private root = process.cwd();

  onBegin(config: FullConfig, suite: Suite): void {
    this.suite = suite;
    this.root = config.rootDir.replace(/[\\/]tests[\\/]e2e$/, '');
  }

  onEnd(): void {
    if (!this.suite) return;
    const flaky = flakyCases(this.suite, this.root);
    if (!flaky.length) return;
    mkdirSync('test-results', {recursive: true});
    writeFileSync(
      'test-results/flaky.json',
      JSON.stringify(
        {platform: process.platform, sha: process.env.GITHUB_SHA ?? null, flaky},
        null,
        2,
      ) + '\n',
    );
    console.log(`\n${flaky.length} 个用例重试才过（抖动，已记入 test-results/flaky.json）：`);
    for (const one of flaky) console.log(`  ${one.file}:${one.line}  ${one.title}`);
    if (process.env.GITHUB_ACTIONS === 'true') {
      for (const one of flaky)
        console.log(
          `::warning file=${one.file},line=${one.line},title=e2e 抖动::${one.title}（重试才过）`,
        );
    }
    const summary = process.env.GITHUB_STEP_SUMMARY;
    if (summary) {
      const rows = flaky.map(
        (one) =>
          `| \`${one.file}:${one.line}\` | ${one.title} | ${one.firstError.replace(/\|/g, '\\|')} |`,
      );
      appendFileSync(
        summary,
        [
          `### e2e：${flaky.length} 个用例重试才过（${process.platform}）`,
          '',
          '同一用例第二次出现就进事故档案（docs/ci.md §5.6）。',
          '',
          '| 位置 | 用例 | 第一次失败 |',
          '| - | - | - |',
          ...rows,
          '',
        ].join('\n'),
      );
    }
  }
}

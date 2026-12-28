#!/usr/bin/env bun
/**
 * **探针齿轮门** ✓（`ci.md` §5.7 barrier 契约的执行面 ✓）。
 *
 * `waitForTimeout` 是**固定睡眠** ⇒⇒ 对调度节奏的猜测 ⇒⇒ 在 barrier 契约下**永远不合规**
 * （CI-30/33 同族 ✓）。存量按文件冻结（2026-12-28，共 34 处）⇒⇒ **只许减不许增** ✓：
 * - 任何文件超出基线（含基线里没有的新文件出现该词）⇒ 红，报错里写修法；
 * - 某文件减少 ⇒ 只提示顺手收紧基线（收敛方向不红 ✓）。
 */
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';

/** 基线（2026-12-28 冻结）：键＝`tests/e2e` 下的文件名，值＝`waitForTimeout` 出现次数。 */
const baseline: Record<string, number> = {
  'message-lifecycle.spec.ts': 5,
  'review-pagination.spec.ts': 1,
  'workbench-padding.spec.ts': 4,
  'workbench-split.spec.ts': 10,
  'workbench-source-scroll.spec.ts': 14,
};

const violations: string[] = [];
const reductions: string[] = [];
const seen = new Set<string>();
for (const name of readdirSync('tests/e2e')) {
  if (!name.endsWith('.ts')) continue;
  const count = readFileSync(join('tests/e2e', name), 'utf8').split('waitForTimeout').length - 1;
  if (count === 0) continue;
  seen.add(name);
  const allowed = baseline[name] ?? 0;
  if (count > allowed)
    violations.push(
      `${name}: ${count} 处固定睡眠 > 基线 ${allowed}。waitForTimeout 是对调度节奏的猜测` +
        '（ci.md §5.7 barrier 契约）⇒⇒ 改成等事实：事件（transitionend / MutationObserver 预记录）' +
        '或单调谓词（expect.poll）；若确属存量收敛请同步收紧 scripts/check-e2e-probe-ratchet.ts 的基线',
    );
  else if (count < allowed)
    reductions.push(`${name}: ${allowed} → ${count}，请把基线同步收紧到 ${count}`);
}
for (const name of Object.keys(baseline))
  if (!seen.has(name)) reductions.push(`${name}: 基线 ${baseline[name]} → 0，请删除该基线条目`);

if (violations.length) {
  console.error(`探针齿轮门红：\n${violations.join('\n')}`);
  process.exit(1);
}
if (reductions.length) console.log(`齿轮门提示（不红）：\n${reductions.join('\n')}`);
console.log(
  `探针齿轮门 ✓：固定睡眠存量未增长（冻结基线 ${Object.values(baseline).reduce((a, b) => a + b, 0)} 处）`,
);

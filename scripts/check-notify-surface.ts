/**
 * **通知面的对账** ✓ ⇒⇒
 *
 * **管什么** ⇒⇒ **会通知用户**的那些失败类别 ⇒⇒ 与**他们看到的那一句** ⇒⇒ ⇒④
 *
 * **为什么要有这道门** ⇒⇒ 加一个会通知的类别、却没给文案 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 用户只看到通用那一句（"文件操作失败" ✓）⇒⇒ ⇒④ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 而**没有人会发现** ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ 这道门就是那个"有人会发现" ✓ ⇒⇒ ⇒④
 *
 * **对两件事** ⇒⇒
 * 1. **会通知的 ⇒⇒ 都有文案** ⇒⇒ ⇒④
 * 2. **会通知的 ⇒⇒ 都在词表里** ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 消息类别那一份（`check-message-vocabulary.ts` 管全族 ✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 哪些失败**不该**通知 ⇒⇒ ⇒④ ⇒⇒ ⇒④ 那是设计的事 ✓（§2.1 ✓）⇒⇒ ⇒④
 *
 * **出处**：`docs/contracts/notify-surface.json` ✓ ⇒⇒ ⇒④
 * ⇒⇒ 契约 `INV-NOTIFY-1` / `INV-NOTIFY-2` ✓ ⇒⇒ ⇒④
 */

import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {MESSAGE_CATEGORIES, MESSAGE_TEXTS} from '../src/application/messages';
import {notifyingCategories} from '../src/application/notices';

/** 仓库根。 */
const repo = resolve(import.meta.dirname, '..');

/**
 * **通知面的一致性** ✓ ⇒⇒ 返回人话版的清单 ✓ ⇒⇒ 空数组表示一致 ✓ ⇒⇒ ⇒④
 *
 * **为什么单独成一步** ⇒⇒ 那两份名单在**两个模块**里 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 一份改了、另一份没改 ⇒⇒ ⇒④ ⇒⇒ ⇒④ ⇒⇒ 这里把两边对起来 ✓ ⇒⇒ ⇒④
 */
export function notifyGaps(
  notifying: readonly string[],
  known: readonly string[],
  withText: ReadonlySet<string>,
): string[] {
  const problems: string[] = [];
  for (const category of notifying) {
    if (!known.includes(category))
      problems.push(`INV-NOTIFY-2：会通知的「${category}」不在词表里 ⇒⇒ 通知发不出去`);
    else if (!withText.has(category))
      problems.push(
        `INV-NOTIFY-1：会通知的「${category}」没有可行动的那一句 ⇒⇒ 用户只看到通用那一句`,
      );
  }
  return problems;
}

const problems = notifyGaps(
  notifyingCategories(),
  [...MESSAGE_CATEGORIES],
  new Set(Object.keys(MESSAGE_TEXTS)),
);

if (problems.length > 0) {
  console.error('通知面对不上：');
  for (const problem of problems) console.error('  ' + problem);
  process.exit(1);
}

console.log(
  `通知面对齐：会通知 ${notifyingCategories().length} 个 ✓；每个都有可行动的那一句 ✓；都在词表里 ✓`,
);

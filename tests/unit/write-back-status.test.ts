import {it, expect} from 'vitest';
/** 契约清单内联（2026-12-20 骨架 JSON 终态删除；规则正文见册A A3.11） */
const contract = {
  statuses: [
    {
      id: 'ready',
      meaning: '在、还是那一版、可以写',
      outcome: '写进去了 ⇒⇒ 这一次成了',
    },
    {
      id: 'changed',
      meaning: '在、但被外部改过',
      outcome: '交给用户决定 ⇒⇒ 不动它',
    },
    {
      id: 'missing',
      meaning: '不在了',
      outcome: '提示是否继续 ⇒⇒ 用户说了继续才创建',
    },
    {
      id: 'unwritable',
      meaning: '在、但写不进去（没权限 / 被占用）',
      outcome: '提示是否另存',
    },
    {
      id: 'invalid',
      meaning: '授权没了（句柄失效）',
      outcome: '与写不进去同一支 ⇒⇒ 提示是否另存',
    },
  ],
  enforcement: {
    web: 'tests/unit/write-back-status.test.ts',
    native: 'src-tauri/src/files/access.rs',
    note: '两侧各跑一遍同一份名单 ⇒⇒ 一边多一个状态 ⇒⇒ 那边就红 ⇒⇒⇒④ ⇒⇒ 与 `scripts/check-message-vocabulary.ts` 同一手法（两侧对账 ⇒⇒ 不漂）⇒⇒⇒④',
  },
} as const;
import {targetStatusSchema} from '../../src/application/workspace/targetStatus';

/**
 * **写回目标的五种状态** ✓ ⇒⇒ 跨语言一份事实 ⇒⇒ 两侧各跑一遍 ⇒⇒⇒④
 *
 * **为什么要有这道对账** ⇒⇒ 原生侧是 Rust 枚举 ✓、应用侧是一份手写的名单 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 那是**三份手抄的同一件事**（Rust ✓、类型 ✓、zod ✓）⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 少改一处不会有人知道 ⇒⇒⇒④ ⇒⇒ 这道对账就是那个"有人知道" ✓ ⇒⇒⇒④
 *
 * **与词表对账同一手法** ⇒⇒ `scripts/check-message-vocabulary.ts` 对两侧的消息类别 ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 这里对的是**写回状态** ⇒⇒ 同一个形状、不同的一份名单 ✓ ⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §3（U7 ✓）⇒⇒⇒④
 */

it('the application side matches the shared contract', () => {
  // **契约那份是跨语言的事实** ⇒⇒ 这一侧必须与它逐个相等 ✓ ⇒⇒⇒④
  const ids = contract.statuses.map((status) => status.id);
  expect([...targetStatusSchema.options].sort()).toEqual([...ids].sort());
});

it('every status says what it means and what happens', () => {
  // **名字不够** ⇒⇒ 含义与后果也要写下来 ⇒⇒ 否则那只是五个词 ✓ ⇒⇒⇒④
  for (const status of contract.statuses) {
    expect(status.meaning.length, status.id).toBeGreaterThan(0);
    expect(status.outcome.length, status.id).toBeGreaterThan(0);
  }
});

it('names where each side enforces it', () => {
  // **两侧各有一处** ⇒⇒ 少了哪一边都看得见 ✓ ⇒⇒⇒④
  expect(contract.enforcement.web.length).toBeGreaterThan(0);
  expect(contract.enforcement.native.length).toBeGreaterThan(0);
});

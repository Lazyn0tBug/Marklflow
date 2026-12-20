import {expect, it} from 'vitest';
/** 契约清单内联（2026-12-20 骨架 JSON 终态删除；规则正文见册A A1 原生选择载荷节） */
const contract = {
  fields: ['key', 'name', 'size', 'reference'],
} as const;
import {selectedSchema} from '@/src/platform/tauri/files';

/**
 * **选择载荷的字段两边一致** ✓ ⇒⇒
 *
 * **为什么这条要紧** ⇒⇒ 页面侧是 **`.strict()`** 解析 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 原生那边**多一个字段** ⇒⇒ **整条载荷被拒** ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ **导入在真机上坏掉** ⇒⇒⇒④ ⇒⇒ 而那不会在编译期发现 ⇒⇒⇒④
 *
 * **两侧各跑一遍那份名单** ⇒⇒ 与写回状态那份同一手法 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 出处：`册A A1 契约表（selection-payload）` ✓ ⇒⇒⇒④
 */

it('INV-SELECT-1 the application side parses exactly the fields the contract lists', () => {
  // **契约 `INV-SELECT-1`** ⇒⇒ 字段两边一致 ⇒⇒⇒④
  const shape = selectedSchema.shape as Record<string, unknown>;
  expect(Object.keys(shape).sort()).toEqual([...contract.fields].sort());
});

it('refuses a payload with an extra field, which is why the two sides must agree', () => {
  // **严格解析** ⇒⇒ 多一个字段就是拒 ⇒⇒⇒④
  // ⇒⇒⇒④ ⇒⇒ 这正是"两边必须一致"的原因 ⇒⇒⇒④
  const extra = {
    key: '3f0b6a3e-4a4e-4f2a-9f2a-1f2c3d4e5f60',
    name: 'a.md',
    size: 12,
    reference: '7a1b2c3d-4e5f-4a6b-8c9d-0e1f2a3b4c5d',
    somethingNew: true,
  };
  expect(selectedSchema.safeParse(extra).success).toBe(false);
});

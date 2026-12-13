import {z} from 'zod';

/**
 * **目标现在是什么状态** ✓：**一个封闭的小集合** ✓（设计 §6.1 ✓）。
 *
 * **原生侧归类** ✓ ⇒ ⇒ 应用侧只按状态选处理 ✓ ⇒ ⇒ **检测与处理分开** ✓ ⇒ ⇒
 * **不是每个状态各写一堆判断** ✓ ⇒ ⇒ **一处分类，一处处理** ✓。
 *
 * **检测与写回共用这一个集合** ✓ ⇒ ⇒ **一处定义** ✓ ⇒ ⇒
 * **那两条分支因此走得到** ✓ ⇒ ⇒ **"目标没了"不用一个报错来说** ✓（§6.1 ✓）。
 *
 * - **ready** ✓：在、还是那一版、可以写 ✓；
 * - **changed** ✓：在、但被外部改过 ✓ ⇒ ⇒ 交给用户决定 ✓；
 * - **missing** ✓：不在了 ✓ ⇒ ⇒ 提示是否继续 ✓；
 * - **unwritable** ✓：在、但写不进去 ✓ ⇒ ⇒ 提示是否另存 ✓；
 * - **invalid** ✓：授权没了 ✓ ⇒ ⇒ 与写不进去同一支 ✓。
 *
 * **名单只有这一处** ✓ ⇒⇒ 平台层那一份 schema 从这里取 ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ **跨语言的那一份**在 `docs/contracts/write-back-status.json` ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 这份名单**手写**（类型要的是字面量 ✓ ⇒⇒ 从 JSON 派生会退化成 `string` ✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ ⇒⇒ 于是"两边对得上"由**两侧各跑一遍同一份契约**来保证 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ ⇒⇒ 与 `scripts/check-message-vocabulary.ts` 同一手法（两侧对账 ⇒⇒ 不漂）⇒⇒ ⇒④
 */
export const targetStatusSchema = z.enum(['ready', 'changed', 'missing', 'unwritable', 'invalid']);

/** **目标的状态** ✓ ⇒⇒ 类型从那份名单派生 ⇒⇒ 不另抄一份 ✓ ⇒⇒ ⇒④ */
export type TargetStatus = z.infer<typeof targetStatusSchema>;

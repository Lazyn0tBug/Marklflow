/**
 * **调度子门面** ✓（R4 门面族 ✓，§3.1 ✓）：给 **worker 上下文**的消费方用 ✓。
 *
 * **为什么有子门面** ✓：聚合门面（`engine/index`）re-export 全家桶 ⇒⇒ 一条 import 就把
 * 整个引擎拉进消费方的**类型编译图** ⇒⇒ worker（`tsconfig.worker` 的 lib 只有 WebWorker、
 * 不含 DOM）编到引擎的 DOM 类型就红 ✓。**逻辑上仍只有一个门面契约** ✓（§3.1 ✓）——
 * 物理上是门面族：`index` 聚合给有 DOM 的宿主，子门面按域给受限宿主 ✓。
 * `domScheduling` 是结构化类型 ✓ ⇒⇒ 不带 DOM 全局 ⇒⇒ worker 图保持干净 ✓。
 */

export {SharedDom, CleanupList} from './src/render/domScheduling';
export type {
  DomScheduling,
  DomPriority,
  TaskClock,
  ExecutionResources,
} from './src/render/domScheduling';

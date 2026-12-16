import type {SaveTargetDiskPorts} from './documentSaveTo';
import type {SyncDiskPorts} from './documentSyncer';
// **类型的家在 model 层** ✓：无 DOM 编译图（worker ✓）可引——export 域经 htmlPolicy 带着
// 宿主 DOM 类型（163 错那一课 ✓）；聚合门面同理不引（R4 纪律 ✓）。
import type {LocalResourceProduct} from '@marklflow/engine/src/model/localResource';

/**
 * **平台给的那一半** ✓（设计 §6.5 ✓）。
 *
 * **只有磁盘** ✓ ⇒⇒ 落草稿、问用户、回填那三个**平台给不了** ✓ ⇒⇒ 宿主自己给 ✓。
 * **两端各一套** ✓ ⇒⇒ 差异落在**实现**上 ✓ ⇒⇒ 不是落在调用点上 ✓ ⇒⇒ **应用层不判平台** ✓。
 */
export interface DiskPorts {
  /** 同步那几个 ✓。 */
  sync: SyncDiskPorts;
  /** **写到新目标那一个包** ✓ ⇒⇒ **另存为与写到新目标共用它** ✓（§6.2 ✓、§8.2 ✓）。 */
  saveAs: SaveTargetDiskPorts;
  /**
   * **这两个文件在不在同一个目录** ✓（§6.2 ✓、M5-10 ✓）。
   *
   * **只有拿着路径的那一侧答得了** ✓ ⇒⇒ 路径不出原生侧 ✓ ⇒⇒ 应用侧拿不到路径 ✓（§3.4 ✓）。
   * **答不了就抛** ✓ ⇒⇒ 应用层按"答不上"处理 ✓ ⇒⇒ 不拿一个猜出来的结论吓人 ✓。
   */
  sameDirectory(first: string, second: string): Promise<boolean>;
  /**
   * **按相对引用读授权目录里的资源** ✓（设计《本地资源支持》§5 ✓）。
   *
   * **`handle` 是绑定文档的授权** ✓ ⇒⇒ 基准目录在原生侧从它派生 ✓；**引用原文逐字** ✓；
   * **剩余预算随调用走** ✓（M6-7 ✓）。**答不了就抛** ✓ ⇒⇒ 调用方按"资源不可用"归类 ✓，
   * 不静默裂图 ✓（M6-2 ✓）。
   */
  readResource(
    handle: string,
    reference: string,
    remainingBytes: number,
  ): Promise<LocalResourceProduct>;
}

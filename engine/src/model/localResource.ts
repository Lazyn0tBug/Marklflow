/**
 * **本地读取的第一次加工产物** ✓（[本地资源支持](../../../docs/design/local-resource-support-2026-11-09.md) §8.1 ✓）。
 *
 * **模型**：加工跟着数据的第一落点走 ⇒⇒ 桌面宿主的原生侧在读取的**同一遍**里顺手产出
 * （sha256 / base64 / 头部嗅探 ✓）。**事实与判定分工** ✓：这里交的是**事实**；判定（MIME 白名单、
 * 签名一致性、预算）仍归 `collectAssets` 一处 ⇒⇒ 引擎采纳 `dataUri` / `sha256` 前仍按字节自判类型，
 * 事实与判定不一致时**以判定为准重建**（不盲信 ✓）。
 *
 * **住在 model 层的原因** ✓：这是读取端口的契约形状，被无 DOM 的编译图（worker 经 DiskPorts ✓）
 * 引用 ⇒⇒ 不能落在 `export/documentAssets`（它经 htmlPolicy 带着宿主 DOM 类型 ⇒⇒ 163 错那一课 ✓）。
 */

/** 本地读取的第一次加工产物（事实 ✓；三样加工都可缺省 ⇒⇒ 引擎回退自算 ✓）。 */
export interface LocalResourceProduct {
  /** 原始字节（判型与预算的依据 ✓）。 */
  bytes: Uint8Array;
  /** 读取侧顺手产出的摘要（省引擎一遍哈希 ✓）；缺省时引擎回退自算 ✓。 */
  sha256?: string;
  /** 读取侧顺手产出的 dataUri（省 web 端一遍 base64 重编码 ✓）；mime 与判定不符时引擎重建 ✓。 */
  dataUri?: string;
  /** 头部嗅探到的类型（事实，非判定 ✓）；引擎按字节判定后仅作对账 ✓。 */
  detectedMime?: string;
}

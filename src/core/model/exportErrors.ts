/**
 * **模型：图片导出的两类"没成"** ✓ ⇒⇒
 *
 * **实体**：页数超限 ✓ ⇒⇒ 编码器不支持 ✓ ⇒⇒
 * **关系**：两者都是**这次交付没成** ⇒⇒ **不是崩溃** ⇒⇒ ⇒⇒
 * **不变量**：**不自动退回 PNG** ⇒⇒ ⇒⇒
 * **边界**：只带判据 ✓ ⇒⇒ 不带恢复动作 ✓ ⇒⇒ ⇒⇒
 * **出处**：设计 §8.6 ✓ ⇒ ⇒ ⇒⇒
 */

/**
 * **整篇一张超过页数上限** ✓ ⇒⇒
 *
 * **判据是页数** ✓ ⇒⇒ 因此带上实际页数与上限 ✓ ⇒⇒ ⇒⇒
 */
export class ImagePageLimitError extends Error {
  constructor(
    readonly pages: number,
    readonly limit: number,
  ) {
    super(`图片导出：整篇一张限 ${limit} 页（本文 ${pages} 页）`);
    this.name = 'ImagePageLimitError';
  }
}

/**
 * **AVIF 编不出来** ✓ ⇒⇒
 *
 * **判据是编码器的类型** ✓ ⇒⇒ Web 根据此**不自动退回 PNG** ✓ ⇒⇒ ⇒⇒
 */
export class AvifUnsupportedError extends Error {
  constructor() {
    super('图片导出：AVIF 编码不可用');
    this.name = 'AvifUnsupportedError';
  }
}

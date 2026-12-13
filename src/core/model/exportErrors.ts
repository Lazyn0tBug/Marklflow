/**
 * **模型：图片导出的"没成"** ✓ ⇒⇒
 *
 * **实体**：页数超限 ✓ ⇒⇒ 编码器不支持 ✓ ⇒⇒ 捕获没成（四种 ✓）⇒⇒
 * ⇒⇒ 编码层没成（两种 ✓）⇒⇒ 组装层没成（两种 ✓）⇒⇒
 * **关系**：都是**这次交付没成** ⇒⇒ **不是崩溃** ⇒⇒ ⇒⇒
 * **不变量**：**不自动退回 PNG** ⇒⇒ ⇒⇒
 * **边界**：只带判据 ✓ ⇒⇒ 不带恢复动作 ✓ ⇒⇒ ⇒⇒
 * **出处**：设计 §8.6 ✓ ⇒ ⇒ ⇒④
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

/**
 * **捕获没成的四种** ✓ ⇒⇒
 *
 * **为什么要分四种** ✓ ⇒⇒ 都是"没成" ⇒⇒ 但**原因不同** ⇒⇒ ⇒⇒
 * ⇒⇒ 日志里分得开 ⇒⇒ 才查得出是哪一种 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ `rejected`（浏览器没接受这份页面 ✓）、`blank`（整页没有墨 ✓）、
 * ⇒⇒ ⇒④ `pagination-timeout`（分页没完成 ✓）、`canvas-unavailable`（没有画布 ✓）⇒⇒ ⇒④
 */
export type ImageCaptureFailure =
  | 'rejected'
  | 'blank'
  | 'pagination-timeout'
  | 'canvas-unavailable';

/** 每一种自己一句 ✓ ⇒⇒ 错误消息与机器码一一对应 ✓ ⇒⇒ ⇒④ */
const CAPTURE_FAILURE_TEXTS: Record<ImageCaptureFailure, string> = {
  rejected: '图片导出：浏览器没有接受这份页面',
  blank: '图片导出：截图为空，已中止（不给白图）',
  'pagination-timeout': '图片导出：页面分页未完成',
  'canvas-unavailable': '图片导出：画布不可用',
};

/**
 * **捕获没成** ✓ ⇒⇒ 带上**是哪一种** ✓ ⇒⇒ 上层据此给机器码与一句人话 ✓ ⇒⇒ ⇒④
 */
export class ImageCaptureError extends Error {
  constructor(readonly reason: ImageCaptureFailure) {
    super(CAPTURE_FAILURE_TEXTS[reason]);
    this.name = 'ImageCaptureError';
  }
}

/**
 * **编码层没成** ✓ ⇒⇒ 与捕获层**分开** ⇒⇒ 机器码才指得到层 ✓ ⇒⇒ ⇒④
 *
 * **为什么与"编不出 AVIF"分开** ⇒⇒ 那一件是**环境事实**（这个浏览器编不出 ✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 用户改选 PNG 就能成 ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 这一件是**编码出了问题**（说好的 AVIF 给回来不是 AVIF ✓）⇒⇒ ⇒④
 * ⇒⇒ ⇒④ 不是用户的错 ⇒⇒ 换条件也没用 ⇒⇒ ⇒④
 */
export type ImageEncodeFailure = 'invalid-bytes' | 'encoder-unavailable';

/** 每一种自己一句 ✓ ⇒⇒ */
const ENCODE_FAILURE_TEXTS: Record<ImageEncodeFailure, string> = {
  'invalid-bytes': '图片导出：编码出来的字节不是目标格式',
  'encoder-unavailable': '图片导出：没有可用的编码器',
};

/** **编码层没成** ✓ ⇒⇒ 带上是哪一种 ✓ ⇒⇒ */
export class ImageEncodeError extends Error {
  constructor(readonly reason: ImageEncodeFailure) {
    super(ENCODE_FAILURE_TEXTS[reason]);
    this.name = 'ImageEncodeError';
  }
}

/**
 * **组装层没成** ✓ ⇒⇒ 字节有了 ⇒⇒ **产物文件**没组装出来 ✓ ⇒⇒ ⇒④
 *
 * **边界**：不负责编码 ✓ ⇒⇒ 不负责保存 ✓ ⇒⇒ ⇒④
 */
export type ImageAssemblyFailure = 'no-pages' | 'pack-failed';

/** 每一种自己一句 ✓ ⇒⇒ */
const ASSEMBLY_FAILURE_TEXTS: Record<ImageAssemblyFailure, string> = {
  'no-pages': '图片导出：没有可导出的页面',
  'pack-failed': '图片导出：产物组装失败',
};

/** **组装层没成** ✓ ⇒⇒ 带上是哪一种 ✓ ⇒⇒ */
export class ImageAssemblyError extends Error {
  constructor(readonly reason: ImageAssemblyFailure) {
    super(ASSEMBLY_FAILURE_TEXTS[reason]);
    this.name = 'ImageAssemblyError';
  }
}

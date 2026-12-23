import type {
  ArchiveManifestEntry,
  ExportHtmlArtifact,
  ImageAssemblyFailure,
  ImageCaptureFailure,
  ImageEncodeFailure,
} from '@marklflow/engine/model';
import {
  AvifUnsupportedError,
  ImageAssemblyError,
  ImageCaptureError,
  ImageEncodeError,
  ImagePageLimitError,
} from '@marklflow/engine/model';

import type {MessageCategory} from '../../messageCategories';
import type {ImageCodec, ImageScope} from '../exportFile';
import {requirePreparedArtifact, type ExportFormatPlugin} from '../plugin';
import {imageExportMeta} from './descriptors';

export {imageExportMeta};

/**
 * **导出图格式插件（`image-png` / `image-avif` / `image-pages-png` / `image-pages-avif`）** ✓ ⇒⇒
 *
 * **模型**：与 PDF 同源分页后经宿主捕获编码，走统一字节落盘（`INV-IMG-7` ✓），不共用打印对话框；
 * 页数超限判定留在捕获层（`INV-IMG-2` ✓），本插件承接预检分页计数、格式参数解析与私有错误机器码归类 ✓。
 */
export interface ImagePluginPorts {
  /**
   * **图片导出** ✓ ⇒⇒ 与 PDF 同源 ⇒⇒ “打印哪些，就截哪些” ✓ ⇒⇒
   *
   * **整篇一张** ⇒⇒ 上限五页 ⇒⇒ 超过即拒（不静默截断 ✓）⇒⇒
   * **每页一张** ⇒⇒ 打包成 ZIP ⇒⇒ ZIP 内命名 `<基名>_<三位页号>.<扩展名>` ✓ ⇒⇒
   */
  generateImage(
    artifact: ExportHtmlArtifact,
    options: {
      title: string;
      codec: ImageCodec;
      scope: ImageScope;
      quality: number;
    },
  ): Promise<Blob>;
  /** 可选分页图归档清单端口：与 `context.deliverArchive` 联用时实现原生零 `jszip` 流式装包 ✓。 */
  generateImagePageEntries?(
    artifact: ExportHtmlArtifact,
    options: {
      title: string;
      codec: ImageCodec;
      quality: number;
    },
  ): Promise<readonly ArchiveManifestEntry[]>;
  /** **这份文档有几页** ✓ ⇒⇒ 分页是**平台能力**（要 DOM ✓）⇒⇒ 经预检钩子供界面提前禁用超限整篇图 ✓。 */
  countPages?(artifact: ExportHtmlArtifact): Promise<number>;
}

/**
 * **捕获没成的四种** ⇒⇒ 各给各的机器码 ⇒⇒ 日志里分得开 ⇒⇒⇒④
 *
 * **分"能不能改条件"** ⇒⇒ 能 ⇒⇒ 那是**被挡住**（换个条件能成 ✓）⇒⇒⇒④
 * ⇒⇒ 不能 ⇒⇒ 那是**这次没成** ⇒⇒⇒④
 *
 * **出处**：`docs/reviews/image-export-capture-xml-2026-12-13.md` ⇒⇒⇒④
 */
const IMAGE_CAPTURE_FAILURES: Record<
  ImageCaptureFailure,
  {category: MessageCategory; message: string; blocked: boolean}
> = {
  rejected: {
    category: 'export-image-rejected',
    message: '导出图失败：这份内容无法转成图片',
    blocked: false,
  },
  blank: {
    category: 'export-image-blank',
    message: '导出图失败：这一页在图里是空的，请改用 PDF 导出',
    blocked: true,
  },
  'pagination-timeout': {
    category: 'export-image-pagination-timeout',
    message: '导出图失败：页面分页未完成，请稍后再试或改用 PDF 导出',
    blocked: true,
  },
  'canvas-unavailable': {
    category: 'export-image-canvas-unavailable',
    message: '导出图失败：浏览器没有可用的画布',
    blocked: false,
  },
};

/**
 * **编码层与组装层各有各的机器码** ⇒⇒ 定位指得到层 ⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §8（U5 ✓）⇒⇒⇒④
 */
const IMAGE_ENCODE_FAILURES: Record<
  ImageEncodeFailure,
  {category: MessageCategory; message: string}
> = {
  'invalid-bytes': {
    category: 'export-image-encode-failed',
    message: '导出图失败：编码出来的字节不是目标格式',
  },
  'encoder-unavailable': {
    category: 'export-image-encode-failed',
    message: '导出图失败：没有可用的编码器',
  },
};

const IMAGE_ASSEMBLY_FAILURES: Record<
  ImageAssemblyFailure,
  {category: MessageCategory; message: string}
> = {
  'no-pages': {
    category: 'export-image-assemble-failed',
    message: '导出图失败：没有可导出的页面',
  },
  'pack-failed': {
    category: 'export-image-assemble-failed',
    message: '导出图失败：产物组装失败',
  },
};

export function createImageExportPlugin(ports: ImagePluginPorts): ExportFormatPlugin {
  return {
    id: 'image',
    formats: ['image-png', 'image-avif', 'image-pages-png', 'image-pages-avif'],
    inputMode: 'prepared-html',
    meta: imageExportMeta,
    preflightCapabilities: ['page-count'],
    async preflight(context) {
      if (!ports.countPages) return {};
      const artifact = await context.prepare();
      return {pageCount: await ports.countPages(artifact)};
    },
    async execute(context) {
      const artifact = requirePreparedArtifact(context);
      // **两类"没成"不是崩溃** ⇒⇒ 各自给一句**可行动**的话 ⇒⇒
      // ⇒⇒ 页数超限 ⇒⇒ 告诉用户改用分页图 ✓ ⇒⇒ AVIF 编不出来 ⇒⇒
      // ⇒⇒ 告诉用户改选 PNG ✓ ⇒⇒ **都不自动退回** ✓ ⇒⇒
      try {
        // **编码与范围由产物自己说** ✓ ⇒⇒ 那张卡上的单选才不会被丢掉 ✓ ⇒⇒
        const codec: ImageCodec =
          context.format === 'image-avif' || context.format === 'image-pages-avif' ? 'avif' : 'png';
        const scope: ImageScope =
          context.format === 'image-pages-png' || context.format === 'image-pages-avif'
            ? 'pages'
            : 'whole';
        if (scope === 'pages' && ports.generateImagePageEntries && context.deliverArchive) {
          const entries = await ports.generateImagePageEntries(artifact, {
            title: context.file.baseName,
            codec,
            quality: context.document.options.imageQuality,
          });
          return await context.deliverArchive(entries);
        }
        return await context.deliverBytes(
          await ports.generateImage(artifact, {
            title: context.file.baseName,
            codec,
            scope,
            quality: context.document.options.imageQuality,
          }),
        );
      } catch (error) {
        // **两种"被挡住"各给各的机器码** ✓ ⇒⇒ 日志里分得开 ✓ ⇒⇒
        if (error instanceof ImagePageLimitError)
          return context.result(
            'blocked',
            `整篇一张限 ${error.limit} 页（本文 ${error.pages} 页），请改用分页图`,
            undefined,
            'export-page-limit',
          );
        if (error instanceof AvifUnsupportedError)
          return context.result(
            'blocked',
            '此浏览器不支持 AVIF 编码，请改选 PNG 后再导出',
            undefined,
            'export-avif-unsupported',
          );
        if (error instanceof ImageEncodeError) {
          const failure = IMAGE_ENCODE_FAILURES[error.reason];
          return context.result('failed', failure.message, undefined, failure.category);
        }
        if (error instanceof ImageAssemblyError) {
          const failure = IMAGE_ASSEMBLY_FAILURES[error.reason];
          return context.result('failed', failure.message, undefined, failure.category);
        }
        if (error instanceof ImageCaptureError) {
          // **捕获没成** ⇒⇒ 四种各给各的机器码 ⇒⇒ 日志里分得开 ⇒⇒⇒④
          const failure = IMAGE_CAPTURE_FAILURES[error.reason];
          return context.result(
            failure.blocked ? 'blocked' : 'failed',
            failure.message,
            undefined,
            failure.category,
          );
        }
        throw error;
      }
    },
  };
}

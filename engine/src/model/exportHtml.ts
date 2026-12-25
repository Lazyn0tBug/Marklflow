/** Canonical, serializable HTML export content. Source attachments are deliberately absent. */
import {z} from 'zod';
import {assetSchema} from './documentSchema';
import {PAPER_SIZE_NAMES} from './paperSizes';
const hash = z.string().regex(/^[a-f0-9]{64}$/);
/**
 * 导出阶段使用的文档三域字体栈与结构化首选字体名（由应用级三域字体配置解析传入）。
 * `sans` / `serif` / `mono` 用于 HTML / PDF 渲染变量，`primary*` 用于 DOCX 样式表直写，
 * 避免导出器反向对 CSS 字符串做脆弱子串匹配。
 */
export interface DocumentFontOverrides {
  readonly sans?: string | undefined;
  readonly serif?: string | undefined;
  readonly mono?: string | undefined;
  readonly primarySans?: string | undefined;
  readonly primarySerif?: string | undefined;
  readonly primaryMono?: string | undefined;
}

export const exportDocumentFontsSchema = z
  .object({
    body: z.string().min(1).max(64),
    code: z.string().min(1).max(64),
  })
  .strict()
  .readonly();
export type ExportDocumentFonts = z.infer<typeof exportDocumentFontsSchema>;

export const exportHtmlSchema = z
  .object({
    schemaVersion: z.literal(1),
    source: z
      .object({
        documentId: z.string().min(1),
        revision: z.number().int().nonnegative(),
        mdHash: hash,
        renderConfigVersion: hash,
        // **引擎身份入指纹** ✓（§3.1 第 2 件 ✓）：与配置哈希分开——那是"这次怎么渲的"，这是"哪个引擎渲的" ✓。
        engineVersion: z.number().int().nonnegative(),
      })
      .readonly(),
    meta: z
      .object({
        title: z.string(),
        author: z.string().optional(),
        createdAt: z.string(),
        updatedAt: z.string(),
        tags: z.array(z.string()).readonly().optional(),
        // **出自 YAML 头** ⇒⇒ 文档容器没有这两项 ⇒⇒ 没写就没有 ⇒④
        date: z.string().optional(),
        lang: z.string().optional(),
      })
      .readonly(),
    html: z.string().max(50 * 1024 * 1024),
    presentation: z
      .object({
        css: z.string(),
        variables: z.record(z.string(), z.string()).readonly(),
        fonts: exportDocumentFontsSchema.optional(),
        page: z
          .object({
            size: z.enum(PAPER_SIZE_NAMES),
            margins: z
              .object({top: z.number(), right: z.number(), bottom: z.number(), left: z.number()})
              .readonly(),
          })
          .readonly(),
      })
      .readonly(),
    mathMode: z.enum(['mathml', 'svg']),
    assets: z.array(assetSchema.readonly()).max(128).readonly(),
    diagnostics: z
      .array(
        z
          .object({
            nodeId: z.string(),
            message: z.string(),
            severity: z.enum(['error', 'warning']),
            contentKind: z.literal('author-mathml').optional(),
          })
          .readonly(),
      )
      .readonly(),
  })
  .strict()
  .readonly();
export type ExportHtmlArtifact = z.infer<typeof exportHtmlSchema>;

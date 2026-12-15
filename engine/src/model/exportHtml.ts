/** Canonical, serializable HTML export content. Source attachments are deliberately absent. */
import {z} from 'zod';
import {assetSchema} from './documentSchema';
import {PAPER_SIZE_NAMES} from './paperSizes';
const hash = z.string().regex(/^[a-f0-9]{64}$/);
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

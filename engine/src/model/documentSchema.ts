import {z} from 'zod';
import {themeSchema} from './themeSchema';
export const DOCUMENT_TITLE_MAX = 1000;
export const DOCUMENT_MARKDOWN_MAX = 10 * 1024 * 1024;

/**
 * **图片导出的默认编码质量** ✓ ⇒⇒ 与 `ravif` 的默认值一致 ✓ ⇒⇒
 *
 * **放在这里而不是 `document.ts`** ✓ ⇒⇒ `document.ts` 要用这里的标题上限 ✓ ⇒⇒
 * ⇒⇒ 两边互引会绕成环 ⇒⇒ 而模块初始化时用到的常量**不能在环里** ✓ ⇒⇒
 * ⇒⇒ （否则浏览器里那条常量还在"声明之前" ⇒⇒ 打包后直接报错 ✓ ⇒⇒）⇒⇒
 */
export const IMAGE_QUALITY_DEFAULT = 80;
export const assetSchema = z
  .object({
    source: z
      .string()
      .max(15 * 1024 * 1024)
      .refine((v) => v.startsWith('data:') || v.length <= 4096),
    /** **通用读取的允许集** ✓（设计《本地资源支持》§7.2 ✓）：位图 + SVG ⇒⇒ 不是一张固定位图清单 ✓。 */
    mime: z.enum([
      'image/png',
      'image/jpeg',
      'image/gif',
      'image/webp',
      'image/avif',
      'image/svg+xml',
      // **mime 枚举与三处判形正则同步** ✓（见 data 字段注释 ✓）。
    ]),
    bytes: z
      .number()
      .int()
      .min(0)
      .max(10 * 1024 * 1024),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    // **判形正则与 htmlRules（safeUrl）/ documentAssets（decodeImage）三处同步** ✓
    // ⇒⇒ 不建共享模块（环与 zod 双实例症状实测过 ✓）⇒⇒ 由 check-character-operations 对账盯住 ✓。
    data: z
      .string()
      .max(15 * 1024 * 1024)
      .regex(/^data:image\/(png|jpeg|gif|webp|avif|svg\+xml);base64,[a-z0-9+/=]+$/i),
    license: z.string().max(2048).optional(),
  })
  .transform(({license, ...asset}) => ({...asset, ...(license === undefined ? {} : {license})}));
const date = z
  .string()
  .max(100)
  .refine((v) => Number.isFinite(Date.parse(v)));
// 未建模的字段原样保留：别处的构建写下的记录在下一次保存时不应被静默剥掉。
export const documentSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().min(1).max(256),
    revision: z.number().int().min(0),
    markdown: z.string().max(DOCUMENT_MARKDOWN_MAX),
    meta: z
      .object({
        title: z.string().max(DOCUMENT_TITLE_MAX),
        author: z.string().max(DOCUMENT_TITLE_MAX).optional(),
        createdAt: date,
        updatedAt: date,
        tags: z.array(z.string().max(100)).max(100).optional(),
      })
      .passthrough()
      .transform(({author, tags, ...meta}) => ({
        ...meta,
        ...(author === undefined ? {} : {author}),
        ...(tags === undefined ? {} : {tags}),
      })),
    theme: themeSchema,
    options: z.object({
      syntaxProfile: z.literal('commonmark-gfm-v1'),
      mathMode: z.enum(['mathml', 'svg']),
      /** 旧文档没有这个字段 ⇒⇒ default 兜住 ✓ ⇒⇒ 不因此拒绝老数据 ✓ */
      imageQuality: z.number().int().min(0).max(100).default(IMAGE_QUALITY_DEFAULT),
    }),
    assets: z.array(assetSchema).max(128).optional(),
  })
  .passthrough()
  .transform(({assets, ...doc}) => ({...doc, ...(assets === undefined ? {} : {assets})}));

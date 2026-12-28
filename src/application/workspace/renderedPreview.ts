import {z} from 'zod';
import {markdownSummarySchema} from '@marklflow/engine/parse';

import {validateMarkdownWorkerArtifact} from './markdownPreviewValidation';
import type {PreviewArtifactValidator} from './previewActivation';
export const renderedPreviewSchema = z
  .object({
    schemaVersion: z.literal(1),
    kind: z.enum(['preview.flow', 'preview.a4']),
    html: z.string(),
    css: z.string(),
    total: z.number().int().nonnegative(),
    parse: markdownSummarySchema,
    /** **渲染诊断随工件走** ✓：**横幅不进 html** ✓ ⇒⇒ 缓存恢复后状态台仍有数据 ✓；
     * 可选 ⇒⇒ 旧缓存工件照常解析 ✓（2026-12-23 设计 ✓）。 */
    diagnostics: z
      .array(
        z.object({
          nodeId: z.string(),
          message: z.string(),
          severity: z.enum(['error', 'warning']),
          contentKind: z.enum(['author-mathml']).optional(),
        }),
      )
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      (value.kind === 'preview.a4' && value.total < 1) ||
      (value.kind === 'preview.flow' && value.total !== 0)
    )
      context.addIssue({code: 'custom', message: 'Invalid rendered preview page count'});
  });
export type RenderedPreview = z.infer<typeof renderedPreviewSchema>;
export const validateRenderedPreview: PreviewArtifactValidator = (submission, artifact) => {
  if (artifact.mediaType !== 'application/json')
    throw new Error('Invalid rendered preview envelope');
  const value = renderedPreviewSchema.parse(JSON.parse(artifact.content));
  if (value.kind !== submission.cacheKey.previewKind) throw new Error('Preview mode mismatch');
  validateMarkdownWorkerArtifact(submission, {...artifact, content: JSON.stringify(value.parse)});
  if (submission.document.markdown.trim() && !value.html.trim())
    throw new Error('Incomplete rendered preview');
  return undefined;
};

/**
 * **预览滚动比** ✓（读数：版面读数清单第 7 条 ✓ 量法 = CSSOM View ✓）。
 *
 * **它在测量层的原因** ✓（`INV-WB-10` ✓）：上层不许自己量版面 ✓——
 * `scrollTop / scrollHeight / clientHeight` 这三下都归这里 ✓ 上层只拿比值 ✓。
 */
export function previewScrollRatio(preview: Element): number {
  const range = preview.scrollHeight - preview.clientHeight;
  return range > 0 ? preview.scrollTop / range : 0;
}

import {createHash} from 'node:crypto';
import {expect, type Page} from '@playwright/test';

/**
 * 端到端的**预览测试对象** ✓（与 `editor.ts` 同一模式 ⇒⇒ 用例只经这里等预览 ✓）。
 *
 * **它回答的问题** ✓：预览此刻显示的是**不是这一份 md** ✓。
 *
 * **为什么不能只等 `data-render-state=ready`** ✓：正文编辑走尾沿防抖（§8B V1 ✓）
 * ⇒⇒ 编辑之后、产物切换之前，预览还显示上一份内容 ✓ ⇒⇒ 那段时间 state 仍是 ready ✓
 * ⇒⇒ 只看 state 的等待会在**旧内容**上放行 ✓ ⇒⇒ 后面的滚动与量测全落在旧文档上 ✓
 * ⇒⇒（2026-12-23 整档 e2e 的 9 个 `Missing source node` 就是这么来的 ✓）
 * ⇒⇒ 应用自己也是这么判的 ✓（`App.tsx` 的 `previewContentSynced`：state + 内容身份 ✓）⇒⇒④
 *
 * **量法是标准的** ✓：内容身份 = md 的 SHA-256（UTF-8，无归一化 ✓）
 * ⇒⇒ 与应用的 `markdownSha256`（`src/application/tasks/previewIdentity.ts`）同一个值 ✓
 * ⇒⇒ 预览容器把它放在 `data-md-hash` ✓（流式在 `article` 上、分页在容器上 ✓）。
 */

/** 与应用同一把尺 ✓：`markdownSha256` 的测试侧镜像 ✓（改一处就要改另一处 ✓）。 */
export function markdownSha256(markdown: string): string {
  return createHash('sha256').update(markdown, 'utf8').digest('hex');
}

/**
 * 等 `[data-view=html]` 里的预览显示的就是 `markdown` 这份内容 ✓：
 * 元素带着这份 md 的 `data-md-hash`，且它的状态属性（流式 `data-render-state` / 分页 `data-pagination-state`）为 ready ✓。
 */
export async function previewShows(
  page: Page,
  markdown: string,
  options?: {timeout?: number},
): Promise<void> {
  const hash = markdownSha256(markdown);
  await expect
    .poll(
      async () =>
        await page.evaluate((mdHash) => {
          const element = document.querySelector(
            '[data-view=html] [data-md-hash="' + mdHash + '"]',
          );
          if (!element) return false;
          const state =
            element.getAttribute('data-render-state') ??
            element.getAttribute('data-pagination-state');
          return state === 'ready';
        }, hash),
      {timeout: options?.timeout ?? 30_000},
    )
    .toBe(true);
}

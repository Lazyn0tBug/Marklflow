/**
 * **分页预览的页内溢出** ✓ ⇒⇒ 逐页量 ⇒⇒ 超了报出来 ⇒⇒ ⇒④
 *
 * **为什么** ⇒⇒ 屏外分页 ⇒⇒ 字符串注回预览 ⇒⇒ 显示出来的那份**没人检查过** ⇒⇒ ⇒④
 * ⇒⇒ 两处的排版环境一旦不同（字体、容器宽、纸张）⇒⇒ 页内就会溢出 ⇒⇒ 没人知道 ⇒⇒ ⇒④
 * ⇒⇒ 原则 §2 第 5 条：**生成之后要感知** ⇒⇒ ⇒④
 *
 * **怎么算溢出** ⇒⇒ 页内容区是固定的 ⇒⇒ 里面的东西超出那个盒子就是溢出 ⇒⇒ ⇒④
 * ⇒⇒ 量的是**子节点相对内容区的伸出量** ⇒⇒ 不猜规则 ⇒⇒ ⇒④
 *
 * **为什么不用 `scrollHeight`** ⇒⇒ Paged.js 自己把内容切好并裁剪 ⇒⇒ 内容区永远"不溢出" ⇒⇒ ⇒④
 * ⇒⇒ 那样量出来永远是 0 ⇒⇒ 等于没量 ⇒⇒ ⇒④
 */

/** **页内容区** ⇒⇒ Paged.js 的类名 ⇒⇒ ⇒④ */
const PAGE_CONTENT = '.pagedjs_page_content';

/** **量一页** ⇒⇒ 子节点相对内容区伸出了多少 ⇒⇒ ⇒④ */
export function pageOverflow(content: HTMLElement): number {
  const box = content.getBoundingClientRect();
  let bottom = -Infinity,
    top = Infinity,
    right = -Infinity,
    left = Infinity;
  for (const child of content.children) {
    const rect = child.getBoundingClientRect();
    /** **没有盒子** ⇒⇒ 它不占地方 ⇒⇒ 不算 ⇒⇒ ⇒④ */
    if (!rect.height && !rect.width) continue;
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.bottom);
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
  }
  if (!Number.isFinite(bottom)) return 0;
  return Math.max(0, bottom - box.bottom, box.top - top, right - box.right, box.left - left);
}

/**
 * **哪些页溢出了** ✓ ⇒⇒ 页码从 1 起 ⇒⇒ ⇒④
 *
 * **为什么页码从 1** ⇒⇒ 人看的是"第几页" ⇒⇒ ⇒④
 */
export function overflowingPages(root: HTMLElement): number[] {
  const pages: number[] = [];
  const contents = root.querySelectorAll<HTMLElement>(PAGE_CONTENT);
  contents.forEach((content, index) => {
    if (pageOverflow(content) > 0.5) pages.push(index + 1);
  });
  return pages;
}

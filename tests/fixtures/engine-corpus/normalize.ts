/**
 * **语料对拍的归一化** ✓：**宿主决定的量不属于契约** ✓ ⇒⇒ 换成固定记号再比对 ✓。
 *
 * **为什么要有这一份** ✓：单测面（`tests/unit/engine-corpus.test.ts` ✓）与端到端面
 * （`tests/e2e/engine-corpus-export.spec.ts` ✓）拍的是**同一批契约** ✓ ⇒⇒ 归一化也得是同一份 ✓
 * ⇒⇒ 否则"两面拍的是同一契约"这句话就是假的 ✓（spec 注释里那句话要算数 ✓）。
 *
 * **两类宿主决定的量** ✓：
 *
 * 1. **随机值** ✓：nonce ✓ ⇒⇒ 每次渲染都不同 ✓ ⇒⇒ 它不是行为 ✓ ⇒⇒ 换成固定记号 ✓。
 * 2. **宿主字体决定的量** ✓：mermaid 的节点尺寸来自**宿主对标签文字的实测** ✓
 *    （`engine/src/render/mermaidRender.ts` 的 `fontFamily: 'system-ui'` ✓）
 *    ⇒⇒ 同一份图在两台机器上**几何不同** ✓ ⇒⇒ 把几何钉进金样 ⇒⇒ 金样只在写它的那台机器上成立 ✓
 *    ⇒⇒ 而那不是契约 ✓ ⇒⇒ 是**那台机器的快照** ✓ ⇒⇒ 换掉 ✓。
 *
 * **只动 mermaid 图** ✓：作者自己写的 SVG（`data-mf-author-html="true"` ✓）是**源码** ✓
 * ⇒⇒ 它的几何是作者定的 ✓ ⇒⇒ 那是契约的一部分 ✓ ⇒⇒ 不动 ✓。
 * 其它图形器（`data-mf-diagram="dot"` ✓）的布局是**确定性**的 ✓ ⇒⇒ 不动 ✓。
 *
 * **边界画在哪** ✓：**几何**归一化 ✓ ⇒⇒ **结构、标签文字、颜色、id、图形种类**都留着 ✓
 * ⇒⇒ "图还在不在、节点几个、边连谁、标签写的是什么"照样是逐字节的契约 ✓。
 */

/** **宿主字体决定的几何量** ✓：这些属性的值由实测得出 ✓ ⇒⇒ 跨机器会变 ✓。 */
const HOST_GEOMETRY_ATTRIBUTES = [
  'viewBox',
  'd',
  'points',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'width',
  'height',
  'transform',
  'data-points',
] as const;

/**
 * **mermaid 图那一段** ✓ ⇒⇒ 只在它里面做几何归一化 ✓。
 *
 * **为什么用标记选而不是"看见 svg 就改"** ✓：作者写的 SVG 也在里面 ✓
 * ⇒⇒ 无差别地改 ⇒⇒ 把作者定的几何也抹掉 ✓ ⇒⇒ 抹掉的是契约 ✓。
 */
const MERMAID_FIGURE = /(<figure\b[^>]*\bdata-mf-diagram="mermaid"[^>]*>)([\s\S]*?)(<\/figure>)/g;

/** **nonce 归一化** ✓：随机值不属于契约 ✓。 */
function normalizeNonce(html: string): string {
  return html.replaceAll(/data-mf-origin="[^"]*"/g, 'data-mf-origin="«nonce»"');
}

/** **几何归一化** ✓：只作用于 mermaid 图 ✓。 */
function normalizeMermaidGeometry(html: string): string {
  return html.replace(MERMAID_FIGURE, (_match, open: string, body: string, close: string) => {
    let inner = body;
    for (const name of HOST_GEOMETRY_ATTRIBUTES) {
      // **只认带空白的那个属性名** ✓ ⇒⇒ `stroke-width` ✓、`markerWidth` ✓ 都不会被误伤 ✓。
      inner = inner.replaceAll(new RegExp(`(\\s${name}=")[^"]*(")`, 'g'), `$1«${name}»$2`);
    }
    // **测宽的读数** ✓：mermaid 把量出来的宽度写进 `max-width` ✓ ⇒⇒ 同一个理由 ✓。
    inner = inner.replaceAll(/(max-width:\s*)[0-9.]+(px)/g, '$1«width»$2');
    return open + inner + close;
  });
}

/** **对拍前的那一道** ✓：两个面都用它 ✓。 */
export function normalizeCorpusHtml(html: string): string {
  return normalizeMermaidGeometry(normalizeNonce(html));
}

/**
 * **图量出来的宽度** ✓ ⇒⇒ 剥掉之前先把它取出来 ✓。
 *
 * **为什么要单独取** ✓：**"测宽"是能力** ✓ ⇒⇒ 那道门要问的是"它量到了吗" ✓
 * ⇒⇒ 而不是"它是多少" ✓ ⇒⇒ 多少随字体变 ✓ ⇒⇒ 那不是契约 ✓。
 *
 * @returns 宽度（CSS 像素）✓；量不到时是 `null` ✓。
 */
export function measuredDiagramWidth(html: string): number | null {
  const match = /<figure\b[^>]*\bdata-mf-diagram="mermaid"[^>]*>[\s\S]*?max-width:\s*([0-9.]+)px/.exec(
    html,
  );
  if (!match?.[1]) return null;
  const width = Number(match[1]);
  return Number.isFinite(width) ? width : null;
}

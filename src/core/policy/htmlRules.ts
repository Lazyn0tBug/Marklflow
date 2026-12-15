import {parse, walk, generate, lexer} from 'css-tree';
// Cover presentation MathML, including orphan nodes removed by HTML sanitization.
export const AUTHOR_MATHML_SELECTOR =
  'math,menclose,merror,mfenced,mfrac,mglyph,mi,mlabeledtr,mmultiscripts,mn,mo,mover,mpadded,mphantom,mroot,mrow,ms,mspace,msqrt,mstyle,msub,msup,msubsup,mtable,mtd,mtext,mtr,munder,munderover,mprescripts,maction,maligngroup,malignmark,mlongdiv,mscarries,mscarry,msgroup,mstack,msline,msrow,semantics,annotation,annotation-xml,none';
// The generated semantic layer carries the formula source beside its structure; outputs read it, never reparse the source.
export const MATHML_SOURCE_ENCODING = 'application/x-tex';
export const MATHML_NAMESPACE = 'http://www.w3.org/1998/Math/MathML';
export function escapeHtml(v: string): string {
  return v.replace(
    /[&<>"']/g,
    (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!,
  );
}
export function safeUrl(value: string, image = false): boolean {
  const v = value.trim();
  // **控制字符要挡** ✓ ⇒⇒ 那是 URL 注入的路子 ✓ ⇒⇒ 这一条就是查它的 ✓ ⇒⇒⇒④
  // oxlint-disable-next-line no-control-regex -- 这一条**就是**查控制字符的 ⇒⇒ 正是它要报的那个 ✓
  if (/[\u0000-\u0020\u007f]/.test(v)) return false;
  if (v.startsWith('#')) return true;
  // **image 分支放行内联后的新形式** ✓（设计《本地资源支持》§7.3 ✓）：
  // SVG 通用读取 ⇒⇒ 内联为 `data:image/svg+xml;base64,…` ⇒⇒ 不放行 ⇒⇒ **读到了但渲染不出来** ✓。
  if (
    image &&
    /^data:image\/(png|jpeg|gif|webp|avif|svg\+xml);base64,[a-z0-9+/=]+$/i.test(v)
  )
    return true;
  if (image && /^blob:https?:\/\//i.test(v)) return true;
  if (/^(https?:|mailto:)/i.test(v)) return image ? /^https?:/i.test(v) : true;
  return !/^[a-z][\w+.-]*:|^\/\//i.test(v);
}
const styles = new Set([
  'text-align',
  'vertical-align',
  'display',
  'width',
  'height',
  'max-width',
  'min-width',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'line-height',
  'color',
  'background-color',
  'margin',
  'margin-top',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'padding',
  'overflow',
  'overflow-x',
  'white-space',
  'fill',
  'stroke',
  'stroke-width',
  'opacity',
]);
export function cleanStyle(value: string): string {
  try {
    const tree = parse(value, {context: 'declarationList'}),
      out: string[] = [];
    if (tree.type !== 'DeclarationList') return '';
    tree.children.forEach((n) => {
      if (n.type !== 'Declaration' || !styles.has(n.property.toLowerCase()) || n.important) return;
      let valid = true;
      walk(n.value, (x) => {
        if (
          x.type === 'Url' ||
          x.type === 'Raw' ||
          (x.type === 'Function' && /^(var|env|expression|attr)$/i.test(x.name))
        )
          valid = false;
      });
      if (valid && lexer.matchProperty(n.property, n.value).matched) out.push(generate(n));
    });
    return out.join(';');
  } catch {
    return '';
  }
}
export function documentColor(value: string): string {
  if (!/^#[\da-f]{3,8}$/i.test(value) && !/^rgba?\(/i.test(value))
    throw new Error('文档颜色必须使用 HEX/RGB');
  const tree = parse(value, {context: 'value'});
  if (!lexer.matchProperty('color', tree).matched) throw new Error('文档颜色无效');
  let invalid = false;
  walk(tree, (n) => {
    if (n.type === 'Url' || n.type === 'Raw' || (n.type === 'Function' && !/^rgba?$/i.test(n.name)))
      invalid = true;
  });
  if (invalid) throw new Error('文档颜色无效');
  return generate(tree);
}
/** Rewrite fragment references with CSS parsing, including quoted URL() and escaped identifiers. */
export function rewriteFragments(
  value: string,
  ids: Map<string, string>,
  attribute: string,
): string {
  const lookup = (id: string): string | undefined => {
    const exact = ids.get(id);
    if (exact !== undefined) return exact;
    try {
      return ids.get(decodeURIComponent(id));
    } catch {
      return undefined;
    }
  };
  if (['href', 'xlink:href', 'xLinkHref'].includes(attribute) && value.startsWith('#'))
    return '#' + (lookup(value.slice(1)) ?? value.slice(1));
  if (['aria-labelledby', 'aria-describedby'].includes(attribute))
    return value
      .split(/\s+/)
      .map((id) => ids.get(id) || id)
      .join(' ');
  if (
    ![
      'fill',
      'stroke',
      'filter',
      'clip-path',
      'clipPath',
      'mask',
      'marker-start',
      'marker-mid',
      'marker-end',
      'markerStart',
      'markerMid',
      'markerEnd',
      'style',
    ].includes(attribute)
  )
    return value;
  try {
    const tree = parse(value, {context: attribute === 'style' ? 'declarationList' : 'value'});
    let changed = false;
    walk(tree, (n) => {
      if (n.type === 'Url' && n.value.startsWith('#') && ids.has(n.value.slice(1))) {
        n.value = '#' + ids.get(n.value.slice(1));
        changed = true;
      }
    });
    return changed ? generate(tree) : value;
  } catch {
    return value;
  }
}

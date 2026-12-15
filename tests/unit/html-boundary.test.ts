import {expect, it} from 'vitest';
import {
  safeUrl,
  cleanStyle,
  documentColor,
  rewriteFragments,
} from '@marklflow/engine/src/policy/htmlRules';
import {sanitizeDocumentHtml} from '@marklflow/engine/src/render/htmlPolicy';

/**
 * **外来 HTML 的边界规则** ✓ ⇒⇒
 *
 * **这一组量的是"别人写的 HTML 进得来什么"** ✓ ⇒⇒⇒④
 * ⇒⇒ 这一层是**纯规则** ⇒⇒ 没有替身 ⇒⇒ 跑的就是真实现 ✓ ⇒⇒⇒④
 * ⇒⇒ 净化那一层跑的是**真的 DOMPurify** ✓ ⇒⇒ 那是真浏览器里也是它 ✓ ⇒⇒⇒④
 *
 * **为什么重要** ⇒⇒ 这一道门是**外来内容**与**本应用**之间的那一条 ⇒⇒⇒④
 * ⇒⇒⇒④ 它松一分 ⇒⇒ 别人的文档就能在本应用里跑脚本 ⇒⇒⇒④
 *
 * **出处**：`docs/contracts/html-boundary.json` ✓ ⇒⇒⇒④
 */

/** **新 id 从旧 id 怎么来** ⇒⇒ 这一层拿到的是**一张对照表** ✓ ⇒⇒⇒④ */
const ids = new Map([
  ['old', 'new'],
  ['a', 'A'],
]);

it('INV-HTML-1 lets only the listed URL shapes through', () => {
  // **契约 `INV-HTML-1`** ⇒⇒ 放行的那几种 ✓ ⇒⇒⇒④
  for (const value of [
    '#frag',
    'https://x.test/a',
    'http://x.test',
    'mailto:a@b.test',
    '/rel/a',
    'rel/a',
    './a',
  ])
    expect(safeUrl(value)).toBe(true);
  // **拒绝的那几种** ⇒⇒ 每一个都是一条真实存在的绕过路子 ✓ ⇒⇒⇒④
  for (const value of [
    'javascript:alert(1)',
    ' javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<b>',
    'vbscript:x',
    'file:///etc/passwd',
    '//evil.test/x',
    'blob:https://x.test/id',
    'data:image/png;base64,AAA',
    'data:image/svg+xml;base64,AAA',
  ])
    expect(safeUrl(value)).toBe(false);
  // **图片才放行那两种自带字节的** ⇒⇒ 非图片不放 ⇒⇒⇒④
  expect(safeUrl('data:image/png;base64,AAA', true)).toBe(true);
  expect(safeUrl('blob:https://x.test/id', true)).toBe(true);
  // **内联后的 SVG 过得了净化器** ✓（设计《本地资源支持》§7.3、M6-15 ✓）：
  // 安全依据是**读后净化**（§7.2 ✓），不是 URI 形态 ⇒⇒ 不放行 ⇒⇒ "读到了但渲染不出来" ✓。
  expect(safeUrl('data:image/svg+xml;base64,AAA', true)).toBe(true);
  // **图片也不放行 mailto** ⇒⇒⇒④
  expect(safeUrl('mailto:a@b.test', true)).toBe(false);
});

it('INV-HTML-2 keeps only the whitelisted style declarations', () => {
  // **契约 `INV-HTML-2`** ⇒⇒ 白名单里的留着 ✓ ⇒⇒⇒④
  expect(cleanStyle('text-align:right')).toBe('text-align:right');
  expect(cleanStyle('display:flex')).toBe('display:flex');
  // **白名单外的去掉** ⇒⇒ 剩下的照原样拼回 ✓ ⇒⇒⇒④
  expect(cleanStyle('text-align:right;position:fixed')).toBe('text-align:right');
  expect(cleanStyle('position:fixed')).toBe('');
  // **`!important` 整条去掉** ⇒⇒⇒④
  expect(cleanStyle('color:red !important')).toBe('');
  // **能拿到别处的值的一律去掉** ⇒⇒ `url()` ✓、`var()` ✓ ⇒⇒⇒④
  expect(cleanStyle('background:url(https://x)')).toBe('');
  expect(cleanStyle('width:var(--x)')).toBe('');
  // **一句里有一条不许的，那一条去掉，其余留着** ⇒⇒⇒④
  expect(cleanStyle('text-align:right;background:url(https://x)')).toBe('text-align:right');
  // **整段坏掉 ⇒⇒ 一句都不留** ⇒⇒⇒④
  expect(cleanStyle('nonsense')).toBe('');
});

it('INV-HTML-3 takes only HEX and RGB as a color', () => {
  // **契约 `INV-HTML-3`** ⇒⇒ 认得的两种 ✓ ⇒⇒⇒④
  expect(documentColor('#0d9488')).toBe('#0d9488');
  expect(documentColor('#abc')).toBe('#abc');
  expect(documentColor('rgb(1,2,3)')).toBe('rgb(1,2,3)');
  expect(documentColor('rgba(1,2,3,.5)')).toBe('rgba(1,2,3,.5)');
  // **认不得的抛错** ⇒⇒ 不是改写成别的东西 ⇒⇒⇒④
  for (const value of [
    'red',
    'oklch(50% .1 2)',
    'rgb(var(--x))',
    'red;}</style><script>x</script>',
  ])
    expect(() => documentColor(value)).toThrow();
});

it('INV-HTML-4 rewrites fragment references to the new ids', () => {
  // **契约 `INV-HTML-4`** ⇒⇒ 认得出的改了 ✓ ⇒⇒⇒④
  expect(rewriteFragments('#old', ids, 'href')).toBe('#new');
  expect(rewriteFragments('#old', ids, 'xlink:href')).toBe('#new');
  expect(rewriteFragments('url(#old)', ids, 'fill')).toBe('url(#new)');
  expect(rewriteFragments('background:url(#old)', ids, 'style')).toBe('background:url(#new)');
  expect(rewriteFragments('old a', ids, 'aria-labelledby')).toBe('new A');
  // **认不出的原样留下** ⇒⇒ 改不成的样子不许是空 ⇒⇒⇒④
  expect(rewriteFragments('#missing', ids, 'href')).toBe('#missing');
  expect(rewriteFragments('url(#missing)', ids, 'fill')).toBe('url(#missing)');
  expect(rewriteFragments('old missing', ids, 'aria-describedby')).toBe('new missing');
  // **不归它管的属性不动** ⇒⇒⇒④
  expect(rewriteFragments('#old', ids, 'data-x')).toBe('#old');
  // **外链不动** ⇒⇒⇒④
  expect(rewriteFragments('url("https://x")', ids, 'fill')).toBe('url("https://x")');
});

it('INV-HTML-5 leaves semantics, formulas and shapes behind and nothing else', () => {
  // **契约 `INV-HTML-5`** ⇒⇒ 这一层跑的是**真的净化器** ✓ ⇒⇒⇒④
  const html = sanitizeDocumentHtml(
    '<figure><figcaption>说明</figcaption></figure>' +
      '<a href="javascript:bad()">链接</a>' +
      '<iframe srcdoc="bad"></iframe>' +
      '<style>body{display:none}</style>' +
      '<script>bad()</script>' +
      '<p class="evil mf-columns" style="position:fixed;color:red" onclick="bad()">正文</p>' +
      '<math><mfrac><mn>1</mn><mn>2</mn></mfrac></math>' +
      '<svg><path d="M0 0L1 1"/></svg>',
  );
  const root = document.createElement('div');
  root.innerHTML = html;
  // **能跑的与能嵌的都该没有** ⇒⇒⇒④
  expect(root.querySelector('script, iframe, style')).toBeNull();
  expect(root.querySelector('[onclick]')).toBeNull();
  // **`javascript:` 的链接没有 href** ⇒⇒⇒④
  expect(root.querySelector('a')?.hasAttribute('href')).toBe(false);
  // **语义、公式、图形还在** ⇒⇒⇒④
  expect(root.querySelector('figcaption')?.textContent).toBe('说明');
  expect(root.querySelector('math mfrac')).not.toBeNull();
  expect(root.querySelector('svg path')).not.toBeNull();
  // **作者的类名只留注册过的那几个** ⇒⇒⇒④
  expect(root.querySelector('p')?.getAttribute('class')).toBe('mf-columns');
  // **样式里只剩白名单那几条** ⇒⇒⇒④
  expect(root.querySelector('p')?.getAttribute('style')).toBe('color:red');
});

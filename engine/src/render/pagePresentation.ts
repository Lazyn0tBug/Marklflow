import type {ThemeSpec} from '../model/document';
import {PAPER_SIZES, type PaperSize} from '../model/paperSizes';

/**
 * **打印样式要什么** ✓ ⇒⇒ `.no-print` 那条规则由这里决定 ⇒⇒⇒④
 *
 * **为什么要有开关** ⇒⇒ 导出要它（打印时藏起界面元素）⇒⇒ 分页不要它 ⇒⇒⇒④
 * ⇒⇒ 以前分页那一路是**改写**样式表把它删掉 ⇒⇒ 改写 ⇒⇒ 多一个 CSS 解析器 ⇒⇒ 多一套规则 ⇒⇒⇒④
 * ⇒⇒ 改成"生成时不产出" ⇒⇒ 解析器与改写都不需要了 ⇒⇒⇒④
 */
export interface PageCssOptions {
  /** **打印时藏起 `.no-print`** ✓ ⇒⇒ 默认是 ⇒⇒ 导出用它 ⇒⇒⇒④ */
  readonly printHidesUI?: boolean;
}

export function pageCss(
  m: Readonly<ThemeSpec['margins']>,
  paperSize: PaperSize = 'A4',
  options: PageCssOptions = {},
): string {
  const paper = PAPER_SIZES[paperSize];
  const hidesUI = options.printHidesUI ?? true;
  return (
    '@page{size:' +
    paperSize +
    ';margin:' +
    m.top +
    'mm ' +
    m.right +
    'mm ' +
    m.bottom +
    'mm ' +
    m.left +
    'mm;@bottom-center{content:counter(page)}}' +
    '@media print{.mf-document-shell{max-width:none!important;margin:0!important;padding:0!important}.mf-doc{padding:0!important}.mf-doc{--mf-paper:#fff!important;--mf-ink:#1f2937!important;--mf-doc-ink:#1f2937!important}.mf-doc .mf-table-scroll,.mf-doc .mf-math,.mf-doc .mf-diagram,.mf-doc math[display=block]{overflow:visible}.mf-doc pre{white-space:pre-wrap;overflow-wrap:anywhere;overflow:visible}.mf-doc thead{display:table-header-group}.mf-doc tr{break-inside:avoid}.mf-doc h1,.mf-doc h2,.mf-doc h3{break-after:avoid}.mf-doc p{orphans:3;widows:3}' +
    (hidesUI ? '.no-print{display:none!important}' : '') +
    '}' +
    '.mf-doc .mf-diagram svg,.mf-doc .mf-math svg,.mf-doc img{object-fit:contain;max-height:' +
    (paper.heightMm - m.top - m.bottom - 10) +
    'mm}.mf-doc .mf-page-break{break-after:page;page-break-after:always;border:0}.mf-doc details{display:block}'
  );
}

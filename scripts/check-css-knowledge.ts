import {readdir, readFile} from 'node:fs/promises';
import {extname, join, sep} from 'node:path';

/**
 * **JS 里不许有 CSS 的知识** ✓ ⇒⇒ 结构检查 ⇒⇒⇒④
 * （《测量，不复刻》§2、§4 末尾的门禁 ✓）
 *
 * **为什么要有这道门** ⇒⇒ 位置、尺寸、断行、分页由浏览器决定 ⇒⇒⇒④
 * ⇒⇒ JS 里每多一份"CSS 的知识"，就多一处会与真的那个不一致 ⇒⇒⇒④
 * ⇒⇒ 不一致的那一处，就是下一个间歇失败 ⇒⇒⇒④
 *
 * **两条规则** ⇒⇒⇒④
 *
 * 1. **`src/` 里不得出现 `css-tree`** ⇒⇒ 自己解析 CSS 就是重做一个 CSS 引擎 ⇒⇒⇒④
 * 2. **`getComputedStyle(...)` 的读数不得再进 `parseFloat` 去做长度运算** ⇒⇒⇒④
 *    ⇒⇒ 读关键字、读颜色不在此列 ⇒⇒ 那不是长度 ⇒⇒⇒④
 */

/**
 * **规则 1 的例外** ⇒⇒ 逐条登记 ⇒⇒ 每条都写着为什么 ⇒⇒⇒④
 *
 * **例外的形状** ⇒⇒ 解析**不可信输入**以判断它安不安全 ⇒⇒⇒④
 * ⇒⇒ 那不是"复刻浏览器的排版规则"，是**安全检查** ⇒⇒ 浏览器替不了这个判断 ⇒⇒⇒④
 * ⇒⇒ 但它仍然是"JS 里的 CSS 知识" ⇒⇒ 所以登记在册，改动时要在意 ⇒⇒⇒④
 */
const cssTreeExceptions: ReadonlyArray<{file: string; why: string}> = [
  {
    file: 'src/core/policy/htmlRules.ts',
    why: '清洗行内样式与属性值：不可信输入要先判断安不安全，浏览器不替我们做这个判断',
  },
  {
    file: 'src/core/render/htmlPolicy.ts',
    why: 'DOMPurify 的钩子：SVG 呈现属性与行内样式要逐条看，浏览器不替我们做这个判断',
  },
  {
    file: 'src/core/export/documentAssets.ts',
    why: '交付前检查文档样式有没有外部资源：判的是"能不能交付"，不是排版',
  },
];

/** **规则 2 的例外** ⇒⇒ 逐条登记 ⇒⇒⇒④ */
const computedStyleExceptions: ReadonlyArray<{file: string; why: string}> = [];

const roots = ['src'];
const failures: string[] = [];

async function files(directory: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await files(path)));
    else if (/\.(?:ts|tsx)$/i.test(extname(entry.name))) found.push(path);
  }
  return found;
}

/**
 * **规则 2 的形状** ⇒⇒ `parseFloat` 的参数里带着计算样式 ⇒⇒⇒④
 *
 * **为什么这样找** ⇒⇒ 只看"从计算样式读出来的长度" ⇒⇒ 别的 `parseFloat` 不犯这条 ⇒⇒⇒④
 * ⇒⇒ 例如 `parseFloat(style.fontSize)`、`parseFloat(getPropertyValue('--x'))` ⇒⇒⇒④
 */
const computedStyleLength =
  /parseFloat\s*\(\s*(?:[\w.]*\.)?(?:getComputedStyle|getPropertyValue|style)\b[^)]*\)/;

for (const root of roots) {
  for (const found of await files(root)) {
    /**
     * **路径一律按 `/` 比** ✓ ⇒⇒ `join()` 在 Windows 上给出反斜杠 ⇒⇒ 与例外名单里那些
     * 正斜杠字面量永远对不上 ⇒⇒ 登记在册的例外反而被当成违规 ⇒⇒⇒
     */
    const path = found.split(sep).join('/');
    const source = await readFile(found, 'utf8');
    const exception = cssTreeExceptions.find((entry) => entry.file === path);
    if (source.includes('css-tree') && !exception)
      failures.push(`${path} 用了 css-tree：自己解析 CSS 就是重做一个 CSS 引擎`);
    if (computedStyleLength.test(source) && !computedStyleExceptions.some((e) => e.file === path))
      failures.push(`${path} 把计算样式的读数送进了 parseFloat：长度由浏览器算，不要自己换算`);
  }
}

for (const {file, why} of cssTreeExceptions) {
  try {
    await readFile(file, 'utf8');
  } catch {
    failures.push(`${file} 登记为 css-tree 的例外，但文件不在了：例外要跟着代码一起改`);
  }
  if (!why.trim()) failures.push(`${file} 的例外没写为什么`);
}

if (failures.length) {
  console.error('JS 里不该有 CSS 的知识：\n' + failures.join('\n'));
  process.exitCode = 1;
}

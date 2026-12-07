import {readdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * **上层不许自己量版面** ⇒⇒ 结构检查 ⇒⇒ ⇒④（测量层 §6 L4，`INV-WB-10`）
 *
 * **为什么要有这道门** ⇒⇒ 版面读数归测量层一处 ⇒⇒ 上层只经端口拿 ⇒⇒ ⇒④
 * ⇒⇒ 上层一旦自己读盒子、读滚动、读尺寸 ⇒⇒ 测量层换来源（M3 的结论）时，那一处不会跟着换 ⇒⇒ ⇒④
 * ⇒⇒ 那一处就是下一份"两个家" ⇒⇒ ⇒④
 *
 * **管哪里** ⇒⇒ 应用壳 `src/App.tsx` ⇒⇒ 应用层 `src/application/` ⇒⇒ 工作台的 hook `src/presentation/workbench/` ⇒⇒ ⇒④
 * ⇒⇒ 组件给**自己的**浮层定位（`ExportTargetStrip`、`WorkbenchToolbar`、`ResizablePanes`）不是版面读数 ⇒⇒
 * 它们不在这几处 ⇒⇒ 将来若进来，逐条登记例外 ⇒⇒ ⇒④
 *
 * **不许什么** ⇒⇒ 读盒子（`getBoundingClientRect`、`getClientRects`）⇒⇒ 读 `offset*`、`client*`、`scroll*` 属性 ⇒⇒
 * 按坐标找元素（`elementFromPoint` 一类）⇒⇒ ⇒④
 * ⇒⇒ **端口的方法调用不算** ⇒⇒ `previewHandleRef.current?.scrollTop()` 是经端口拿 ⇒⇒ 规则只看属性读写，不看后面跟着括号的调用 ⇒⇒ ⇒④
 * ⇒⇒ **注释不算** ⇒⇒ 文档里写到这些名字是在讲道理，不是在量 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ JS 里的 CSS 知识（`check-css-knowledge.ts`）⇒⇒ 纯模块碰不碰 DOM（`check-module-boundaries.ts`）⇒⇒ ⇒④
 */

const governed = (path: string) =>
  path === 'src/App.tsx' ||
  path.startsWith('src/application/') ||
  path.startsWith('src/presentation/workbench/');

/** **不许的写法** ⇒⇒ 每条都写着为什么 ⇒⇒ */
const rules: ReadonlyArray<{pattern: RegExp; why: string}> = [
  {pattern: /\bget(?:BoundingClientRect|ClientRects)\b/, why: '读盒子'},
  {pattern: /\.offset(?:Top|Left|Width|Height)\b/, why: '读 offset 尺寸'},
  {pattern: /\.client(?:Top|Left|Width|Height)\b/, why: '读 client 尺寸'},
  // **属性读写才算** ⇒⇒ 后面跟着括号的是端口的方法调用 ⇒⇒
  {pattern: /\.scroll(?:Top|Left|Width|Height)\b(?!\s*\()/, why: '读写滚动位置或滚动尺寸'},
  {
    pattern:
      /\b(?:elementFromPoint|elementsFromPoint|caretRangeFromPoint|caretPositionFromPoint)\b/,
    why: '按坐标找元素',
  },
];

/**
 * **例外** ⇒⇒ 逐条登记 ⇒⇒ 每条都写着为什么 ⇒⇒ 打开时为空 ⇒⇒ ⇒④
 */
export const layoutReadingExceptions: ReadonlyArray<{file: string; why: string}> = [];

/**
 * **去掉注释** ⇒⇒ 只看代码 ⇒⇒ 行内注释与块注释都去掉（字符串里的 `//` 罕见，误伤也只会少报）⇒⇒
 * **块注释留下换行** ⇒⇒ 报出来的行号才对得上原文件 ⇒⇒
 */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * **查一个文件** ⇒⇒ 不在管辖范围或已登记例外的返回空 ⇒⇒ 否则每条违规一行（行号 ＋ 为什么）⇒⇒ ⇒④
 */
export function checkLayoutReadings(path: string, source: string): string[] {
  const portable = path.replaceAll('\\', '/');
  if (!governed(portable) || layoutReadingExceptions.some((entry) => entry.file === portable))
    return [];
  const failures: string[] = [];
  code(source)
    .split('\n')
    .forEach((line, index) => {
      for (const rule of rules)
        if (rule.pattern.test(line))
          failures.push(
            `${portable}:${index + 1} ${rule.why}：上层不许自己量版面，经测量层的端口拿（INV-WB-10）`,
          );
    });
  return failures;
}

async function inspect(directory: string): Promise<string[]> {
  const failures: string[] = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const path = directory + '/' + entry.name;
    if (entry.isDirectory()) failures.push(...(await inspect(path)));
    else if (/\.(?:ts|tsx)$/i.test(entry.name))
      failures.push(...checkLayoutReadings(path, await readFile(path, 'utf8')));
  }
  return failures;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] || '')).href) {
  const failures = await inspect('src');
  for (const {file, why} of layoutReadingExceptions) {
    try {
      await readFile(file, 'utf8');
    } catch {
      failures.push(`${file} 登记为例外，但文件不在了：例外要跟着代码一起改`);
    }
    if (!why.trim()) failures.push(`${file} 的例外没写为什么`);
  }
  if (failures.length) {
    console.error('上层不该自己量版面：\n' + failures.join('\n'));
    process.exitCode = 1;
  }
}

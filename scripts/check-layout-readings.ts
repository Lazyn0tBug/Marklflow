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
 * **不许什么** ⇒⇒ 两张名单 ⇒⇒ ⇒④
 * ⇒⇒ **DOM 的量法与写法（方法）** ⇒⇒ 怎么写都不许：调用、取引用、写成字符串 ⇒⇒ 读盒子、读计算样式、写滚动位置、按坐标找元素 ⇒⇒ ⇒④
 * ⇒⇒ **DOM 的版面属性** ⇒⇒ 读、写、解构、`el['…']` 都不许 ⇒⇒ 只有后面跟着括号的调用形放过 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **为什么调用形可以放过** ⇒⇒ 这些名字在 DOM 里只是属性、从来不被调用 ⇒⇒ 写成 `x.scrollTop()` 的只能是端口的方法 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **这条放过要成立，端口就不许与 DOM 方法同名** ⇒⇒ 否则 `x.scrollTo()` 分不出是端口还是 DOM ⇒⇒
 * 单测从 `readings.ts` 取端口的方法名逐个核 ⇒⇒ ⇒④
 * ⇒⇒ **注释不算** ⇒⇒ 文档里写到这些名字是在讲道理，不是在量 ⇒⇒ ⇒④
 * ⇒⇒ **按名字查有上限** ⇒⇒ 拼出来的名字（`el['scroll' + 'Top']`）、经别名传进来的函数查不到 ⇒⇒ 名单补的是"自然会写出来的" ⇒⇒ 其余靠审查 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ JS 里的 CSS 知识（`check-css-knowledge.ts`）⇒⇒ 纯模块碰不碰 DOM（`check-module-boundaries.ts`）⇒⇒ ⇒④
 */

const governed = (path: string) =>
  path === 'src/App.tsx' ||
  path.startsWith('src/application/') ||
  path.startsWith('src/presentation/workbench/');

/**
 * **DOM 的量法与写法** ⇒⇒ 方法 ⇒⇒ 怎么出现都不许 ⇒⇒ 每组写着为什么 ⇒⇒
 * 端口的方法名不许落在这里（单测核）⇒⇒
 */
export const domMethods: ReadonlyArray<{names: readonly string[]; why: string}> = [
  {names: ['getBoundingClientRect', 'getClientRects', 'getBoxQuads'], why: '读盒子'},
  {names: ['getComputedStyle'], why: '读计算样式（尺寸、位置都在里面）'},
  {names: ['scrollTo', 'scrollBy', 'scrollIntoView', 'scrollIntoViewIfNeeded'], why: '写滚动位置'},
  {
    names: [
      'elementFromPoint',
      'elementsFromPoint',
      'caretRangeFromPoint',
      'caretPositionFromPoint',
    ],
    why: '按坐标找元素',
  },
];

/** **DOM 的版面属性** ⇒⇒ 只放过调用形（那只能是端口）⇒⇒ 每组写着为什么 ⇒⇒ */
export const domProperties: ReadonlyArray<{names: readonly string[]; why: string}> = [
  {
    names: ['offsetTop', 'offsetLeft', 'offsetWidth', 'offsetHeight', 'offsetParent'],
    why: '读 offset 位置与尺寸',
  },
  {names: ['clientTop', 'clientLeft', 'clientWidth', 'clientHeight'], why: '读 client 尺寸'},
  {
    names: [
      'scrollTop',
      'scrollLeft',
      'scrollWidth',
      'scrollHeight',
      'scrollX',
      'scrollY',
      'pageXOffset',
      'pageYOffset',
    ],
    why: '读写滚动位置或滚动尺寸',
  },
  {
    names: [
      'innerWidth',
      'innerHeight',
      'outerWidth',
      'outerHeight',
      'visualViewport',
      'devicePixelRatio',
    ],
    why: '读视口',
  },
  {
    names: [
      'contentRect',
      'borderBoxSize',
      'contentBoxSize',
      'devicePixelContentBoxSize',
      'boundingClientRect',
      'intersectionRect',
      'rootBounds',
    ],
    why: '读观察器条目里的盒子（观察器只该用来唤醒）',
  },
];

const word = (names: readonly string[]) => '\\b(?:' + names.join('|') + ')\\b';
/** **不许的写法** ⇒⇒ 由两张名单生成 ⇒⇒ */
const rules: ReadonlyArray<{pattern: RegExp; why: string}> = [
  ...domMethods.map(({names, why}) => ({pattern: new RegExp(word(names)), why})),
  // **调用形放过** ⇒⇒ `x.scrollTop()`、`x.scrollTop?.()` 是端口 ⇒⇒
  ...domProperties.map(({names, why}) => ({
    pattern: new RegExp(word(names) + '(?!\\s*(?:\\?\\.)?\\()'),
    why,
  })),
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

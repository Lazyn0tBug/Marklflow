import {readFile} from 'node:fs/promises';
import {walkFiles, portable, ranDirectly} from './lib/paths';

/**
 * **上层不许自己量版面** ⇒⇒ 结构检查 ⇒⇒⇒④（测量层 §6 L4，`INV-WB-10`）
 *
 * **为什么要有这道门** ⇒⇒ 版面读数归测量层一处 ⇒⇒ 上层只经端口拿 ⇒⇒⇒④
 * ⇒⇒ 上层一旦自己读盒子、读滚动、读尺寸 ⇒⇒ 测量层换来源（M3 的结论）时，那一处不会跟着换 ⇒⇒⇒④
 * ⇒⇒ 那一处就是下一份"两个家" ⇒⇒⇒④
 *
 * **管哪里** ⇒⇒ 应用壳 `src/App.tsx` ⇒⇒ 应用层 `src/application/` ⇒⇒ 工作台的 hook `src/presentation/workbench/` ⇒⇒⇒④
 * ⇒⇒ 组件给**自己的**浮层定位（`ExportTargetStrip`、`WorkbenchToolbar`、`ResizablePanes`）不是版面读数 ⇒⇒
 * 它们不在这几处 ⇒⇒ 将来若进来，逐条登记例外 ⇒⇒⇒④
 *
 * **不许什么** ⇒⇒ 两张名单 ⇒⇒⇒④
 * ⇒⇒ **DOM 的量法与写法（方法）** ⇒⇒ 怎么写都不许：调用、取引用、写成字符串 ⇒⇒ 读盒子、读计算样式、写滚动位置、按坐标找元素 ⇒⇒⇒④
 * ⇒⇒ **DOM 的版面属性** ⇒⇒ 读、写、解构、`el['…']` 都不许 ⇒⇒ 只有后面跟着括号的调用形放过 ⇒⇒⇒④
 * ⇒⇒ **为什么调用形可以放过** ⇒⇒ 这些名字在 DOM 里只是属性、从来不被调用 ⇒⇒ 写成 `x.scrollTop()` 的只能是端口的方法 ⇒⇒⇒④
 * ⇒⇒ **这条放过要成立，端口就不许与 DOM 方法同名** ⇒⇒ 否则 `x.scrollTo()` 分不出是端口还是 DOM ⇒⇒
 * 单测从 `readings.ts` 取端口的方法名逐个核 ⇒⇒⇒④
 * ⇒⇒ **注释不算** ⇒⇒ 文档里写到这些名字是在讲道理，不是在量 ⇒⇒⇒④
 * ⇒⇒ **按名字查有上限** ⇒⇒ 拼出来的名字（`el['scroll' + 'Top']`）、经别名传进来的函数查不到 ⇒⇒ 名单补的是"自然会写出来的" ⇒⇒ 其余靠审查 ⇒⇒⇒④
 *
 * **不归它管** ⇒⇒ JS 里的 CSS 知识（`check-css-knowledge.ts`）⇒⇒ 纯模块碰不碰 DOM（`check-module-boundaries.ts`）⇒⇒⇒④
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
 * **例外** ⇒⇒ 逐条登记 ⇒⇒ 每条都写着为什么 ⇒⇒ 打开时为空 ⇒⇒⇒④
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
 * **查一个文件** ⇒⇒ 不在管辖范围或已登记例外的返回空 ⇒⇒ 否则每条违规一行（行号 ＋ 为什么）⇒⇒⇒④
 */
/**
 * **App 的形状** ✓ ⇒⇒ 状态与 ref 各有名字、有归属 ⇒⇒⇒④
 *
 * **为什么要有这道门** ⇒⇒ "App 的 useState 只存界面局部"、""不持有业务 ref" ⇒⇒
 * ⇒⇒ 那两条不写成可检查的形式，就只是一句愿望 ⇒⇒⇒④（工作台模型 §14.3 ✓）
 *
 * **名单只住在脚本里** ⇒⇒ 文档那一份是抄给人看的 ⇒⇒ 抄本会烂 ⇒⇒⇒④
 *
 * **不许什么** ⇒⇒ 两张名单 ⇒⇒ 多一个名字就红 ⇒⇒⇒④
 */
export const appStateNames: readonly string[] = [
  'aboutDialogOpen',
  'actionError',
  // 导出对话框"开过即驻留"的锁存位（格式选择跟对话框走，关闭只管可见 ⇒⇒ 2026-12-23 e2e 复检）
  'exportModalLatched',
  'exportModalOpen',
  // 全屏事实（会话级、不持久化）：由 App 声明，顶栏与坞消费同一份（command-dock 规格 §3 ✓）
  'fullscreen',
  'importResultBatch',
  'messageGalleryOpen',
  'previewUnavailable',
  // 渲染诊断的瞬时披露去重签名（2026-12-23 设计：横幅不进 html，消息区报一次头 ✓）
  'reportedDiagnosticsSignature',
  // 统一设置弹窗直达分区触发器（工作台 / 文档呈现 / 纸张与导出），纯界面局部态 ✓
  'settingsRequest',
];

/**
 * **App 允许留着的 ref** ✓ ⇒⇒ 两类：协作对象与视图把手 ⇒⇒⇒④
 *
 * **每一类都写着为什么** ⇒⇒ 新增一个 ref 要说清它属于哪一类 ⇒⇒⇒④
 */
export const appRefNames: readonly string[] = [
  // **协作对象** ⇒⇒ 装配出来的、不含界面状态的那种 ⇒⇒⇒④
  // 命令层 ⇒⇒ 编排出 App 之后住那里（工作台模型 §15）
  'commands',
  'contexts',
  'drafts',
  'flowRunner',
  // **自动同步与本地关联协调** ✓（`runtime-and-ui.md` §6 ✓）：排程器、失败去重与绑定持久化/巡检协作对象 ✓
  'autoSync',
  'autoSyncFailures',
  'bindingCoordinator',
  // 统一宿主平台协作对象（封装磁盘端口、原生文件/拖放、Web 目录授权与日志目录入口，S4）
  'host',
  'importServices',
  'paneObservation',
  // 资产集之家 ⇒⇒ 按绑定句柄键控会话资产集（设计《本地资源支持》§2 组织修订）
  'resourceSets',
  // 预览运行时是个壳 ⇒⇒ 首帧就在 ⇒⇒ 引擎由它起停（工作台模型 §14.3）
  'runtime',
  'sessions',
  'sourceBytes',
  // 状态显示台协作对象 ⇒⇒ 解耦各领域向底部状态栏的通道投影与订阅（工作台模型 §14.3）
  'statusBoard',
  'workbench',
  'writeBack',
  // **视图把手** ⇒⇒ DOM 节点与预览读数 ⇒⇒⇒④
  'editorHandleRef',
  'exportButtonRef',
  'messageRegionRef',
  'previewContainerRef',
  'previewHandleRef',
];

/**
 * **查 App 的形状** ✓ ⇒⇒ 状态与 ref 的名字都要在名单里 ⇒⇒⇒④
 */
export function checkAppShape(path: string, source: string): string[] {
  if (portable(path) !== 'src/App.tsx') return [];
  const failures: string[] = [];
  const lines = code(source).split('\n');
  lines.forEach((line, index) => {
    const state = line.match(/const \[([^\s,\]]+)\s*,/)?.[1];
    if (state !== undefined && !appStateNames.includes(state))
      failures.push(
        `src/App.tsx:${index + 1} 状态多了一个名字「${state}」：App 的 useState 只存界面局部的状态（工作台模型 §14.3 ✓）`,
      );
    const ref = line.match(/const ([^\s=]+) = useRef/)?.[1];
    if (ref !== undefined && !appRefNames.includes(ref))
      failures.push(
        `src/App.tsx:${index + 1} ref 多了一个名字「${ref}」：ref 只许是协作对象或视图把手（工作台模型 §14.3 ✓）`,
      );
  });
  return failures;
}

export function checkLayoutReadings(path: string, source: string): string[] {
  const normalized = portable(path);
  if (!governed(normalized) || layoutReadingExceptions.some((entry) => entry.file === normalized))
    return [];
  const failures: string[] = [];
  code(source)
    .split('\n')
    .forEach((line, index) => {
      for (const rule of rules)
        if (rule.pattern.test(line))
          failures.push(
            `${normalized}:${index + 1} ${rule.why}：上层不许自己量版面，经测量层的端口拿（INV-WB-10）`,
          );
    });
  return failures;
}

async function inspect(directory: string): Promise<string[]> {
  const failures: string[] = [];
  for (const path of walkFiles(directory, {ext: ['.ts', '.tsx']})) {
    const source = await readFile(path, 'utf8');
    failures.push(...checkLayoutReadings(path, source));
    failures.push(...checkAppShape(path, source));
  }
  return failures;
}

if (ranDirectly(import.meta.url)) {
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

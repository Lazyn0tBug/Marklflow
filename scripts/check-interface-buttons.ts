import {readFile, readdir} from 'node:fs/promises';
import {join, relative, resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * **界面层的按钮** ✓ ⇒⇒ 每个都带着**那一条状态契约** ✓ ⇒⇒⇒④
 *
 * **为什么是契约而不是组件** ✓ ⇒⇒ 外壳那些按钮**各有一副长相** ✓ ⇒⇒ 收进组件就得让组件
 * 知道每个面的样子 ✓ ⇒⇒ 那不是原语 ✓ ⇒⇒ 是只口袋 ✓ ⇒⇒⇒④
 * ⇒⇒ 而**焦点 ✓ 过渡 ✓ 禁用**是**同一个事实** ✓ ⇒⇒ 它就该在一处 ✓ ⇒⇒⇒④
 *
 * **这道门查三件事** ✓ ⇒⇒ ⇒④
 * 1. 界面层每个按钮都带着它 ✓ ⇒⇒⇒④
 * 2. **定义那一处也带着它** ✓ ⇒⇒ 改了定义没人知道 ⇒⇒ ⇒④
 * 3. **样式那一份定义它，且焦点与禁用两条在** ✓ ⇒⇒ 状态那半边有人守 ✓ ⇒⇒ ⇒④
 */

const ARROW = String.fromCharCode(0x21d2, 0x21d2);

/** 界面层 ✓ ⇒⇒ 工具外壳的那些地方 ✓ ⇒⇒ 原语层自己与消息岛不在其中 ✓ ⇒⇒⇒④ */
export const INTERFACE_ROOTS = ['src/components', 'src/App.tsx'];

/** 原语层自己 ✓ ⇒⇒ 那些就是**定义** ✓ ⇒⇒ 按标签扫的时候不查自己 ✓ ⇒⇒⇒④ */
const EXCLUDED = ['src/components/controls'];

/** 契约的名字 ✓ ⇒⇒ 一个事实一处 ✓ ⇒⇒⇒④ */
export const CONTRACT = 'mf-button';

/**
 * **定义那一份** ✓ ⇒⇒ 契约名从这儿出 ✓ ⇒⇒⇒④
 *
 * **为什么它也要查** ✓ ⇒⇒ 原来把整个原语层排除了 ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ **定义那一处没人看** ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 改了那个底类、去掉契约 ⇒⇒ **门不会红** ✓ ⇒⇒ ⇒④
 *
 * **判据** ✓ ⇒⇒ 那个文件里必须出现契约名 ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 底类里写着也算 ✓ ⇒⇒ 位置不挑 ✓ ⇒⇒ ⇒④
 */
export const DEFINES_CONTRACT = 'src/components/controls/Button.tsx';

/**
 * **样式那一份** ✓ ⇒⇒ 状态契约住在 CSS 里 ✓ ⇒⇒⇒④
 *
 * **为什么它也要查** ✓ ⇒⇒ 「三态只有一个出处」那句话的后一半 ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 焦点与禁用那两条 **CSS 里删了也没人知道** ✓ ⇒⇒ ⇒④
 */
export const STYLE_FILE = 'src/index.css';

/**
 * **状态那两条** ✓ ⇒⇒ 焦点与禁用 ✓ ⇒⇒⇒④
 *
 * **为什么是这两条** ✓ ⇒⇒ 原语那儿的注释写着「三态只有一个出处」 ✓ ⇒⇒ ⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 悬停与过渡由变体给 ✓ ⇒⇒ 焦点与禁用由样式给 ✓ ⇒⇒ ⇒④
 */
export const STATE_RULES = ['.mf-button:focus-visible', '.mf-button:disabled'];

/**
 * **一个标签是不是一个按钮标签** ✓ ⇒⇒ 标签里可能有 `=>` ✓ ⇒⇒ 得按行找它的结尾 ✓ ⇒⇒⇒④
 * ⇒⇒ 那样才不会把 `onClick={() => …}` 里的箭头当成标签的结尾 ✓ ⇒⇒⇒④
 */
export function checkButtons(files: readonly {path: string; source: string}[]): string[] {
  const failures: string[] = [];
  for (const file of files) {
    const lines = file.source.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i]?.includes('<button')) continue;
      // **括号深度为零时那个 `>` 才是标签的结尾** ✓ ⇒⇒ `onClick={() => …}` 里的箭头不算 ✓ ⇒⇒⇒④
      let end = -1;
      let depth = 0;
      for (let j = i; j < Math.min(i + 45, lines.length); j++) {
        const line = lines[j] ?? '';
        for (const char of line) {
          if (char === '(' || char === '{' || char === '[') depth++;
          else if (char === ')' || char === '}' || char === ']') depth--;
        }
        if (depth <= 0 && line.trimEnd().endsWith('>')) {
          end = j;
          break;
        }
      }
      if (end < 0) continue;
      const tag = lines.slice(i, end + 1).join('\n');
      if (!tag.includes(CONTRACT))
        failures.push(`${file.path}:${i + 1} 这个按钮没有带 ${CONTRACT}`);
    }
  }
  return failures;
}

/**
 * **定义那一处带着契约吗** ✓ ⇒⇒⇒④
 *
 * **为什么这么判** ✓ ⇒⇒ 契约名必须出现在定义那个文件里 ✓ ⇒⇒⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 它落在哪儿不管 ✓ ⇒⇒ 底类里写着也算 ✓ ⇒⇒⇒④
 */
export function checkContractDefinition(
  files: readonly {path: string; source: string}[],
): string[] {
  const failures: string[] = [];
  const file = files.find((one) => one.path === DEFINES_CONTRACT);
  if (!file) {
    failures.push(`${DEFINES_CONTRACT} 找不到了 ${ARROW}${ARROW} 契约名从哪儿出没人知道`);
    return failures;
  }
  if (!file.source.includes(CONTRACT))
    failures.push(
      `${DEFINES_CONTRACT} 这个文件里没有 ${CONTRACT} ${ARROW}${ARROW} 定义那一处没有它 ${ARROW}${ARROW} 界面层那些按钮的状态就没有出处`,
    );
  return failures;
}

/**
 * **样式那一份有契约吗** ✓ ⇒⇒⇒④
 *
 * **为什么这么判** ✓ ⇒⇒ 状态契约住在 CSS 里 ✓ ⇒⇒⇒④
 * ⇒⇒ ⇒④ ⇒⇒ 规则与焦点、禁用那两条都要在 ✓ ⇒⇒⇒④
 */
export function checkContractStyle(source: string): string[] {
  const failures: string[] = [];
  if (!source.includes(`.${CONTRACT} {`))
    failures.push(`${STYLE_FILE} 没有定义 .${CONTRACT} ${ARROW}${ARROW} 状态契约没有出处`);
  for (const rule of STATE_RULES)
    if (!source.includes(rule))
      failures.push(`${STYLE_FILE} 没有 ${rule} ${ARROW}${ARROW} 那一条状态没有出处`);
  return failures;
}

async function interfaceFiles(root: string): Promise<{path: string; source: string}[]> {
  const files: {path: string; source: string}[] = [];
  const walk = async (path: string): Promise<void> => {
    const entries = await readdir(path, {withFileTypes: true});
    for (const entry of entries) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) await walk(child);
      else if (/\.tsx$/.test(entry.name))
        files.push({path: relative(root, child), source: await readFile(child, 'utf8')});
    }
  };
  for (const target of INTERFACE_ROOTS) {
    const path = join(root, target);
    if (/\.tsx?$/.test(target)) files.push({path, source: await readFile(path, 'utf8')});
    else await walk(path);
  }
  /**
   * **路径一律按 `/` 比** ✓ ⇒⇒ `relative()` 在 Windows 上给出反斜杠 ⇒⇒ 与 `EXCLUDED` 里
   * 那些正斜杠字面量永远对不上 ⇒⇒ 原语层自己（**定义**那一份）反而被当成使用方检查 ⇒⇒⇒
   */
  return files
    .map((file) => ({...file, path: file.path.split(sep).join('/')}))
    .filter((file) => !EXCLUDED.some((prefix) => file.path.startsWith(prefix)));
}

/** **定义那一份与样式那一份** ✓ ⇒⇒ 排在排除之外 ✓ ⇒⇒⇒④ */
async function definitionFiles(root: string): Promise<{path: string; source: string}[]> {
  const path = join(root, DEFINES_CONTRACT);
  return [{path: DEFINES_CONTRACT, source: await readFile(path, 'utf8')}];
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] || '')).href) {
  const root = process.cwd();
  const failures = checkButtons(await interfaceFiles(root));
  failures.push(...checkContractDefinition(await definitionFiles(root)));
  failures.push(...checkContractStyle(await readFile(join(root, STYLE_FILE), 'utf8')));
  if (failures.length) {
    console.error('界面层的按钮没有统一的状态契约：\n' + failures.join('\n'));
    process.exitCode = 1;
  } else console.log(`界面层按钮：每个都带着 ${CONTRACT} ✓`);
}

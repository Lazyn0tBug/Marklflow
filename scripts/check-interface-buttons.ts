import {readFile, readdir} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * **界面层的按钮** ✓ ⇒ ⇒ 每个都带着**那一条状态契约** ✓ ⇒ ⇒ ⇒④
 *
 * **为什么是契约而不是组件** ✓ ⇒ ⇒ 外壳那些按钮**各有一副长相** ✓ ⇒ ⇒ 收进组件就得让组件
 * 知道每个面的样子 ✓ ⇒ ⇒ 那不是原语 ✓ ⇒ ⇒ 是只口袋 ✓ ⇒ ⇒ ⇒④
 * ⇒ ⇒ 而**焦点 ✓ 过渡 ✓ 禁用**是**同一个事实** ✓ ⇒ ⇒ 它就该在一处 ✓ ⇒ ⇒ ⇒④
 */

/** 界面层 ✓ ⇒ ⇒ 工具外壳的那些地方 ✓ ⇒ ⇒ 原语层自己与消息岛不在其中 ✓ ⇒ ⇒ ⇒④ */
export const INTERFACE_ROOTS = ['src/components', 'src/App.tsx'];

/** 原语层自己 ✓ ⇒ ⇒ 那些就是**定义** ✓ ⇒ ⇒ 不查自己 ✓ ⇒ ⇒ ⇒④ */
const EXCLUDED = ['src/components/controls'];

/** 契约的名字 ✓ ⇒ ⇒ 一个事实一处 ✓ ⇒ ⇒ ⇒④ */
export const CONTRACT = 'mf-button';

/**
 * **一个标签是不是一个按钮标签** ✓ ⇒ ⇒ 标签里可能有 `=>` ✓ ⇒ ⇒ 得按行找它的结尾 ✓ ⇒ ⇒ ⇒④
 * ⇒ ⇒ 那样才不会把 `onClick={() => …}` 里的箭头当成标签的结尾 ✓ ⇒ ⇒ ⇒④
 */
export function checkButtons(files: readonly {path: string; source: string}[]): string[] {
  const failures: string[] = [];
  for (const file of files) {
    const lines = file.source.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i]?.includes('<button')) continue;
      // **括号深度为零时那个 `>` 才是标签的结尾** ✓ ⇒ ⇒ `onClick={() => …}` 里的箭头不算 ✓ ⇒ ⇒ ⇒④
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
  return files.filter((file) => !EXCLUDED.some((prefix) => file.path.startsWith(prefix)));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const root = process.cwd();
  const failures = checkButtons(await interfaceFiles(root));
  if (failures.length) {
    console.error('界面层的按钮没有统一的状态契约：\n' + failures.join('\n'));
    process.exitCode = 1;
  } else console.log(`界面层按钮：每个都带着 ${CONTRACT} ✓`);
}

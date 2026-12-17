import {readFile} from 'node:fs/promises';
import {walkFiles, portable, ranDirectly} from './lib/paths';

/**
 * **端到端用例只经编辑器测试对象碰编辑器** ⇒⇒ 结构检查 ⇒⇒⇒④（《CM6 可行性》§0.4 第 0 步）
 *
 * **为什么要有这道门** ⇒⇒ 编辑器要从 textarea 换成 CM6 ⇒⇒ 用例里每一处 `locator('textarea')`、
 * `HTMLTextAreaElement`、手写的无障碍名都是一处要跟着改的地方 ⇒⇒ 收进 `tests/e2e/editor.ts` 一处 ⇒⇒
 * 换编辑器时只改那一个文件 ⇒⇒ 这道门防止新用例又绕过去 ⇒⇒⇒④
 *
 * **管哪里** ⇒⇒ `tests/e2e/` 下除 `editor.ts` 之外的 `.ts` ⇒⇒⇒④
 *
 * **不许什么** ⇒⇒ 代码里出现 `textarea`（选择器、建元素都算）⇒⇒ `HTMLTextAreaElement` ⇒⇒
 * 编辑器的无障碍名直写（应写 `EDITOR_LABEL` 或用 `sourceEditor`）⇒⇒ **注释不算** ⇒⇒⇒④
 *
 * **例外** ⇒⇒ 量几何、滚动、选区像素的用例 ⇒⇒ 它们量的就是 textarea 与替身本身 ⇒⇒
 * 换编辑器时随测量层一起重写（§0.3 测量层的例外）⇒⇒ 逐条登记、写着为什么 ⇒⇒ 换完应清空 ⇒⇒⇒④
 */

export const e2eEditorExceptions: ReadonlyArray<{file: string; why: string}> = [
  {
    file: 'tests/e2e/workbench-source-scroll.spec.ts',
    why: '源码滚动与替身几何：逐行高度、滚动位置、原生 textarea 作对照神谕',
  },
  {file: 'tests/e2e/workbench-tabs.spec.ts', why: '切 Tab 记住与恢复滚动位置、首行'},
  {file: 'tests/e2e/workbench-split.spec.ts', why: '拖分栏时保留选区与滚动位置'},
];

const rules: ReadonlyArray<{pattern: RegExp; why: string}> = [
  {pattern: /\btextarea\b/i, why: '直接碰 textarea'},
  {pattern: /\bHTMLTextAreaElement\b/, why: '按 textarea 读写元素'},
  {pattern: /Markdown 编辑器/, why: '手写编辑器的无障碍名'},
];

const governed = (path: string) => path.startsWith('tests/e2e/') && path !== 'tests/e2e/editor.ts';

/** **去掉注释** ⇒⇒ 块注释留下换行，行号才对得上 ⇒⇒ */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** **查一个文件** ⇒⇒ 不归它管或已登记例外的返回空 ⇒⇒ 否则每条违规一行 ⇒⇒⇒④ */
export function checkE2eEditor(path: string, source: string): string[] {
  const normalized = portable(path);
  if (!governed(normalized) || e2eEditorExceptions.some((entry) => entry.file === normalized))
    return [];
  const failures: string[] = [];
  code(source)
    .split('\n')
    .forEach((line, index) => {
      for (const rule of rules)
        if (rule.pattern.test(line))
          failures.push(
            `${normalized}:${index + 1} ${rule.why}：用例经 tests/e2e/editor.ts 的 sourceEditor 碰编辑器`,
          );
    });
  return failures;
}

if (ranDirectly(import.meta.url)) {
  const failures: string[] = [];
  for (const path of walkFiles('tests/e2e', {ext: ['.ts']}))
    failures.push(...checkE2eEditor(path, await readFile(path, 'utf8')));
  for (const {file, why} of e2eEditorExceptions) {
    try {
      await readFile(file, 'utf8');
    } catch {
      failures.push(`${file} 登记为例外，但文件不在了：例外要跟着代码一起改`);
    }
    if (!why.trim()) failures.push(`${file} 的例外没写为什么`);
  }
  if (failures.length) {
    console.error('端到端用例绕过了编辑器测试对象：\n' + failures.join('\n'));
    process.exitCode = 1;
  }
}

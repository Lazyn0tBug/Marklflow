import {readFileSync} from 'node:fs';
import {expect, it} from 'vitest';
import {domMethods} from '../../scripts/check-layout-readings';

/**
 * **编辑命令的端口**（《CM6 可行性》§0.4 第 1 步）⇒⇒ 方法名不与 DOM 同名 ⇒⇒ 读代码时分得清是端口还是元素 ⇒⇒⇒④
 * ⇒⇒ App 不再持有 textarea ⇒⇒ 它经编辑器的把手说"要什么" ⇒⇒⇒④
 */

const port = () =>
  readFileSync(process.cwd() + '/src/application/workspace/editorCommands.ts', 'utf8');

it('names the commands apart from the DOM methods they replace', () => {
  const methods = [...port().matchAll(/^\s+(\w+)\(/gm)]
      .map((match) => match[1])
      .filter((name): name is string => name !== undefined),
    banned = new Set([
      ...domMethods.flatMap((group) => group.names),
      'select',
      'focus',
      'blur',
      'setSelectionRange',
      'setRangeText',
    ]);
  expect(methods).toEqual([
    'selection',
    'restoreSelection',
    'caretAt',
    'isComposing',
    // **查找跳转与高亮** ✓（CI-34 后新增 ✓）：`revealSelection` 不叫 select ✓
    // `focusEditor` 不叫 focus ✓——命名纪律就是这条钉子的存在理由 ✓。
    'revealSelection',
    'setFindMatches',
    'focusEditor',
  ]);
  expect(methods.filter((name) => banned.has(name))).toEqual([]);
});

it('keeps the textarea out of the application shell', () => {
  const app = readFileSync(process.cwd() + '/src/App.tsx', 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  for (const name of [
    'HTMLTextAreaElement',
    'selectionStart =',
    'setSelectionRange',
    'textareaRef',
  ])
    expect(app, name).not.toContain(name);
});

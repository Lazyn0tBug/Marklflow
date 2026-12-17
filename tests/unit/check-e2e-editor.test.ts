import {expect, it} from 'vitest';
import {checkE2eEditor, e2eEditorExceptions} from '../../scripts/check-e2e-editor';

/**
 * **端到端用例只经编辑器测试对象碰编辑器**（《CM6 可行性》§0.4 第 0 步）⇒⇒ 这里核规则本身 ⇒⇒
 * 真文件由 `bun run check:e2e-editor`（在 `lint` 里）逐文件核 ⇒⇒⇒④
 */

it('rejects reaching the editor around the test object', () => {
  const bypassing = [
    "await page.locator('textarea').fill('x');",
    "document.querySelector('textarea')!.value",
    '(el: HTMLTextAreaElement) => el.scrollTop',
    "page.getByRole('textbox', {name: 'Markdown 编辑器'})",
  ];
  for (const line of bypassing)
    expect(checkE2eEditor('tests/e2e/some.spec.ts', line), line).toHaveLength(1);
});

it('allows the test object itself, comments and code outside the e2e suite', () => {
  expect(checkE2eEditor('tests/e2e/editor.ts', "document.querySelector('textarea')")).toEqual([]);
  expect(checkE2eEditor('tests/e2e/some.spec.ts', '// textarea 会把 CRLF 规范化成 LF')).toEqual([]);
  expect(checkE2eEditor('tests/e2e/some.spec.ts', '/* HTMLTextAreaElement */')).toEqual([]);
  expect(checkE2eEditor('src/App.tsx', "document.querySelector('textarea')")).toEqual([]);
  expect(checkE2eEditor('tests/e2e/some.spec.ts', 'await sourceEditor(page).fill(x);')).toEqual([]);
});

it('keeps geometry specs as named exceptions until the editor swap', () => {
  for (const {file, why} of e2eEditorExceptions) {
    expect(file.startsWith('tests/e2e/')).toBe(true);
    expect(why.trim()).not.toBe('');
    expect(checkE2eEditor(file, "page.locator('textarea')")).toEqual([]);
  }
});

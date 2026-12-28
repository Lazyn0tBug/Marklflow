// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  Editor,
  MARKFLOW_EDITOR_BRIDGE_SYMBOL,
  type EditorHandle,
  type MarkflowEditorBridge,
} from '../../src/components/editor/Editor';
import {
  MARKFLOW_CM_DIRECTIVE_CLASS,
  MARKFLOW_CM_FRONTMATTER_CLASS,
  MARKFLOW_CM_INLINE_CODE_CLASS,
  MARKFLOW_CM_MATH_CLASS,
} from '../../src/components/editor/cm6Theme';

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
  vi.restoreAllMocks();
});

const SAMPLE_MARKDOWN = [
  '---',
  'title: 墨流语法高亮测试',
  '---',
  '',
  '# 一级标题',
  '',
  '正文包含 **粗体**、*斜体*、行内代码 `$not_math$` 与行内公式 $E = mc^2$。',
  '',
  '$$',
  '\\int_0^1 x^2 \\, dx = \\frac{1}{3}',
  '$$',
  '',
  '```ts',
  'const answer: number = 42;',
  'const fake = "$inside_fence$";',
  '```',
  '',
  '---pagebreak---',
  '',
  '第二页正文',
].join('\n');

describe('CodeMirror 6 Editor 内核与语法高亮', () => {
  it('cm6Theme.ts 零硬编码色值，且全部 --mf-syntax-* 变量均与 editorTypes.ts 唯一事实源一致', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/components/editor/cm6Theme.ts'),
      'utf8',
    );
    const typesSource = readFileSync(
      resolve(process.cwd(), 'src/application/theme/editorTypes.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(source).not.toMatch(/\b(?:rgb|rgba|hsl|hsla|oklch)\s*\(/i);
    expect(source).toContain('var(--mf-editor-bg)');
    expect(source).toContain('var(--mf-syntax-heading)');
    expect(source).toContain('var(--mf-syntax-math)');
    expect(source).toContain('var(--mf-syntax-directive)');

    const referencedSyntaxVars = Array.from(new Set(source.match(/--mf-syntax-[a-z0-9-]+/g) ?? []));
    expect(referencedSyntaxVars.length).toBeGreaterThanOrEqual(15);
    for (const cssVar of referencedSyntaxVars) {
      expect(typesSource, `${cssVar} must exist in editorTypes.ts`).toContain(`'${cssVar}'`);
    }
  });

  it('挂载 CM6 编辑面（无 textarea）并为 Markdown、公式、Frontmatter、分页指令与行内代码生成语义装饰', () => {
    act(() => {
      root!.render(
        React.createElement(Editor, {
          value: SAMPLE_MARKDOWN,
          onChange: () => {},
        }),
      );
    });

    expect(container!.querySelector('textarea')).toBeNull();
    const surface = container!.querySelector<HTMLElement>(
      '[role="textbox"][aria-label="Markdown 编辑器"]',
    );
    expect(surface).not.toBeNull();
    expect(container!.querySelector('[data-line-numbers]')).not.toBeNull();

    // YAML Frontmatter
    const frontmatterEls = container!.querySelectorAll(`.${MARKFLOW_CM_FRONTMATTER_CLASS}`);
    expect(frontmatterEls.length).toBeGreaterThanOrEqual(3);
    expect(Array.from(frontmatterEls).some((el) => el.textContent?.includes('title:'))).toBe(true);

    // 行内代码与公式装饰，且行内代码及围栏代码块中的 `$` 不被误判为公式
    const inlineCodeEls = container!.querySelectorAll(`.${MARKFLOW_CM_INLINE_CODE_CLASS}`);
    expect(Array.from(inlineCodeEls).some((el) => el.textContent === '`$not_math$`')).toBe(true);

    const mathEls = container!.querySelectorAll(`.${MARKFLOW_CM_MATH_CLASS}`);
    const mathTexts = Array.from(mathEls).map((el) => el.textContent ?? '');
    expect(mathTexts.some((t) => t.includes('$E = mc^2$'))).toBe(true);
    expect(mathTexts.some((t) => t.includes('\\int_0^1'))).toBe(true);
    expect(mathTexts.some((t) => t.includes('$not_math$'))).toBe(false);
    expect(mathTexts.some((t) => t.includes('$inside_fence$'))).toBe(false);

    // 分页指令
    const directiveEls = container!.querySelectorAll(`.${MARKFLOW_CM_DIRECTIVE_CLASS}`);
    expect(Array.from(directiveEls).some((el) => el.textContent === '---pagebreak---')).toBe(true);
  });

  it('保持 EditorHandle 选区、光标、横向滚动与组合态契约，以及 E2E DOM 桥接', () => {
    const handleRef = React.createRef<EditorHandle | null>();
    const onChange = vi.fn();

    act(() => {
      root!.render(
        React.createElement(Editor, {
          value: 'Hello MarkFlow\nSecond line',
          onChange,
          handleRef,
        }),
      );
    });

    const handle = handleRef.current!;
    expect(handle).not.toBeNull();
    expect(handle.isComposing()).toBe(false);

    act(() => {
      handle.restoreSelection({start: 6, end: 14});
    });
    expect(handle.selection()).toEqual({start: 6, end: 14});

    act(() => {
      handle.caretAt(3);
    });
    expect(handle.selection()).toEqual({start: 3, end: 3});

    handle.placeScrollLeft(42);
    expect(handle.scrollLeft()).toBe(42);

    // E2E DOM 桥接读写与选区
    const surface = container!.querySelector<HTMLElement>(
      '[role="textbox"][aria-label="Markdown 编辑器"]',
    )!;
    const bridge = Reflect.get(surface, MARKFLOW_EDITOR_BRIDGE_SYMBOL) as MarkflowEditorBridge;
    expect(bridge.read()).toBe('Hello MarkFlow\nSecond line');

    act(() => {
      bridge.write('# 更新内容');
    });
    expect(bridge.read()).toBe('# 更新内容');
    expect(onChange).toHaveBeenCalledWith('# 更新内容');

    act(() => {
      bridge.select(2, 6);
    });
    expect(bridge.selection()).toEqual([2, 6]);
  });

  it('撤销/重做桥接应用会话层，格式快捷键（Ctrl+B / Tab）直接更新文档并回调 onChange', () => {
    const handleRef = React.createRef<EditorHandle | null>();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const onChange = vi.fn();

    act(() => {
      root!.render(
        React.createElement(Editor, {
          value: 'hello world',
          onChange,
          onUndo,
          onRedo,
          handleRef,
        }),
      );
    });

    const surface = container!.querySelector<HTMLElement>(
      '[role="textbox"][aria-label="Markdown 编辑器"]',
    )!;

    act(() => {
      surface.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true}));
      surface.dispatchEvent(new KeyboardEvent('keydown', {key: 'y', ctrlKey: true, bubbles: true}));
      surface.dispatchEvent(
        new KeyboardEvent('keydown', {key: 'Z', ctrlKey: true, shiftKey: true, bubbles: true}),
      );
    });
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(2);

    // 选中 "world" 后按 Ctrl+B 包裹粗体
    act(() => {
      handleRef.current!.restoreSelection({start: 6, end: 11});
    });
    act(() => {
      surface.dispatchEvent(new KeyboardEvent('keydown', {key: 'b', ctrlKey: true, bubbles: true}));
    });
    expect(onChange).toHaveBeenLastCalledWith('hello **world**');

    // 光标置首按 Tab 插入两个空格
    act(() => {
      handleRef.current!.restoreSelection({start: 0, end: 0});
    });
    act(() => {
      surface.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab', bubbles: true}));
    });
    expect(onChange).toHaveBeenLastCalledWith('  hello **world**');
  });

  it('IME 合成期间拦截 onChange，合成结束后再一次性提交最新文档', () => {
    const handleRef = React.createRef<EditorHandle | null>();
    const onChange = vi.fn();
    const onComposition = vi.fn();

    act(() => {
      root!.render(
        React.createElement(Editor, {
          value: '起始',
          onChange,
          onComposition,
          handleRef,
        }),
      );
    });

    const surface = container!.querySelector<HTMLElement>(
      '[role="textbox"][aria-label="Markdown 编辑器"]',
    )!;
    const bridge = Reflect.get(surface, MARKFLOW_EDITOR_BRIDGE_SYMBOL) as MarkflowEditorBridge;

    act(() => {
      surface.dispatchEvent(new CompositionEvent('compositionstart', {bubbles: true}));
    });
    expect(handleRef.current!.isComposing()).toBe(true);
    expect(onComposition).toHaveBeenLastCalledWith(true);

    // 合成中的文档变动不得提前触发 onChange
    act(() => {
      bridge.write('起始中文');
    });
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      surface.dispatchEvent(new CompositionEvent('compositionend', {bubbles: true}));
    });
    expect(handleRef.current!.isComposing()).toBe(false);
    expect(onComposition).toHaveBeenLastCalledWith(false);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('起始中文');
  });

  it('动态切换 softWrap 时无需重建编辑器即可同步 data-wrap 属性', () => {
    act(() => {
      root!.render(
        React.createElement(Editor, {
          value: 'wrap test',
          softWrap: true,
          onChange: () => {},
        }),
      );
    });

    const surface = container!.querySelector<HTMLElement>(
      '[role="textbox"][aria-label="Markdown 编辑器"]',
    )!;
    expect(surface.getAttribute('data-wrap')).toBe('soft');

    act(() => {
      root!.render(
        React.createElement(Editor, {
          value: 'wrap test',
          softWrap: false,
          onChange: () => {},
        }),
      );
    });

    const sameSurface = container!.querySelector<HTMLElement>(
      '[role="textbox"][aria-label="Markdown 编辑器"]',
    )!;
    expect(sameSurface).toBe(surface);
    expect(sameSurface.getAttribute('data-wrap')).toBe('off');
  });
});

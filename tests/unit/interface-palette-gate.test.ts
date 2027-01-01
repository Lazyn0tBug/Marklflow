// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createNewDocument, DOCUMENT_CSS, documentStyle} from '@marklflow/engine';

import {
  checkDefaultDarkPaletteSync,
  checkRawPaletteClasses,
  FORBIDDEN_RAW_PALETTE_FAMILIES,
  normalizeColor,
} from '../../scripts/check-interface-palette';
import {DEFAULT_DARK_TOKENS, DEFAULT_LIGHT_TOKENS} from '@/src/application/theme/palettes/default';
import {resolveUiTheme} from '@/src/application/theme/registry';
import {applyThemeToDocument} from '@/src/platform/theme';
import {Editor} from '@/src/components/editor/Editor';
import {ReadingPreview} from '@/src/components/preview/ReadingPreview';

/**
 * 工作界面色板防回流门禁与主题正交性验收测试（§8G T4）：
 *
 * 1. 默认深色独立色系表（`DEFAULT_DARK_TOKENS`）与 `src/styles/tokens.css` 首帧兜底及 `@theme inline` 桥接逐项对账，并造坏样本断言变红；
 * 2. 界面层禁止回流原始中性色阶（`neutral`/`slate`/`zinc`/`gray`/`stone`）、`teal-N` 与 `dark:` 工具类，并造坏样本断言变红；
 * 3. 工作界面在 `dark` / `light` / `system` 间切换时根语义变量即时更新，而预览文档纸面（`documentStyle` / `DOCUMENT_CSS` / `.mf-reading-document`）保持严格正交零变化。
 */

const TOKENS_CSS = readFileSync(join(process.cwd(), 'src/styles/tokens.css'), 'utf8');

class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = StubResizeObserver as unknown as typeof ResizeObserver;
}

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-color-scheme');
  document.documentElement.classList.remove('dark');
});

describe('默认深色独立色系表与 src/styles/tokens.css 首帧兜底对账（红测）', () => {
  it('真实 src/styles/tokens.css 与 DEFAULT_DARK_TOKENS 及 @theme inline 桥接完全一致', () => {
    expect(checkDefaultDarkPaletteSync(TOKENS_CSS)).toEqual([]);
  });

  it('normalizeColor 对含透明度的 oklch 写法归一化一致', () => {
    expect(normalizeColor('oklch(38.6% 0.063 188.416 / 60%)')).toBe(
      normalizeColor('oklch(0.386 0.063 188.416 / 0.6)'),
    );
  });

  it('篡改首帧兜底颜色值时门禁变红并指明变量名', () => {
    const drifted = TOKENS_CSS.replace(
      '--mf-editor-bg: oklch(0.145 0 0);',
      '--mf-editor-bg: #123456;',
    );
    const failures = checkDefaultDarkPaletteSync(drifted);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join('\n')).toContain('--mf-editor-bg');
  });

  it('遗漏某个首帧兜底声明时门禁变红', () => {
    const missing = TOKENS_CSS.replace('    --mf-preview-backdrop: oklch(0.205 0 0);\n', '');
    const failures = checkDefaultDarkPaletteSync(missing);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join('\n')).toContain('--mf-preview-backdrop');
  });

  it('缺失或篡改 @theme inline 语义桥接时门禁变红', () => {
    const brokenBridge = TOKENS_CSS.replace(
      '--color-editor-gutter: var(--mf-editor-gutter);',
      '--color-editor-gutter: #171717;',
    );
    const failures = checkDefaultDarkPaletteSync(brokenBridge);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join('\n')).toContain('--color-editor-gutter');
  });
});

describe('界面层禁止回流原始色阶与 dark: 条件工具类（红测）', () => {
  it.each(FORBIDDEN_RAW_PALETTE_FAMILIES)('直写 %s-N 工具类时门禁变红', (family) => {
    const failures = checkRawPaletteClasses([
      {
        path: 'src/components/sample.tsx',
        source: `export const X = () => <div className="bg-${family}-900 text-${family}-100" />;`,
      },
    ]);
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain('src/components/sample.tsx');
    expect(failures[0]).toContain(`bg-${family}-900`);
  });

  it('直写 dark: 条件工具类时门禁变红', () => {
    const failures = checkRawPaletteClasses([
      {
        path: 'src/components/sample.tsx',
        source: 'export const X = () => <div className="bg-canvas dark:bg-surface" />;',
      },
    ]);
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain('dark:bg-surface');
  });

  it('纯语义色类与 TypeScript dark: boolean 属性声明不误报', () => {
    const failures = checkRawPaletteClasses([
      {
        path: 'src/components/clean.tsx',
        source: `
          export interface Props { readonly dark: boolean; }
          export const Clean = ({dark}: Props) => (
            <div data-dark={dark} className="bg-canvas text-ink border-edge bg-editor-bg bg-preview-backdrop text-warning-ink" />
          );
        `,
      },
    ]);
    expect(failures).toEqual([]);
  });
});

describe('工作界面主题切换与预览文档纸面正交性验收', () => {
  it('切换 dark / light / system 时同步写入根元素语义 CSS 变量，同时文档纸面样式零变化', () => {
    const doc = createNewDocument('主题正交性验证');
    const paperStyleBefore = documentStyle(doc.theme);

    const darkResolved = resolveUiTheme({mode: 'dark', themeId: 'default'}, 'light');
    applyThemeToDocument(darkResolved);
    expect(document.documentElement.dataset.theme).toBe('default');
    expect(document.documentElement.dataset.colorScheme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--mf-canvas')).toBe(
      DEFAULT_DARK_TOKENS.canvas,
    );
    expect(document.documentElement.style.getPropertyValue('--mf-editor-bg')).toBe(
      DEFAULT_DARK_TOKENS.editorBg,
    );
    expect(document.documentElement.style.getPropertyValue('--mf-preview-backdrop')).toBe(
      DEFAULT_DARK_TOKENS.previewBackdrop,
    );

    const lightResolved = resolveUiTheme({mode: 'light', themeId: 'default'}, 'dark');
    applyThemeToDocument(lightResolved);
    expect(document.documentElement.dataset.colorScheme).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--mf-canvas')).toBe(
      DEFAULT_LIGHT_TOKENS.canvas,
    );
    expect(document.documentElement.style.getPropertyValue('--mf-editor-bg')).toBe(
      DEFAULT_LIGHT_TOKENS.editorBg,
    );
    expect(document.documentElement.style.getPropertyValue('--mf-preview-backdrop')).toBe(
      DEFAULT_LIGHT_TOKENS.previewBackdrop,
    );

    const systemLightResolved = resolveUiTheme({mode: 'system', themeId: 'default'}, 'light');
    applyThemeToDocument(systemLightResolved);
    expect(document.documentElement.dataset.colorScheme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe(
      DEFAULT_LIGHT_TOKENS.primary,
    );

    // 预览文档纸面样式与工作界面主题严格正交：不随深/浅/跟随系统切换变化。
    expect(documentStyle(doc.theme)).toEqual(paperStyleBefore);
    expect(DOCUMENT_CSS).not.toContain('--mf-canvas');
    expect(DOCUMENT_CSS).not.toContain('--mf-editor-bg');
  });

  it('编辑器使用独立编辑器语义槽位，流式预览仅外围衬底追随主题而纸面保持独立', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const doc = createNewDocument('组件语义槽位验证');
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);

    act(() => {
      mountedRoot?.render(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(Editor, {
            value: '# 标题\n\n正文',
            onChange: () => {},
          }),
          React.createElement(ReadingPreview, {
            view: {
              documentId: doc.id,
              kind: 'preview.flow',
              state: 'ready',
              referenceId: 'ref-1',
              mdHash: 'hash-1',
              rendered: {
                schemaVersion: 1,
                kind: 'preview.flow',
                html: '<h1>标题</h1><p>正文</p>',
                total: 1,
                css: '',
                parse: {schemaVersion: 1, blocks: [], outline: []},
              },
              overflowPages: [],
            },
            theme: doc.theme,
            totalLines: 3,
          }),
        ),
      );
    });

    const gutter = mountedContainer.querySelector('[data-line-numbers]');
    const editorSurface = mountedContainer.querySelector(
      '[role="textbox"][aria-label="Markdown 编辑器"]',
    );
    const previewContainer = mountedContainer.querySelector('[aria-label="预览"]');
    const paperArticle = mountedContainer.querySelector('article.mf-reading-document');

    expect(gutter?.className).toContain('bg-editor-gutter');
    expect(gutter?.className).toContain('text-editor-muted');
    expect(editorSurface?.className).toContain('text-editor-ink');
    expect(editorSurface?.className).toContain('selection:bg-editor-selection');

    expect(previewContainer?.className).toContain('bg-preview-backdrop');
    expect(previewContainer?.className).not.toContain('dark:');
    expect(paperArticle?.className).toContain('mf-doc');
    expect(paperArticle?.className).not.toContain('bg-canvas');
    expect(paperArticle?.className).not.toContain('bg-surface');
  });
});

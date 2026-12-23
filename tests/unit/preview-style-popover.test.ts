// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createNewDocument, documentStyle} from '@marklflow/engine';

import {checkDocumentPresentationPalettes} from '../../scripts/check-interface-palette';
import {DocumentSessions} from '@/src/application/sessions/documentSessions';
import {
  withCodeTheme,
  withDiagramTheme,
  withPaperTheme,
} from '@/src/application/workspace/documentOptions';
import {resolveUiTheme} from '@/src/application/theme/registry';
import {DEFAULT_DARK_TOKENS, DEFAULT_LIGHT_TOKENS} from '@/src/application/theme/palettes/default';
import {applyThemeToDocument} from '@/src/platform/theme';
import {
  PreviewStylePopover,
  type PreviewStylePopoverProps,
} from '@/src/components/preview/PreviewStylePopover';

/**
 * 预览「纸面与内容样式」弹层、非撤销文档呈现更新与文档色板防回流门禁测试（§8H P5）。
 */

const DOCUMENT_CSS_SOURCE = readFileSync(join(process.cwd(), 'src/styles/document.css'), 'utf8');

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

function mountPopover(props: PreviewStylePopoverProps): HTMLDivElement {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  if (!mountedContainer) {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);
  }
  act(() => {
    mountedRoot?.render(React.createElement(PreviewStylePopover, props));
  });
  return mountedContainer;
}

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

describe('PreviewStylePopover 预览呈现配置弹层', () => {
  it('支持展开、选择浅色纸面/代码块/图示主题、Escape 归还焦点与外部点击关闭', () => {
    const onPaperThemeChange = vi.fn();
    const onCodeThemeChange = vi.fn();
    const onDiagramThemeChange = vi.fn();
    const baseProps: PreviewStylePopoverProps = {
      paperTheme: 'clean-white',
      codeTheme: 'light-clean',
      diagramTheme: 'default',
      onPaperThemeChange,
      onCodeThemeChange,
      onDiagramThemeChange,
    };

    const container = mountPopover(baseProps);
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="纸面与内容样式"]',
    );
    expect(trigger).not.toBeNull();
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    act(() => {
      trigger?.click();
    });

    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('图示主题');
    expect(dialog?.textContent).not.toContain('Mermaid 图表');

    const findOption = (label: string) =>
      Array.from(dialog?.querySelectorAll('button') ?? []).find(
        (btn) => btn.textContent?.trim() === label,
      );

    expect(findOption('纯白')?.getAttribute('aria-pressed')).toBe('true');
    expect(findOption('浅色清爽')?.getAttribute('aria-pressed')).toBe('true');
    expect(findOption('默认')?.getAttribute('aria-pressed')).toBe('true');

    // 点击选项回调且保持弹层展开，便于快速组合预览。
    act(() => {
      findOption('暖纸')?.click();
    });
    expect(onPaperThemeChange).toHaveBeenCalledWith('warm-paper');
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();

    act(() => {
      findOption('深色卡片')?.click();
    });
    expect(onCodeThemeChange).toHaveBeenCalledWith('dark-card');

    act(() => {
      findOption('森林绿')?.click();
    });
    expect(onDiagramThemeChange).toHaveBeenCalledWith('forest');

    // 受控属性更新后高亮态同步切换。
    mountPopover({
      ...baseProps,
      paperTheme: 'warm-paper',
      codeTheme: 'dark-card',
      diagramTheme: 'forest',
    });
    const updatedDialog = container.querySelector('[role="dialog"]');
    const findUpdated = (label: string) =>
      Array.from(updatedDialog?.querySelectorAll('button') ?? []).find(
        (btn) => btn.textContent?.trim() === label,
      );
    expect(findUpdated('暖纸')?.getAttribute('aria-pressed')).toBe('true');
    expect(findUpdated('纯白')?.getAttribute('aria-pressed')).toBe('false');
    expect(findUpdated('森林绿')?.getAttribute('aria-pressed')).toBe('true');

    // 按 Escape 关闭并归还焦点给触发按钮。
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // 再次展开后点击弹层外部关闭。
    act(() => {
      trigger?.click();
    });
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('历史 dark-slate 文档纸面在弹层中自动归一化高亮为纯白', () => {
    const container = mountPopover({
      paperTheme: 'dark-slate',
      codeTheme: 'light-clean',
      diagramTheme: 'default',
      onPaperThemeChange: vi.fn(),
      onCodeThemeChange: vi.fn(),
      onDiagramThemeChange: vi.fn(),
    });

    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="纸面与内容样式"]',
    );
    act(() => {
      trigger?.click();
    });

    const buttons = Array.from(container.querySelectorAll('[role="dialog"] button'));
    const cleanWhite = buttons.find((btn) => btn.textContent?.trim() === '纯白');
    expect(cleanWhite?.getAttribute('aria-pressed')).toBe('true');
    expect(buttons.some((btn) => btn.textContent?.includes('dark-slate'))).toBe(false);
  });
});

describe('文档呈现纯更新器与非撤销会话语义（§8A D2 / §8H P5）', () => {
  it('withPaperTheme / withCodeTheme / withDiagramTheme 仅在实际变更时递增 revision', () => {
    const doc = createNewDocument('样式纯函数');
    expect(withPaperTheme(doc, 'clean-white')).toBe(doc);
    expect(withCodeTheme(doc, 'light-clean')).toBe(doc);
    expect(withDiagramTheme(doc, 'default')).toBe(doc);

    const p = withPaperTheme(doc, 'soft-sage');
    expect(p.revision).toBe(doc.revision + 1);
    expect(p.theme.paperTheme).toBe('soft-sage');

    const c = withCodeTheme(p, 'dark-card');
    expect(c.revision).toBe(p.revision + 1);
    expect(c.theme.codeTheme).toBe('dark-card');

    const m = withDiagramTheme(c, 'neutral');
    expect(m.revision).toBe(c.revision + 1);
    expect(m.theme.diagramTheme).toBe('neutral');
  });

  it('recordUndo: false 不压入撤销栈、不清空重做栈，且文字撤销/重做保留最新呈现主题', () => {
    const sessions = new DocumentSessions();
    const initial = createNewDocument('撤销隔离测试');
    sessions.open(initial);

    // 两次文字编辑 + 一次撤销，建立非空 undo 与 redo 栈。
    const edit1 = {...initial, revision: initial.revision + 1, markdown: '# 第一版'};
    sessions.update(edit1);
    const edit2 = {...edit1, revision: edit1.revision + 1, markdown: '# 第二版'};
    sessions.update(edit2);
    expect(sessions.undo(initial.id)).toBe(true);

    const beforeTheme = sessions.read(initial.id);
    expect(beforeTheme.document.markdown).toBe('# 第一版');
    expect(beforeTheme.canUndo).toBe(true);
    expect(beforeTheme.canRedo).toBe(true);

    // 切换纸面、代码块与图示主题（recordUndo: false）：不污染 undo/redo 栈。
    const themed1 = withPaperTheme(beforeTheme.document, 'warm-paper');
    sessions.update(themed1, {recordUndo: false});
    const themed2 = withCodeTheme(themed1, 'dark-card');
    sessions.update(themed2, {recordUndo: false});
    const themed3 = withDiagramTheme(themed2, 'forest');
    sessions.update(themed3, {recordUndo: false});

    const afterTheme = sessions.read(initial.id);
    expect(afterTheme.canUndo).toBe(true);
    expect(afterTheme.canRedo).toBe(true);
    expect(afterTheme.document.theme.paperTheme).toBe('warm-paper');
    expect(afterTheme.document.theme.codeTheme).toBe('dark-card');
    expect(afterTheme.document.theme.diagramTheme).toBe('forest');

    // 仅一步撤销即回到初始正文（证明三次样式切换未压入撤销栈），且保留刚选好的呈现主题。
    expect(sessions.undo(initial.id)).toBe(true);
    expect(sessions.undo(initial.id)).toBe(false);
    const afterUndo = sessions.read(initial.id).document;
    expect(afterUndo.markdown).toBe(initial.markdown);
    expect(afterUndo.theme.paperTheme).toBe('warm-paper');
    expect(afterUndo.theme.codeTheme).toBe('dark-card');
    expect(afterUndo.theme.diagramTheme).toBe('forest');

    // 重做两次文字即回到第二版（证明样式切换未清空 redo 栈），且仍保留呈现主题。
    expect(sessions.redo(initial.id)).toBe(true);
    expect(sessions.redo(initial.id)).toBe(true);
    expect(sessions.redo(initial.id)).toBe(false);
    const afterRedo = sessions.read(initial.id).document;
    expect(afterRedo.markdown).toBe('# 第二版');
    expect(afterRedo.theme.paperTheme).toBe('warm-paper');
    expect(afterRedo.theme.codeTheme).toBe('dark-card');
    expect(afterRedo.theme.diagramTheme).toBe('forest');
  });
});

describe('文档呈现色板与 src/styles/document.css 防回流门禁（红测）', () => {
  it('真实 src/styles/document.css 与内置浅色纸面/代码块色系表全部通过', () => {
    expect(checkDocumentPresentationPalettes(DOCUMENT_CSS_SOURCE)).toEqual([]);
  });

  it('document.css 出现 oklch() 时门禁变红', () => {
    const bad = `${DOCUMENT_CSS_SOURCE}\n.mf-doc { color: oklch(0.5 0.1 180); }`;
    const failures = checkDocumentPresentationPalettes(bad);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join('\n')).toContain('oklch()');
  });

  it('document.css 引用工作界面变量 --mf-canvas 时门禁变红', () => {
    const bad = `${DOCUMENT_CSS_SOURCE}\n.mf-doc { background: var(--mf-canvas); }`;
    const failures = checkDocumentPresentationPalettes(bad);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join('\n')).toContain('--mf-canvas');
  });

  it('document.css 缺失代码块或纸面语义变量引用时门禁变红', () => {
    const missingCodeVar = DOCUMENT_CSS_SOURCE.replaceAll('--mf-code-keyword', '--mf-removed');
    expect(checkDocumentPresentationPalettes(missingCodeVar).join('\n')).toContain(
      '--mf-code-keyword',
    );

    const missingPaperVar = DOCUMENT_CSS_SOURCE.replaceAll('--mf-doc-quote-bg', '--mf-removed');
    expect(checkDocumentPresentationPalettes(missingPaperVar).join('\n')).toContain(
      '--mf-doc-quote-bg',
    );
  });

  it('.mf-document-shell 写死背景色时门禁变红', () => {
    const hardcoded = DOCUMENT_CSS_SOURCE.replace(
      'background: transparent;',
      'background: #ffffff;',
    );
    const failures = checkDocumentPresentationPalettes(hardcoded);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join('\n')).toContain('.mf-document-shell');
  });
});

describe('工作界面主题与文档呈现主题严格正交验收', () => {
  it('工作界面深/浅切换不改动文档呈现样式，改动文档呈现样式也不改动工作界面根变量', () => {
    const doc0 = createNewDocument('双体系正交性');
    const docStyled = withDiagramTheme(
      withCodeTheme(withPaperTheme(doc0, 'soft-sage'), 'dark-card'),
      'dark',
    );
    const styleBeforeUiToggle = documentStyle(docStyled.theme);

    applyThemeToDocument(resolveUiTheme({mode: 'dark', themeId: 'default'}, 'light'));
    expect(document.documentElement.style.getPropertyValue('--mf-canvas')).toBe(
      DEFAULT_DARK_TOKENS.canvas,
    );
    expect(documentStyle(docStyled.theme)).toEqual(styleBeforeUiToggle);

    applyThemeToDocument(resolveUiTheme({mode: 'light', themeId: 'default'}, 'dark'));
    expect(document.documentElement.style.getPropertyValue('--mf-canvas')).toBe(
      DEFAULT_LIGHT_TOKENS.canvas,
    );
    expect(documentStyle(docStyled.theme)).toEqual(styleBeforeUiToggle);

    // 切换文档呈现主题，工作界面根变量保持原状。
    const docRestyled = withPaperTheme(docStyled, 'warm-paper');
    expect(documentStyle(docRestyled.theme)['--mf-paper']).toBe('#fbf7ee');
    expect(document.documentElement.dataset.colorScheme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--mf-canvas')).toBe(
      DEFAULT_LIGHT_TOKENS.canvas,
    );
  });
});

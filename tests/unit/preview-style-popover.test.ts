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
  withFormulaTheme,
  withPaperTheme,
} from '@/src/application/workspace/documentOptions';
import {resolveUiTheme} from '@/src/application/theme/registry';
import {
  DEFAULT_DARK_TOKENS,
  DEFAULT_LIGHT_TOKENS,
  DEFAULT_UI_THEME,
} from '@/src/application/theme/palettes/default';
import {applyThemeToDocument} from '@/src/platform/theme';
import {SettingsDialog, type SettingsDialogProps} from '@/src/components/settings/SettingsDialog';
import {Sidebar} from '@/src/components/workspace/Sidebar';

/**
 * 统一设置面板（工作台 / 文档呈现：纸面·代码块·图形·公式 / 纸张与导出）、
 * 侧栏顶部操作行、非撤销文档呈现更新与文档色板防回流门禁测试。
 */

const DOCUMENT_CSS_SOURCE = readFileSync(join(process.cwd(), 'src/styles/document.css'), 'utf8');

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

function mountElement(element: React.ReactElement): HTMLDivElement {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  if (!mountedContainer) {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);
  }
  act(() => {
    mountedRoot?.render(element);
  });
  return mountedContainer;
}

function makeSettingsProps(overrides: Partial<SettingsDialogProps> = {}): SettingsDialogProps {
  return {
    open: true,
    onClose: vi.fn(),
    softWrap: true,
    onSoftWrapChange: vi.fn(),
    maxWidth: 1024,
    onMaxWidthChange: vi.fn(),
    themePreference: {mode: 'dark', themeId: 'default'},
    availableThemes: [DEFAULT_UI_THEME],
    onThemeChange: vi.fn(),
    resolvedColorScheme: 'dark',
    fullscreenChrome: {topBar: false, statusBar: false},
    onFullscreenChromeChange: vi.fn(),
    paperTheme: 'clean-white',
    codeTheme: 'light-clean',
    formulaTheme: 'document-ink',
    diagramTheme: 'default',
    onPaperThemeChange: vi.fn(),
    onCodeThemeChange: vi.fn(),
    onFormulaThemeChange: vi.fn(),
    onDiagramThemeChange: vi.fn(),
    paperSize: 'A4',
    onPaperSizeChange: vi.fn(),
    imageQuality: 80,
    onImageQualityChange: vi.fn(),
    ...overrides,
  };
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

describe('SettingsDialog 统一设置面板（工作台 / 文档呈现 / 纸张与导出）', () => {
  it('统一展示工作台、文档呈现（纸面 / 代码块 / 图形 / 公式）与纸张导出，并支持实时切换', () => {
    // jsdom 原生 dialog.showModal / close polyfill
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };

    const onPaperThemeChange = vi.fn();
    const onCodeThemeChange = vi.fn();
    const onFormulaThemeChange = vi.fn();
    const onDiagramThemeChange = vi.fn();
    const baseProps = makeSettingsProps({
      onPaperThemeChange,
      onCodeThemeChange,
      onFormulaThemeChange,
      onDiagramThemeChange,
    });

    const container = mountElement(React.createElement(SettingsDialog, baseProps));
    const dialog = container.querySelector('dialog');
    expect(dialog).not.toBeNull();
    expect(dialog?.hasAttribute('open')).toBe(true);

    // 新术语核对：「纸面」「代码块」「公式」「图形」，不再使用「浅色纸面」「Mermaid 图表」「图示主题」
    const text = dialog?.textContent ?? '';
    expect(text).toContain('工作台设置');
    expect(text).toContain('文档呈现');
    expect(text).toContain('纸面');
    expect(text).toContain('代码块');
    expect(text).toContain('公式');
    expect(text).toContain('深色板书');
    expect(text).toContain('图形');
    expect(text).toContain('PlantUML');
    expect(text).not.toContain('浅色纸面');
    expect(text).not.toContain('Mermaid 图表');
    expect(text).not.toContain('图示主题');

    const findOption = (label: string) =>
      Array.from(dialog?.querySelectorAll('button') ?? []).find((btn) =>
        btn.textContent?.trim().endsWith(label),
      );

    expect(findOption('纯白')?.getAttribute('aria-pressed')).toBe('true');
    expect(findOption('浅色清爽')?.getAttribute('aria-pressed')).toBe('true');
    expect(findOption('跟随正文')?.getAttribute('aria-pressed')).toBe('true');
    expect(findOption('默认')?.getAttribute('aria-pressed')).toBe('true');

    act(() => {
      findOption('暖纸')?.click();
      findOption('深色卡片')?.click();
      findOption('深色板书')?.click();
      findOption('森林绿')?.click();
    });
    expect(onPaperThemeChange).toHaveBeenCalledWith('warm-paper');
    expect(onCodeThemeChange).toHaveBeenCalledWith('dark-card');
    expect(onFormulaThemeChange).toHaveBeenCalledWith('dark-chalk');
    expect(onDiagramThemeChange).toHaveBeenCalledWith('forest');

    mountElement(
      React.createElement(SettingsDialog, {
        ...baseProps,
        paperTheme: 'warm-paper',
        codeTheme: 'dark-card',
        formulaTheme: 'dark-chalk',
        diagramTheme: 'forest',
      }),
    );
    const findUpdated = (label: string) =>
      Array.from(container.querySelectorAll('dialog button')).find((btn) =>
        btn.textContent?.trim().endsWith(label),
      );
    expect(findUpdated('暖纸')?.getAttribute('aria-pressed')).toBe('true');
    expect(findUpdated('纯白')?.getAttribute('aria-pressed')).toBe('false');
    expect(findUpdated('深色板书')?.getAttribute('aria-pressed')).toBe('true');
    expect(findUpdated('跟随正文')?.getAttribute('aria-pressed')).toBe('false');
    expect(findUpdated('森林绿')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('全屏显示：点击文字即可切换勾选（label 包住控件，点击转发 ✓）', () => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };

    const onFullscreenChromeChange = vi.fn();
    const container = mountElement(
      React.createElement(SettingsDialog, {
        ...makeSettingsProps(),
        onFullscreenChromeChange,
      }),
    );
    // **点的是文字不是框** ✓：label 包住控件 ⇒⇒ 文字上的点击转发给控件 ✓（一般认知 ✓）。
    const labels = Array.from(container.querySelectorAll('dialog label'));
    const target = labels.find((label) => label.textContent?.includes('显示状态栏'));
    expect(target).toBeDefined();
    const input = target!.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(input.checked).toBe(false);
    act(() => {
      target!.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
    });
    expect(onFullscreenChromeChange).toHaveBeenCalledWith({topBar: false, statusBar: true});
  });

  it('点遮罩守卫：按下在面板内、click 落到对话框本体不再误关（按下+抬起配对 ✓）', () => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };

    const onClose = vi.fn();
    const container = mountElement(
      React.createElement(SettingsDialog, {...makeSettingsProps(), onClose}),
    );
    const dialog = container.querySelector('dialog') as HTMLDialogElement;
    const label = Array.from(dialog.querySelectorAll('label')).find((item) =>
      item.textContent?.includes('显示状态栏'),
    )!;
    // **抖动链** ✓：按下在文字（面板内 ✓）→ 因抖动 click 落到对话框本体 ✗ 旧守卫误关 ✓ 新守卫不关 ✓。
    label.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
    dialog.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    expect(onClose).not.toHaveBeenCalled();
    // **点遮罩** ✓：按下与抬起都在对话框本体 = 真正点了遮罩 ✓ → 关 ✓。
    dialog.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
    dialog.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('历史 dark-slate 文档纸面在设置面板中自动归一化高亮为纯白', () => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };

    const container = mountElement(
      React.createElement(SettingsDialog, makeSettingsProps({paperTheme: 'dark-slate'})),
    );
    const buttons = Array.from(container.querySelectorAll('dialog button'));
    const cleanWhite = buttons.find((btn) => btn.textContent?.trim() === '纯白');
    expect(cleanWhite?.getAttribute('aria-pressed')).toBe('true');
    expect(buttons.some((btn) => btn.textContent?.includes('dark-slate'))).toBe(false);
  });
});

describe('Sidebar 操作行均衡排布', () => {
  it('桌面端与 Web 同构：新建 + 打开两等分（统一的打开语义，导入入口已并门，2026-12-24）', () => {
    const doc = createNewDocument('大纲测试');
    const container = mountElement(
      React.createElement(Sidebar, {
        documents: [doc],
        currentDocId: doc.id,
        onSelectDoc: vi.fn(),
        onCreateDoc: vi.fn(),
        onDeleteDoc: vi.fn(),
        onImportFiles: vi.fn(),
        onOpenNative: vi.fn(),
        importBusy: false,
        onScrollToHeading: vi.fn(),
        currentMarkdown: doc.markdown,
      }),
    );

    const actionBar = container.querySelector('aside > div');
    expect(actionBar?.className).toContain('grid-cols-2');
    const actionButtons = Array.from(actionBar?.querySelectorAll('button') ?? []);
    expect(actionButtons.map((b) => b.textContent?.trim())).toEqual(['新建', '打开']);
    expect(actionButtons[0]?.getAttribute('aria-label')).toBe('新建文档');

    // **导入入口已并门** ✓：html 载荷走打开的绑定管线 ✓（拖放本就走它 ✓ ⇒⇒ 同一文件一个行为 ✓）。
    const allImportButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === '导入',
    );
    expect(allImportButtons).toHaveLength(0);
    // 桌面端不再渲染浏览器 file input（那是 Web 打开文件的入口 ✓）。
    expect(container.querySelectorAll('input[type=file]')).toHaveLength(0);
  });

  it('双击文档名切换到大纲页（2026-12-24）', () => {
    const doc = createNewDocument('双击大纲测试');
    const container = mountElement(
      React.createElement(Sidebar, {
        documents: [doc],
        currentDocId: doc.id,
        onSelectDoc: vi.fn(),
        onCreateDoc: vi.fn(),
        onDeleteDoc: vi.fn(),
        onImportFiles: vi.fn(),
        importBusy: false,
        onScrollToHeading: vi.fn(),
        currentMarkdown: doc.markdown,
      }),
    );

    const outlineTab = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.trim().startsWith('大纲'),
    );
    expect(outlineTab?.className).not.toContain('bg-surface-elevated');

    const row = container.querySelector<HTMLElement>(
      'aside div[title="单击打开文档；双击查看大纲"]',
    );
    expect(row).not.toBeNull();
    act(() => {
      row!.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
    });
    expect(outlineTab?.className).toContain('bg-surface-elevated');
  });

  it('Web 端在顶部操作行等分排列新建文档与打开文件', () => {
    const doc = createNewDocument('Web 侧栏测试');
    const container = mountElement(
      React.createElement(Sidebar, {
        documents: [doc],
        currentDocId: doc.id,
        onSelectDoc: vi.fn(),
        onCreateDoc: vi.fn(),
        onDeleteDoc: vi.fn(),
        onImportFiles: vi.fn(),
        importBusy: false,
        onScrollToHeading: vi.fn(),
        currentMarkdown: doc.markdown,
      }),
    );

    const actionBar = container.querySelector('aside > div');
    expect(actionBar?.className).toContain('grid-cols-2');
    const actionButtons = Array.from(actionBar?.querySelectorAll('button') ?? []);
    expect(actionButtons.map((b) => b.textContent?.trim())).toEqual(['新建文档', '打开文件']);
    expect(actionButtons[0]?.getAttribute('aria-label')).toBe('新建文档');
  });
});

describe('文档呈现纯更新器与非撤销会话语义（§8A D2 / §8H P5）', () => {
  it('withPaperTheme / withCodeTheme / withFormulaTheme / withDiagramTheme 仅在实际变更时递增 revision', () => {
    const doc = createNewDocument('样式纯函数');
    expect(withPaperTheme(doc, 'clean-white')).toBe(doc);
    expect(withCodeTheme(doc, 'light-clean')).toBe(doc);
    expect(withFormulaTheme(doc, 'document-ink')).toBe(doc);
    expect(withDiagramTheme(doc, 'default')).toBe(doc);

    const p = withPaperTheme(doc, 'soft-sage');
    expect(p.revision).toBe(doc.revision + 1);
    expect(p.theme.paperTheme).toBe('soft-sage');

    const c = withCodeTheme(p, 'dark-card');
    expect(c.revision).toBe(p.revision + 1);
    expect(c.theme.codeTheme).toBe('dark-card');

    const f = withFormulaTheme(c, 'dark-chalk');
    expect(f.revision).toBe(c.revision + 1);
    expect(f.theme.formulaTheme).toBe('dark-chalk');

    const m = withDiagramTheme(f, 'neutral');
    expect(m.revision).toBe(f.revision + 1);
    expect(m.theme.diagramTheme).toBe('neutral');

    // 验证深色板书公式主题：块级公式为浅字暗板，行内公式在浅色纸面上仍保持深墨可读
    const vars = documentStyle(m.theme);
    expect(vars['--mf-formula-ink']).toBe('#f8fafc');
    expect(vars['--mf-formula-inline-ink']).toBe('#1e293b');
    expect(vars['--mf-formula-block-bg']).toBe('#18202c');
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

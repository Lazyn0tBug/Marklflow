import {expect, type Locator, type Page} from '@playwright/test';

/**
 * 端到端的**编辑器测试对象** ✓（CodeMirror 6 内核）。
 *
 * ⇒⇒ 用例只经这里碰编辑器 ⇒⇒ 定位靠无障碍名 `role=textbox`（`aria-label="Markdown 编辑器"`）；
 * ⇒⇒ 页内脚本（`page.evaluate` 里）经 `window.__markflowEditor` 读写 ⇒⇒ 底层走 CM6 DOM 桥接（`Symbol.for('markflow.editorBridge')`）。
 */
export const EDITOR_LABEL = 'Markdown 编辑器';

/** 编辑面的 CSS 选择器 ⇒⇒ 只给按选择器量样式的辅助函数用（如边距用例）⇒⇒ 别处一律用 `sourceEditor` ✓ */
export const EDITOR_SELECTOR = `[aria-label="${EDITOR_LABEL}"]`;

interface EditorDomBridge {
  read(): string;
  write(text: string): void;
  select(from: number, to: number): void;
  selection(): [number, number];
}

/** 页内脚本用的编辑器读写口 ✓（只读写文字，不碰几何）。 */
export interface EditorProbe {
  /** 编辑器里此刻的全文。 */
  read(): string;
  /** 像用户一次编辑那样把全文换成 `text` ⇒⇒ 走编辑器自己的变更通路 ✓。 */
  write(text: string): void;
  /** 编辑面的外框（同步脚本里量位置用）。 */
  box(): DOMRect;
}

declare global {
  interface Window {
    __markflowEditor: EditorProbe;
  }
}

/**
 * 装到每个页面上的初始化脚本 ✓ ⇒⇒ 必须自包含（会被序列化进页面）⇒⇒⇒④
 * 经 CM6 挂在 `.cm-content` 上的 `Symbol.for('markflow.editorBridge')` 读写文档。
 */
export function installEditorProbe(label: string): void {
  const bridgeSymbol = Symbol.for('markflow.editorBridge');
  const surface = (): HTMLElement => {
    const element = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
    if (!element) throw new Error('Missing editor: ' + label);
    return element;
  };
  const bridge = (): EditorDomBridge => {
    const element = surface();
    const attached = Reflect.get(element, bridgeSymbol) as EditorDomBridge | undefined;
    if (!attached) throw new Error('Missing editor bridge on: ' + label);
    return attached;
  };
  window.__markflowEditor = {
    read: () => bridge().read(),
    write: (text) => bridge().write(text),
    box: () => surface().getBoundingClientRect(),
  };
}

/** 编辑器测试对象 ✓：一页（或一个区域）里的那一个源码编辑器。 */
export class SourceEditor {
  /** 编辑面 ⇒⇒ 键盘、焦点、可见性都对它 ✓。 */
  readonly input: Locator;

  constructor(scope: Page | Locator) {
    this.input = scope.getByRole('textbox', {name: EDITOR_LABEL, exact: true});
  }

  /** 等编辑器出现（启动用）。 */
  async waitFor(options?: {timeout?: number}): Promise<void> {
    await this.input.waitFor({state: 'visible', ...options});
  }

  async expectVisible(options?: {timeout?: number}): Promise<void> {
    await expect(this.input).toBeVisible(options);
  }

  /** 断言编辑器不在页上（例如存储打不开时）。 */
  async expectAbsent(): Promise<void> {
    await expect(this.input).toHaveCount(0);
  }

  /** 把全文换成 `text` ✓（一次替换，不是逐键）。 */
  async fill(text: string): Promise<void> {
    await this.input.evaluate((element, next) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      attached.write(next);
    }, text);
  }

  /** 编辑器里此刻的全文。 */
  async text(): Promise<string> {
    return this.input.evaluate((element) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      return attached.read();
    });
  }

  /** 断言全文（会重试到超时）。 */
  async expectText(text: string | RegExp, options?: {timeout?: number}): Promise<void> {
    if (text instanceof RegExp) {
      await expect.poll(() => this.text(), options).toMatch(text);
      return;
    }
    await expect.poll(() => this.text(), options).toBe(text);
  }

  /** 断言全文**不是**某个值（会重试到超时）。 */
  async expectNotText(text: string | RegExp): Promise<void> {
    if (text instanceof RegExp) {
      await expect.poll(() => this.text()).not.toMatch(text);
      return;
    }
    await expect.poll(() => this.text()).not.toBe(text);
  }

  async focus(): Promise<void> {
    await this.input.focus();
  }

  async click(options?: Parameters<Locator['click']>[0]): Promise<void> {
    await this.input.click(options);
  }

  /** 按一个键或组合键（如 `Control+z`）。 */
  async press(key: string): Promise<void> {
    await this.input.press(key);
  }

  /** 逐字键入 ⇒⇒ 走真实的键盘事件 ✓。 */
  async type(text: string): Promise<void> {
    await this.input.pressSequentially(text);
  }

  /** 选中 `[start, end)`（按字符偏移）。 */
  async select(start: number, end: number = start): Promise<void> {
    await this.input.evaluate(
      (element, [from, to]) => {
        const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
          | EditorDomBridge
          | undefined;
        if (!attached) throw new Error('Missing editor bridge');
        attached.select(from!, to!);
      },
      [start, end],
    );
  }

  /** 此刻的选区 `[start, end]`（按字符偏移）。 */
  async selection(): Promise<[number, number]> {
    return this.input.evaluate((element) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      return attached.selection();
    });
  }

  /** 全文有几行（按 `\n` 数）。 */
  async lineCount(): Promise<number> {
    return (await this.text()).split('\n').length;
  }
}

/** 取一页（或一个区域）里的源码编辑器。 */
export function sourceEditor(scope: Page | Locator): SourceEditor {
  return new SourceEditor(scope);
}

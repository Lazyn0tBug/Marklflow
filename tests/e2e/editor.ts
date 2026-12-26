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

export interface EditorScrollMetrics {
  scrollTop: number;
  scrollLeft: number;
  scrollHeight: number;
  scrollWidth: number;
  clientHeight: number;
  clientWidth: number;
}

export interface EditorGutterParity {
  matched: number;
  totalLines: number;
  worst: number;
  wrapped: number;
  lineHeights: number[];
  gutterHeights: number[];
  totalDelta: number;
}

interface EditorDomBridge {
  read(): string;
  write(text: string): void;
  select(from: number, to: number): void;
  selection(): [number, number];
  scrollTop(): number;
  setScrollTop(top: number, emitScroll?: boolean): void;
  scrollLeft(): number;
  setScrollLeft(left: number): void;
  scrollMetrics(): EditorScrollMetrics;
  lineAtRatio(ratio?: number): number;
  scrollToLine(line: number, align?: 'top' | 'center'): void;
  gutterLineParity(): EditorGutterParity;
}

/** 页内脚本用的编辑器读写口 ✓。 */
export interface EditorProbe {
  /** 编辑器里此刻的全文。 */
  read(): string;
  /** 像用户一次编辑那样把全文换成 `text` ⇒⇒ 走编辑器自己的变更通路 ✓。 */
  write(text: string): void;
  /** 编辑器可见视口外框（`.cm-scroller`，避免长文档 `.cm-content` 高度溢出视口）。 */
  box(): DOMRect;
  /** 读取滚动顶像素。 */
  scrollTop(): number;
  /** 设置滚动顶像素。 */
  setScrollTop(top: number, emitScroll?: boolean): void;
  /** 相对当前位置增量滚动。 */
  scrollBy(deltaY: number): void;
  /** 调整编辑器宿主宽度并强制一次同步布局（用于验证同拍几何变更不覆写锚点）。 */
  setHostWidth(width: string): void;
}

declare global {
  interface Window {
    __markflowEditor: EditorProbe;
  }
}

/**
 * 装到每个页面上的初始化脚本 ✓ ⇒⇒ 必须自包含（会被序列化进页面）⇒⇒⇒④
 * 经 CM6 挂在 `.cm-content` 上的 `Symbol.for('markflow.editorBridge')` 读写文档与滚动。
 */
export function installEditorProbe(label: string): void {
  const bridgeSymbol = Symbol.for('markflow.editorBridge');
  const surface = (): HTMLElement => {
    const element = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
    if (!element) throw new Error('Missing editor: ' + label);
    return element;
  };
  const scroller = (): HTMLElement => {
    const element = surface().closest<HTMLElement>('.cm-scroller');
    if (!element) throw new Error('Missing editor scroller: ' + label);
    return element;
  };
  const host = (): HTMLElement => {
    const element = surface().closest<HTMLElement>('.mf-editor-host');
    if (!element) throw new Error('Missing editor host: ' + label);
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
    box: () => scroller().getBoundingClientRect(),
    scrollTop: () => bridge().scrollTop(),
    setScrollTop: (top, emitScroll = false) => bridge().setScrollTop(top, emitScroll),
    scrollBy: (deltaY) => {
      const current = bridge().scrollTop();
      bridge().setScrollTop(current + deltaY);
    },
    setHostWidth: (width) => {
      const frame = host();
      frame.style.width = width;
      frame.style.flex = 'none';
      void scroller().clientWidth;
    },
  };
}

/** 编辑器测试对象 ✓：一页（或一个区域）里的那一个源码编辑器。 */
export class SourceEditor {
  /** 编辑面（`.cm-content`）⇒⇒ 键盘、焦点、可见性都对它 ✓。 */
  readonly input: Locator;
  /** 滚动视口（`.cm-scroller`）。 */
  readonly scroller: Locator;
  /** 居中宿主容器（`.mf-editor-host`，承载 `max-width`）。 */
  readonly host: Locator;

  constructor(scope: Page | Locator) {
    this.input = scope.getByRole('textbox', {name: EDITOR_LABEL, exact: true});
    this.scroller = scope.locator('.cm-scroller').first();
    this.host = scope.locator('.mf-editor-host').first();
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

  async isFocused(): Promise<boolean> {
    return this.input.evaluate(
      (element) => document.activeElement === element || element.contains(document.activeElement),
    );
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

  /** 当前纵向滚动位置（来自 `.cm-scroller`）。 */
  async scrollTop(): Promise<number> {
    return this.input.evaluate((element) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      return attached.scrollTop();
    });
  }

  /** 设置纵向滚动位置（可选立即派发 `scroll` 事件）。 */
  async setScrollTop(top: number, options?: {emitScroll?: boolean}): Promise<void> {
    await this.input.evaluate(
      (element, [value, emit]) => {
        const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
          | EditorDomBridge
          | undefined;
        if (!attached) throw new Error('Missing editor bridge');
        attached.setScrollTop(value, emit);
      },
      [top, Boolean(options?.emitScroll)] as const,
    );
  }

  /** 当前横向滚动位置（来自 `.cm-scroller`）。 */
  async scrollLeft(): Promise<number> {
    return this.input.evaluate((element) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      return attached.scrollLeft();
    });
  }

  /** 设置横向滚动位置。 */
  async setScrollLeft(left: number): Promise<void> {
    await this.input.evaluate((element, value) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      attached.setScrollLeft(value);
    }, left);
  }

  /** 读取滚动容器尺寸与滚动偏移（来自 `.cm-scroller`）。 */
  async scrollMetrics(): Promise<EditorScrollMetrics> {
    return this.input.evaluate((element) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      return attached.scrollMetrics();
    });
  }

  /** 读取视口指定垂直比例（0=顶，0.5=中心）处对应的 1-based 逻辑行（含小数行内进度）。 */
  async lineAt(ratio = 0): Promise<number> {
    return this.input.evaluate((element, r) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      return attached.lineAtRatio(r);
    }, ratio);
  }

  /** 将指定 1-based 逻辑行滚动到视口顶部或中心（支持虚拟化长文档）。 */
  async scrollToLine(line: number, align: 'top' | 'center' = 'top'): Promise<void> {
    await this.input.evaluate(
      (element, [target, mode]) => {
        const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
          | EditorDomBridge
          | undefined;
        if (!attached) throw new Error('Missing editor bridge');
        attached.scrollToLine(target, mode);
      },
      [line, align] as const,
    );
  }

  /** 测量可见行号元素与 `.cm-line` 实际行高的逐行一致性。 */
  async gutterLineParity(): Promise<EditorGutterParity> {
    return this.input.evaluate((element) => {
      const attached = Reflect.get(element, Symbol.for('markflow.editorBridge')) as
        | EditorDomBridge
        | undefined;
      if (!attached) throw new Error('Missing editor bridge');
      return attached.gutterLineParity();
    });
  }

  /** 读取当前软换行状态（`data-wrap="soft" | "off"`）。 */
  async wrapMode(): Promise<'soft' | 'off' | null> {
    const value = await this.input.getAttribute('data-wrap');
    return value === 'soft' || value === 'off' ? value : null;
  }

  /** 断言软换行状态。 */
  async expectWrap(mode: 'soft' | 'off'): Promise<void> {
    await expect(this.input).toHaveAttribute('data-wrap', mode);
  }

  /** 当前已渲染到 DOM 中的 `.cm-line` 行元素数量（用于校验虚拟化）。 */
  async renderedLineCount(): Promise<number> {
    return this.input.locator('.cm-line').count();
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

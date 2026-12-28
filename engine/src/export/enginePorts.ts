/**
 * **引擎对宿主的全部要求** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) §3 ✓）。
 *
 * **模型**：引擎不知道应用 ✓、不知道平台适配 ✓、不知道宿主全局 ✓ ⇒⇒
 * 哈希、nonce、同源判定、远端读取**经端口进来** ✓ ⇒⇒ 端口后面是 Web 宿主、
 * jsdom 还是原生实现，引擎不感知 ✓（统一的是契约，不是机制 ✓）。
 *
 * **装配一次** ✓：宿主启动（App）与测试装配（vitest setup）各装一次 ✓
 * ⇒⇒ 不在 `collectAssets` 那样的宽调用面上逐签名搬参数 ✓（翻新成本与解耦无关 ✓）。
 * **未安装 ⇒ 明确报错** ✓ ⇒⇒ 不静默猜一个宿主 ✓（能力缺席要说出来 ✓）。
 *
 * **不归它管** ✓：DOM 宿主（R2 的 `dom()` ✓）、调度（R3 随 SharedDom 入引擎 ✓）。
 */

/** **引擎需要的最小元素面** ✓（结构化 ✓：不在引擎里点名宿主的 DOM 全局 ✓）。 */
export interface DomElement {
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  /** **子树 HTML 读写** ✓（图表替换等局部写回经结构化端口完成，不碰 `document` 全局 ✓）。 */
  innerHTML: string;
  /** **结构化父级与选择器走查** ✓（SVG 作用域与诊断行号定位不依赖活 DOM 全局类型 ✓）。 */
  readonly parentElement: DomElement | null;
  closest(selector: string): DomElement | null;
  querySelectorAll(selector: string): DomElementList;
  /** **元素文本** ✓（源载荷提取要它 ✓）：结构化面的一员，不是宿主全局 ✓。 */
  readonly textContent: string | null;
  /** **元素名** ✓（检查器按标签审计要它 ✓）。 */
  readonly localName: string;
  /** **属性清单** ✓（名值对数组 ✓）：审计任意作者属性要它 ✓（DOM 的 NamedNodeMap 不可迭代 ⇒⇒ 结构化直接给数组 ✓）。 */
  attributes(): readonly {name: string; value: string}[];
}
export interface DomElementList {
  [Symbol.iterator](): IterableIterator<DomElement>;
}
/** **HTML 容器** ✓：innerHTML 进 ✓、元素走查与序列化出的 HTML 出 ✓。 */
export interface DomContainer {
  querySelectorAll(selector: string): DomElementList;
  /** **首个命中** ✓：存在性检查用 ✓。 */
  querySelector(selector: string): DomElement | null;
  readonly innerHTML: string;
}
/** **XML 文档（SVG 内联用）** ✓：解析失败自己认（查 `parsererror` ✓）。 */
export interface XmlDocument {
  readonly documentElement: {nodeName: string} | null;
  querySelector(selector: string): {nodeName: string} | null;
}
/** **净化器实例** ✓（2026-12-16 分域 ✓）：实例由宿主造（绑定宿主 window ✓）；
 * **策略在引擎** ✓（钩子与允许集由引擎配置 ✓）——引擎不点名 `window` / `DOMPurify` ✓。 */
export interface PurifierHost {
  sanitize(input: string, config?: Record<string, unknown>): string;
  addHook(
    event: 'uponSanitizeAttribute',
    hook: (
      node: {nodeName: string},
      data: {attrName: string; attrValue: string; keepAttr: boolean},
    ) => void,
  ): unknown;
}
/** **宿主 DOM 面** ✓（R2 ✓）：机制在宿主 ✓（浏览器模板 / jsdom / 将来别的实现 ✓）⇒⇒ 引擎不碰 `document` / `DOMParser` / `XMLSerializer` / `window` 全局 ✓。 */
export interface DomHost {
  parseHtml(html: string): DomContainer;
  parseXml(markup: string): XmlDocument;
  serializeXml(node: unknown): string;
  /** 净化器实例 ✓（宿主 window 绑定 ✓）；策略在引擎 ✓。 */
  createPurifier(): PurifierHost;
}

export interface EnginePorts {
  /** 资产摘要 ✓：摘要算法是宿主的事 ✓。 */
  sha256Hex(bytes: Uint8Array): Promise<string>;
  /** 渲染 nonce ✓。 */
  createRenderNonce(): string;
  /** **自己的 origin** ✓：远端同源判定用 ✓ ⇒⇒ 引擎不读 `location` ✓。 */
  selfOrigin(): string;
  /** **远端读取（惰性取）** ✓ ⇒⇒ 每次调用时才取实现 ✓ ⇒⇒ 测试对 `globalThis.fetch` 的替换仍然拦得住 ✓。 */
  remoteFetch(): typeof fetch;
  /** **宿主 DOM** ✓（R2 ✓）。 */
  dom: DomHost;
  /**
   * **共享 DOM 调度器** ✓（R3 ✓）：引擎侧经端口取**装配的那个实例** ✓ ⇒⇒
   * 全应用仍然只有一个 DOM 属主 ✓（类在 `render/domScheduling` ✓，装配在平台层 ✓）。
   */
  scheduler: Pick<import('../render/domScheduling').SharedDom, 'step'>;
  /**
   * **确保公式引擎已就位并返回运行时句柄** ✓：宿主去把那个运行时取来并交出 ✓ ⇒⇒
   * **引擎不认路径、也不直读 `window.MathJax`** ✓ ⇒⇒ **惰性取** ✓ ⇒⇒ 没有公式的文档不必付那份代价 ✓。
   */
  ensureMathJax(): Promise<unknown>;
  /**
   * **失败上报** ✓：引擎不认应用的消息面 ✓ ⇒⇒ 结构化载荷经端口出 ✓
   * ⇒⇒ 装配方接到宿主的 failures 通道 ✓（类别字符串由装配方收窄 ✓）。
   */
  reportFailure(input: {category: string; detail: string; cause?: unknown}): void;
  /**
   * **宿主注入的扩展图形引擎适配器（可选）** ✓（如桌面端受控 PlantUML / Graphviz 适配器 ✓）：
   * 流式预览、分页预览与全部导出格式共享同一份适配器集合 ✓，未提供时仅使用引擎内置 Mermaid 与轻量 DOT ✓。
   */
  diagramAdapters?: () => readonly import('../render/diagramRender').DiagramEngineAdapter[];
}

let installed: EnginePorts | undefined;

/** **装配** ✓：宿主启动或测试 setup 调一次 ✓ ⇒⇒ 幂等（后装覆盖先装 ✓）。 */
export function installEnginePorts(table: EnginePorts): void {
  installed = table;
}

/** **取端口** ✓：未安装是装配缺失 ⇒⇒ 明确报错 ✓ ⇒⇒ 不静默降级 ✓。 */
export function enginePorts(): EnginePorts {
  if (!installed)
    throw new Error('引擎端口未安装：宿主（应用启动或测试装配）先 installEnginePorts');
  return installed;
}

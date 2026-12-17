import {installEnginePorts, type EnginePorts} from '@marklflow/engine/ports';
import DOMPurify from 'dompurify';
import {sha256Hex, createRenderNonce} from '@/src/platform/crypto';
import {reportFailure as reportToChannel, type FailureInput} from '@/src/platform/failures';
import {sharedDom} from './sharedDom';
import {loadMathJaxRuntime} from './mathJaxRuntime';

/**
 * **Web 宿主那一套引擎端口** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) §3 ✓）。
 *
 * **装配物归平台层** ✓：引擎不知道宿主 ✓ ⇒⇒ 读宿主全局（`location` ✓、`fetch` ✓、
 * `document` / `DOMParser` / `XMLSerializer` ✓）的那一半住在这里 ✓
 * ⇒⇒ 引擎侧（`export/enginePorts`）零全局 ✓。
 * 应用启动（`App.tsx`）与测试装配（`tests/setup/engine-ports.ts`）各调一次 ✓。
 *
 * **造表与装配分开** ✓（2026-12-16 ✓）：单测要包一层计数端口（验"哈希次数不回升" ✓）
 * ⇒⇒ 取**同一套表**再装 ⇒⇒ 测试不发明第二个宿主 ✓。
 */
export function webEnginePorts(): EnginePorts {
  return {
    sha256Hex,
    createRenderNonce,
    selfOrigin: () => location.origin,
    // **惰性取** ✓：调用时才读 `globalThis.fetch` ⇒⇒ 测试替换它仍然拦得住 ✓。
    remoteFetch: () => fetch,
    dom: {
      // **净化器实例绑定宿主 window** ✓（2026-12-16 分域 ✓）：策略（钩子/允许集 ✓）在引擎配 ✓。
      createPurifier() {
        return DOMPurify(window);
      },
      // **模板语义** ✓：与引擎原来的用法同源 ✓（template 不加载图片 ✓、片段原样 ✓）。
      // **元素经包装出端口** ✓：结构化面（属性三法 + 文本 + 元素名 + 属性清单数组 ✓）——
      // 引擎只见结构 ✓，不拿活 DOM ✓（2026-12-16 分域 ✓）。
      parseHtml(html) {
        const root = document.createElement('template');
        root.innerHTML = html;
        const wrap = (element: Element) => ({
          hasAttribute: element.hasAttribute.bind(element),
          getAttribute: element.getAttribute.bind(element),
          setAttribute: element.setAttribute.bind(element),
          get textContent() {
            return element.textContent;
          },
          get localName() {
            return element.localName;
          },
          attributes() {
            return Array.from(element.attributes, (attribute) => ({
              name: attribute.name,
              value: attribute.value,
            }));
          },
        });
        return {
          querySelectorAll: (selector: string) =>
            [...root.content.querySelectorAll(selector)].map(wrap),
          querySelector: (selector: string) => {
            const element = root.content.querySelector(selector);
            return element ? wrap(element) : null;
          },
          get innerHTML() {
            return root.innerHTML;
          },
        };
      },
      parseXml(markup) {
        return new DOMParser().parseFromString(markup, 'image/svg+xml');
      },
      serializeXml(node) {
        return new XMLSerializer().serializeToString(node as Node);
      },
    },
    // **同一个实例** ✓：装配的就是 sharedDom 单例 ⇒⇒ 引擎侧与测试侧仍是同一个 DOM 属主 ✓。
    scheduler: sharedDom,
    // **公式引擎运行时归宿主取** ✓ ⇒⇒ 引擎不认路径 ✓ ⇒⇒ 取的动作在这一侧 ✓ ⇒⇒
    // ⇒⇒ **惰性** ✓ ⇒⇒ 没有公式的文档不必付那份代价 ✓ ⇒⇒⇒④
    ensureMathJax: () => loadMathJaxRuntime(),
    // **失败上报出端口** ✓（§6.1 拆分后新增 ✓）：引擎不认应用消息面 ⇒⇒
    // 结构化载荷经端口出 ✓、类别字符串由装配方收窄到词表 ✓（fire-and-forget ✓）。
    reportFailure: (input) => {
      void reportToChannel(input as FailureInput);
    },
  };
}

/** **装配** ✓：与原来完全同一动作 ✓（[enginePorts](../../../engine/src/export/enginePorts.ts) 幂等 ✓）。 */
export function installWebEnginePorts(): void {
  installEnginePorts(webEnginePorts());
}

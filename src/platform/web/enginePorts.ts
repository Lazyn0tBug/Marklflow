import { installEnginePorts } from '@marklflow/engine/ports';
import {sha256Hex, createRenderNonce} from '@/src/platform/crypto';
import {reportFailure as reportToChannel, type FailureInput} from '@/src/platform/failures';
import {sharedDom} from './sharedDom';

/**
 * **Web 宿主那一套引擎端口** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) §3 ✓）。
 *
 * **装配物归平台层** ✓：引擎不知道宿主 ✓ ⇒⇒ 读宿主全局（`location` ✓、`fetch` ✓、
 * `document` / `DOMParser` / `XMLSerializer` ✓）的那一半住在这里 ✓
 * ⇒⇒ 引擎侧（`export/enginePorts`）零全局 ✓。
 * 应用启动（`App.tsx`）与测试装配（`tests/setup/engine-ports.ts`）各调一次 ✓。
 */
export function installWebEnginePorts(): void {
  installEnginePorts({
    sha256Hex,
    createRenderNonce,
    selfOrigin: () => location.origin,
    // **惰性取** ✓：调用时才读 `globalThis.fetch` ⇒⇒ 测试替换它仍然拦得住 ✓。
    remoteFetch: () => fetch,
    dom: {
      // **模板语义** ✓：与引擎原来的用法同源 ✓（template 不加载图片 ✓、片段原样 ✓）。
      parseHtml(html) {
        const root = document.createElement('template');
        root.innerHTML = html;
        return {
          querySelectorAll: (selector) => root.content.querySelectorAll(selector),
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
    // **失败上报出端口** ✓（§6.1 拆分后新增 ✓）：引擎不认应用消息面 ⇒⇒
    // 结构化载荷经端口出 ✓、类别字符串由装配方收窄到词表 ✓（fire-and-forget ✓）。
    reportFailure: (input) => {
      void reportToChannel(input as FailureInput);
    },
  });
}

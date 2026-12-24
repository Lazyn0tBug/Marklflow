import {
  installEnginePorts,
  type DomElement,
  type DomHost,
  type EnginePorts,
} from '@marklflow/engine/ports';
import DOMPurify from 'dompurify';
import {createRenderNonce, sha256Hex} from './crypto';
import {getHostDiagramAdapters} from './diagrams';
import {reportFailure as reportToChannel, type FailureInput} from './failures';
import {loadMathJaxRuntime} from './web/mathJaxRuntime';
import {sharedDom} from './web/sharedDom';

/**
 * **共享引擎端口装配（Web 浏览器与 Tauri WebView 共用）** ✓。
 *
 * **模型**：引擎只认 `EnginePorts` 契约 ✓，不感知自己跑在纯浏览器还是桌面原生 WebView 中 ✓ ⇒⇒
 * 宿主 DOM 解析/净化、共享 DOM 调度器、MathJax 惰性装载、SHA-256、失败通道在此统一装配 ✓；
 * 特定宿主（Web / 原生 / 测试）可经 `overrides` 覆盖任意子端口，不再各抄一套装配代码 ✓。
 */
export function createSharedDomHost(): DomHost {
  return {
    createPurifier() {
      return DOMPurify(window);
    },
    parseHtml(html) {
      const root = document.createElement('template');
      root.innerHTML = html;
      const wrap = (element: Element): DomElement => ({
        hasAttribute: element.hasAttribute.bind(element),
        getAttribute: element.getAttribute.bind(element),
        setAttribute: element.setAttribute.bind(element),
        removeAttribute: element.removeAttribute.bind(element),
        get innerHTML() {
          return element.innerHTML;
        },
        set innerHTML(value: string) {
          element.innerHTML = value;
        },
        get parentElement() {
          return element.parentElement ? wrap(element.parentElement) : null;
        },
        closest(selector: string) {
          const matched = element.closest(selector);
          return matched ? wrap(matched) : null;
        },
        querySelectorAll(selector: string) {
          return [...element.querySelectorAll(selector)].map(wrap);
        },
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
  };
}

/** **造共享引擎端口表** ✓：Web 与原生共用同一套默认实现，支持按宿主覆写单项端口 ✓。 */
export function createSharedEnginePorts(overrides: Partial<EnginePorts> = {}): EnginePorts {
  return {
    sha256Hex,
    createRenderNonce,
    selfOrigin: () => location.origin,
    remoteFetch: () => fetch,
    dom: createSharedDomHost(),
    scheduler: sharedDom,
    ensureMathJax: () => loadMathJaxRuntime(),
    reportFailure: (input) => {
      void reportToChannel(input as FailureInput);
    },
    diagramAdapters: () => getHostDiagramAdapters(),
    ...overrides,
  };
}

/** **装配共享引擎端口** ✓（幂等，后装覆盖先装 ✓）。 */
export function installSharedEnginePorts(overrides: Partial<EnginePorts> = {}): void {
  installEnginePorts(createSharedEnginePorts(overrides));
}

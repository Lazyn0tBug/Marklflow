import type {DomScheduling} from './domScheduling';
import {enginePorts} from '../export/enginePorts';
import {
  DARK_DIAGRAM_CANVAS_BG,
  DEFAULT_DIAGRAM_THEME,
  diagramThemeToMermaidVariables,
  normalizeDiagramTheme,
  resolveDiagramPalette,
  type DiagramThemeId,
} from '../model/diagramThemes';
import {adaptDarkDiagramSvgContrast} from './diagramContrast';
import {escapeHtml, sanitizeDocumentHtml} from './htmlPolicy';

type MermaidApi = (typeof import('mermaid'))['default'];
let mermaidModulePromise: Promise<MermaidApi> | undefined;

async function loadMermaid(): Promise<MermaidApi> {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid').then((mod) => mod.default);
  }
  return mermaidModulePromise;
}

let nextId = 0;

function resolveDiagramThemeArg(theme: DiagramThemeId | boolean | undefined): DiagramThemeId {
  if (typeof theme === 'boolean') return theme ? 'dark' : DEFAULT_DIAGRAM_THEME;
  return normalizeDiagramTheme(theme);
}

function initMermaid(mermaid: MermaidApi, theme: DiagramThemeId = DEFAULT_DIAGRAM_THEME) {
  const themeVariables = diagramThemeToMermaidVariables(theme);
  mermaid.initialize({
    startOnLoad: false,
    theme,
    ...(themeVariables ? {themeVariables} : {}),
    securityLevel: 'strict',
    htmlLabels: false,
    flowchart: {htmlLabels: false},
    fontFamily: 'system-ui',
  });
}
export function renderMermaidDiagram(
  code: string,
  theme: DiagramThemeId | boolean = DEFAULT_DIAGRAM_THEME,
  options: DomScheduling = {},
): Promise<string> {
  const resolvedTheme = resolveDiagramThemeArg(theme);
  const palette = resolveDiagramPalette(resolvedTheme);
  return enginePorts().scheduler.step(
    options.priority ?? 'foreground',
    'engine',
    options.signal ?? new AbortController().signal,
    async ({resources, signal}) => {
      const mermaid = await loadMermaid();
      if (signal.aborted) throw new Error('Mermaid 渲染已取消');
      resources.register('mermaid-config', 'host', 0, () => {
        initMermaid(mermaid, DEFAULT_DIAGRAM_THEME);
      });
      initMermaid(mermaid, resolvedTheme);
      // Inline computed SVG presentation before removing generated style rules.
      // 显式隔离离屏宿主的 color/background，防止工作台深浅主题污染 Mermaid SVG 的 currentColor。
      const host = document.createElement('div');
      const hostBg = resolvedTheme === 'dark' ? DARK_DIAGRAM_CANVAS_BG : '#ffffff';
      host.style.cssText = `position:fixed;left:-20000px;top:0;width:900px;visibility:hidden;color:${palette.nodeInk};background:${hostBg}`;
      host.dataset.mermaidHost = 'true';
      resources.register('mermaid-host', 'host', 0, () => {
        host.remove();
      });
      document.body.append(host);
      const {svg} = await mermaid.render('mf_mermaid_' + ++nextId, code.trim(), host);
      if (signal.aborted) throw new Error('Mermaid 渲染已取消');
      host.innerHTML = svg;
      const root = host.firstElementChild;
      if (
        host.children.length !== 1 ||
        root?.localName !== 'svg' ||
        root.namespaceURI !== 'http://www.w3.org/2000/svg'
      )
        throw new Error('Mermaid SVG 输出结构无效');
      if (host.querySelector('foreignObject'))
        throw new Error('Unsupported HTML labels in generated SVG');
      const hasEmbeddedStyle = host.querySelector('svg style') !== null;
      for (const el of host.querySelectorAll('svg *')) {
        if (el.tagName.toLowerCase() === 'style') continue;
        const style = getComputedStyle(el);
        const canOverrideAttr = hasEmbeddedStyle || el.hasAttribute('style');
        for (const property of [
          'fill',
          'stroke',
          'stroke-width',
          'font-family',
          'font-size',
          'font-weight',
          'text-anchor',
          'dominant-baseline',
          'opacity',
          'stroke-dasharray',
        ]) {
          if (!canOverrideAttr && el.hasAttribute(property)) continue;
          const v = style.getPropertyValue(property);
          if (v && !v.includes('url(')) el.setAttribute(property, v);
        }
      }
      if (resolvedTheme === 'dark') {
        adaptDarkDiagramSvgContrast(root, palette);
      }
      return sanitizeDocumentHtml(host.innerHTML);
    },
  );
}
export function mermaidError(code: string, error: unknown): string {
  return (
    '<pre class="mf-diagnostic">' +
    escapeHtml('Mermaid 无法渲染：' + String(error) + '\n' + code) +
    '</pre>'
  );
}

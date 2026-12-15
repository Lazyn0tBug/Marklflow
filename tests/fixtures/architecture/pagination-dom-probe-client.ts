import {installWebEnginePorts} from '@/src/platform/web/enginePorts';
// 探针页也是宿主 ✓：与应用启动同一套端口装配（引擎不知道宿主 ✓）。
installWebEnginePorts();
import {
  paginateDocument,
  type PaginatedDocument,
} from '@marklflow/engine/src/render/documentPaginator';
import {sharedDom} from '@/src/platform/web/sharedDom';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';
const output = document.querySelector('[data-state]'),
  fence = String.fromCharCode(96).repeat(3);
const pixel =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1S8AAAAASUVORK5CYII=';
const markdown = [
  '# A4 中文 🧪',
  '',
  '公式 $\\frac{x^2+1}{\\sqrt{2}}$。',
  '',
  fence + 'mermaid',
  'graph LR',
  'A[START] --> B[END]',
  fence,
  '',
  fence + 'dot',
  'A -> B',
  fence,
  '',
  '![pixel](' + pixel + ')',
  '',
  '| 行 | 内容 |',
  '| --- | --- |',
  ...Array.from({length: 50}, (_, i) => '| ' + i + ' | TABLE_' + i + ' 中文内容 |'),
  '',
  '---pagebreak---',
  '',
  fence + 'text',
  ...Array.from({length: 70}, (_, i) => 'CODE_' + i + ' code '.repeat(8)),
  fence,
  '',
  ...Array.from({length: 6}, (_, i) => '中文段落 ' + i + '，分页内容完整性。'.repeat(30)),
  '',
  '## 最后章节',
  '',
  'FINAL_A4_END',
].join('\n');
function inspect(result: PaginatedDocument) {
  const root = document.createElement('div');
  root.innerHTML = result.html;
  const pages = root.querySelectorAll('.pagedjs_page'),
    mapped = [...root.querySelectorAll('[data-line]')].map((el) =>
      Number(el.getAttribute('data-line')),
    );
  return {
    total: result.total,
    pageElements: pages.length,
    text: root.textContent,
    math: root.querySelectorAll('math').length,
    svg: root.querySelectorAll('svg').length,
    images: root.querySelectorAll('img').length,
    mapped: mapped.length,
    validMap:
      mapped.length > 0 &&
      mapped.every(
        (line) => Number.isSafeInteger(line) && line > 0 && line <= markdown.split('\n').length,
      ),
    lastMapped: mapped.includes(markdown.split('\n').length),
    css: result.css.includes('.pagedjs_page'),
    cssBytes: new TextEncoder().encode(result.css).length,
  };
}
void (async () => {
  let observer: MutationObserver | undefined;
  try {
    const baselineStyles = document.querySelectorAll('head style').length;
    const doc = createNewDocument('paged-probe');
    doc.markdown = markdown;
    const firstWork = paginateDocument(doc);
    doc.markdown = '# MUTATED_AFTER_START';
    const first = await firstWork;
    const abort = new AbortController();
    observer = new MutationObserver(() => {
      if (document.querySelector('body > .mf-pagination .pagedjs_page')) {
        observer?.disconnect();
        abort.abort();
      }
    });
    observer.observe(document.body, {childList: true, subtree: true});
    doc.markdown = markdown;
    let cancelled = '';
    try {
      await paginateDocument(doc, abort.signal);
    } catch (error) {
      cancelled = String(error);
    }
    observer.disconnect();
    const recovered = await paginateDocument(doc, undefined, {priority: 'export'});
    await Promise.resolve();
    const styleCount = document.querySelectorAll('head style').length;
    const display = document.createElement('div'),
      style = document.createElement('style');
    style.textContent = recovered.css;
    document.head.append(style);
    display.innerHTML = recovered.html;
    document.body.append(display);
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const page = display.querySelector('.pagedjs_page'),
      rect = page?.getBoundingClientRect();
    const dimensions = rect ? {width: rect.width, height: rect.height} : undefined;
    if (!output) throw new Error('No report');
    output.textContent = JSON.stringify({
      first: inspect(first),
      recovered: inspect(recovered),
      cancelled,
      wasCancelled: abort.signal.aborted,
      baselineStyles,
      styleCount,
      hosts: document.querySelectorAll('body > .mf-pagination').length,
      dom: sharedDom.snapshot(),
      dimensions,
      secure: isSecureContext,
    });
    output.setAttribute('data-state', 'ready');
  } catch (error) {
    if (output) {
      output.textContent = String(error);
      output.setAttribute('data-state', 'error');
    }
  } finally {
    observer?.disconnect();
  }
})();

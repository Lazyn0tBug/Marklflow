import {installWebEnginePorts} from '@/src/platform/web/enginePorts';
// 探针页也是宿主 ✓：与应用启动同一套端口装配（引擎不知道宿主 ✓）。
installWebEnginePorts();
import {prepareExportContent} from '@marklflow/engine/src/export/exportContent';
import {ResourceSet} from '@marklflow/engine/src/export/resourceSet';
import {bytesFromBase64} from '@marklflow/engine/src/export/documentAssets';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';
import {apiObject, apiPromise} from '@marklflow/engine/src/render/externalApi';
import mathMd from '../engine-corpus/math.md?raw';
import diagramsMd from '../engine-corpus/code-and-diagrams.md?raw';
import authorHtmlMd from '../engine-corpus/author-html.md?raw';

/**
 * **引擎语料的真宿主导出探针** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) R4 验收 ⑥ ✓）：
 * math / code-and-diagrams / author-html 三样本在 jsdom 供不动（MathJax 接口 ✓、SVG 测宽 ✓、
 * 字形自 containment 断言 ✓——能力×端口矩阵实测 ✓）⇒⇒ 它们的导出对拍归**真浏览器宿主** ✓
 * ⇒⇒ 金样与单测面**同一份**（`tests/fixtures/engine-corpus/*.expected-export.html` ✓、同一归一化 ✓）。
 */
const SAMPLES = [
  ['math.md', mathMd],
  ['code-and-diagrams.md', diagramsMd],
  ['author-html.md', authorHtmlMd],
] as const;
/** **与单测面同一条归一化** ✓：nonce 不属于契约 ⇒⇒ 换固定记号再比对 ✓。 */
const normalize = (html: string) =>
  html.replaceAll(/data-mf-origin="[^"]*"/g, 'data-mf-origin="«nonce»"');

const output = document.querySelector('[data-state]')!;
void (async () => {
  try {
    // **先等 MathJax 就绪** ✓：渲染的导出档声明了这个宿主要求（§3.1 矩阵 ✓）。
    const engine = apiObject(window.MathJax, 'MathJax'),
      startup = apiObject(engine.startup, 'startup');
    await apiPromise(startup.promise, 'startup');
    // **确定性本地读取器** ✓：样本里的相对引用（`pic.png`）在导出档必须被组织掉（pending 即拒 ✓，
    // M6-3 ✓）⇒⇒ 探针对任何相对引用都喂**同一张 1×1 PNG** ⇒⇒ 资产组织全链路进金样、sha 确定 ✓
    // （渲染金样不受影响——渲染不组织本地资源 ✓）。
    const corpusPng = bytesFromBase64(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1S8AAAAASUVORK5CYII=',
    );
    const localReader = async () => ({bytes: corpusPng});
    const results: Record<string, string> = {};
    for (const [name, markdown] of SAMPLES) {
      const doc = createNewDocument(name);
      doc.markdown = markdown;
      const artifact = await prepareExportContent(doc, {
        mathMode: 'mathml',
        assets: new ResourceSet(localReader),
      });
      results[name] = normalize(artifact.html);
    }
    (window as unknown as {__mfCorpus: Record<string, string>}).__mfCorpus = results;
    output.setAttribute('data-state', 'ready');
  } catch (error) {
    output.textContent = String(error);
    output.setAttribute('data-state', 'error');
  }
})();

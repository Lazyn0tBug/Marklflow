import {installWebEnginePorts} from '@/src/platform/web/enginePorts';
// 探针页也是宿主 ✓：与应用启动同一套端口装配（引擎不知道宿主 ✓）。
installWebEnginePorts();
import JSZip from 'jszip';
import {exportDocumentToDocx} from '@marklflow/engine/src/export/docxExporter';
import {inspectDocx} from '@marklflow/engine/src/export/outputCapabilities';
import {prepareExportContent} from '@marklflow/engine/src/export/exportContent';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';
import corpus from '../export-source/docx-corpus.json';

/**
 * **DOCX 生成层的探针** ✓ ⇒⇒ 在**真浏览器**里量真实现 ✓ ⇒⇒⇒④
 *
 * **量什么** ⇒⇒ OOXML 包的结构 ✓ ⇒⇒ 条目名与顺序 ✓ ⇒⇒ 正文文本 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ 公式降级成图片时 `word/media/` 下有没有图 ✓ ⇒⇒⇒④
 *
 * **样本** ⇒⇒ `tests/fixtures/export-source/docx-corpus.json` ✓ ⇒⇒
 * ⇒⇒⇒④ 与流程用例**同一份** ⇒⇒⇒④（`INV-TEST-3` ✓）⇒⇒⇒④
 *
 * **出处**：`docs/design/flow-decomposition-and-localization-2026-12-13.md` §6（U6a ✓）⇒⇒⇒④
 */

const output = document.querySelector('[data-state]');

void (async () => {
  try {
    const doc = createNewDocument('DOCX 复核');
    doc.markdown = corpus.markdown;
    const artifact = await prepareExportContent(doc, {mathMode: 'svg', allowRemoteAssets: false});
    // **降级判定层** ⇒⇒ 哪些内容会被降级 ⇒⇒ 那是上层的事 ✓ ⇒⇒⇒④
    const issues = inspectDocx(artifact);
    // **生成层** ⇒⇒ 真实现 ⇒⇒ 真浏览器 ✓ ⇒⇒⇒④
    const blob = await exportDocumentToDocx(artifact, {allowSourceFallback: true});
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files);
    const documentXml = await zip.file('word/document.xml')?.async('string');
    const media = names.filter((name) => name.startsWith('word/media/'));
    const report: Record<string, unknown> = {
      bytes: bytes.length,
      isZipHeader: bytes[0] === 0x50 && bytes[1] === 0x4b,
      entries: names,
      firstEntry: names[0] ?? '',
      hasContentTypes: names.includes('[Content_Types].xml'),
      hasDocumentXml: names.includes('word/document.xml'),
      documentXmlLength: documentXml?.length ?? 0,
      documentXmlText: documentXml ?? '',
      media,
      issues: issues.map((issue) => ({
        nodeId: issue.nodeId,
        adaptation: issue.adaptation,
        message: issue.message,
      })),
    };
    if (output) {
      output.textContent = JSON.stringify(report);
      output.setAttribute('data-state', 'ready');
    }
  } catch (error) {
    if (output) {
      output.textContent = String(error);
      output.setAttribute('data-state', 'error');
    }
  }
})();

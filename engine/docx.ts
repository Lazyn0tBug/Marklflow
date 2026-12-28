/**
 * **`@marklflow/engine/docx` 子路径** ✓ ⇒⇒ `docx` 库只在导出 Word 时进包 ✓。
 *
 * **为什么从 barrel 摘出去** ✓：barrel 是应用启动的静态可达面 ✓ ⇒⇒ 它再导出任何
 * 携带 `docx` 的模块（docxExporter / mathmlToOoml / outputCapabilities ✓）⇒⇒
 * `vendor-docx` 就跟着 modulepreload 进首屏（实测 243KB raw / 70KB gz ✓）⇒⇒⇒④
 * ⇒⇒ 消费方只应从本子路径拿这几件 ✓（`groupDocxIssues` 与诊断形状不携带 docx ✓ ⇒⇒
 * 仍住 barrel 与 `./model` ✓）。
 */
export {exportDocumentToDocx, resolveDocxTypographyFonts} from './src/export/docxExporter';
export {planDocxFormula, docxFormulaSource} from './src/export/mathmlToOoml';
export {inspectDocx} from './src/export/outputCapabilities';

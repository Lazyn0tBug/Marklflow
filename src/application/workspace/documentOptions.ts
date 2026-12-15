import type {DocumentRecord} from '@marklflow/engine/src/model/document';
import type {PaperSize} from '@marklflow/engine/src/model/paperSizes';

/**
 * **文档那几个选项的操作** ✓ ⇒⇒ **纯的** ⇒⇒⇒④
 *
 * **模型** ⇒⇒ 一份文档 ＋ 一个新值 ⇒⇒ 新的一份文档 ⇒⇒⇒④
 * ⇒⇒ **它不改任何东西** ⇒⇒ 给出新的一份 ⇒⇒⇒④
 *
 * **为什么是纯的** ⇒⇒ 规则在应用层 ⇒⇒ App 只发操作、不自己拼 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 拼文档的那几行写在界面层 ⇒⇒ 就有两份拼法** ⇒⇒⇒④
 *
 * **修订号跟着走** ⇒⇒ 改的是内容身份 ⇒⇒ 修订要往前 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../../../docs/design/workbench-model-2026-12-06.md) §10.3 ⇒⇒⇒④
 */

/** **公式模式** ✓ ⇒⇒ 改的是文档的选项 ⇒⇒⇒④ */
export function withMathMode(doc: DocumentRecord, mode: 'mathml' | 'svg'): DocumentRecord {
  // **没变就是没变** ⇒⇒ 给出同一份 ⇒⇒⇒④
  if (doc.options.mathMode === mode) return doc;
  return {...doc, revision: doc.revision + 1, options: {...doc.options, mathMode: mode}};
}

/** **纸张尺寸** ✓ ⇒⇒ 改的是文档的主题 ⇒⇒⇒④（设计 §7 ✓） */
export function withPaperSize(doc: DocumentRecord, size: PaperSize): DocumentRecord {
  if (doc.theme.paperSize === size) return doc;
  return {...doc, revision: doc.revision + 1, theme: {...doc.theme, paperSize: size}};
}

/**
 * **图片质量** ✓ ⇒⇒ 改的是文档的选项 ⇒⇒⇒④
 *
 * **夹在 0..100** ✓ ⇒⇒ 界面给什么都要夹 ⇒⇒⇒④
 */
export function withImageQuality(doc: DocumentRecord, quality: number): DocumentRecord {
  const clamped = Math.max(0, Math.min(100, Math.trunc(quality)));
  if (doc.options.imageQuality === clamped) return doc;
  return {...doc, revision: doc.revision + 1, options: {...doc.options, imageQuality: clamped}};
}

import {describe, expect, it} from 'vitest';
import {
  withImageQuality,
  withMathMode,
  withPaperSize,
} from '../../src/application/workspace/documentOptions';
import {createNewDocument} from '@marklflow/engine/src/storage/storage';

/**
 * **文档那几个选项的操作** ✓ ⇒⇒ 纯的 ⇒⇒⇒④
 *
 * **配套** ⇒⇒ [工作台模型](../../docs/design/workbench-model-2026-12-06.md) §10.3 ⇒⇒⇒④
 *
 * **判别力** ⇒⇒ 规则在应用层 ⇒⇒ 界面层不自己拼 ⇒⇒⇒④
 */
describe('文档那几个选项的操作', () => {
  const doc = createNewDocument('报告');

  it('公式模式：改的是选项，修订往前', () => {
    const next = withMathMode(doc, 'svg');
    expect(next.options.mathMode).toBe('svg');
    expect(next.revision).toBe(doc.revision + 1);
    // **原来那一份不动** ⇒⇒ 纯的 ⇒⇒⇒④
    expect(doc.options.mathMode).toBe('mathml');
  });

  it('公式模式：没变就是同一份', () => {
    expect(withMathMode(doc, doc.options.mathMode)).toBe(doc);
  });

  it('纸张尺寸：改的是主题', () => {
    const next = withPaperSize(doc, 'B5');
    expect(next.theme.paperSize).toBe('B5');
    expect(next.revision).toBe(doc.revision + 1);
    expect(doc.theme.paperSize).toBe('A4');
    expect(withPaperSize(doc, doc.theme.paperSize)).toBe(doc);
  });

  it('INV-QUALITY-1 图片质量：夹在 0..100', () => {
    expect(withImageQuality(doc, 150).options.imageQuality).toBe(100);
    expect(withImageQuality(doc, -5).options.imageQuality).toBe(0);
    expect(withImageQuality(doc, 42.7).options.imageQuality).toBe(42);
    expect(withImageQuality(doc, doc.options.imageQuality)).toBe(doc);
  });
});

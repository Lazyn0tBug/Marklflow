import {describe, expect, it} from 'vitest';
import {createNewDocument, prepareExportContent, renderDocument} from '@marklflow/engine';

/**
 * **图片来源被拒：原位占位，不拒整档**（§2.1 导出与预览一致 ✓）：
 * 净化层剥掉无效 data URI 的 src ✓ ⇒⇒ 渲染把缺图变成**原位占位 + 诊断** ✓
 * ⇒⇒ 流式、分页、导出同一份 html ✓ ⇒⇒ **看到什么就导出什么** ✓
 * ⇒⇒ 伪资产的拒绝仍在组织与解码层 ✓（那是欺骗，这是缺失 ✓）⇒⇒④。
 */

const DOC_MARKDOWN = ['# 占位验收', '', '![x](data:image/png;base64...)', ''].join('\n');

describe('图片来源被拒：原位占位与所见即所得导出', () => {
  it('renderDocument 给原位占位与 error 诊断，且不抛出', async () => {
    const doc = createNewDocument('占位验收');
    const artifact = await renderDocument(DOC_MARKDOWN, doc.options.mathMode, undefined, {
      mermaidTheme: doc.theme.mermaidTheme,
    });
    // **原位占位** ✓：img 带着 alt 与类名 ✓（空 alt 的 img 会塌缩成不可见 ✓）。
    const img = /<img[^>]*mf-image-missing[^>]*>/.exec(artifact.html);
    expect(img).not.toBeNull();
    expect(img?.[0]).toContain('alt="图片来源被拒绝或缺失"');
    expect(img?.[0]).toContain('data-line="3"');
    // **诊断随行** ✓：error 级、指向源行 ✓；顶部横幅也在同一份 html ✓。
    expect(
      artifact.diagnostics.some(
        (d) => d.severity === 'error' && d.nodeId === '3' && d.message === '图片来源被拒绝或缺失',
      ),
    ).toBe(true);
    expect(artifact.html).toContain('mf-diagnostic');
  });

  it('prepareExportContent 冻结同一份占位（所见即所得）', async () => {
    const doc = {...createNewDocument('占位验收'), markdown: DOC_MARKDOWN};
    const artifact = await prepareExportContent(doc);
    expect(artifact.html).toContain('mf-image-missing');
    expect(artifact.html).toContain('alt="图片来源被拒绝或缺失"');
    // **伪资产的拒绝没被放松** ✓：真嵌入了坏字节的那一类仍由组织与解码层拒 ✓（另行验收 ✓）。
    expect(artifact.html).toContain('mf-diagnostic');
  });
});

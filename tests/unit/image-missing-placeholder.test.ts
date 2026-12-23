import {describe, expect, it} from 'vitest';
import {createNewDocument, prepareExportContent, renderDocument} from '@marklflow/engine';

/**
 * **图片来源被拒：诊断随数据走，html 保持纯文档**（2026-12-23 设计 ✓）：
 * 净化层剥掉无效 data URI 的 src ✓ ⇒⇒ 渲染交出**结构化诊断** ✓
 * ⇒⇒ 横幅与占位都**不进 html** ✓（聚合披露住状态台与消息区 ✓）
 * ⇒⇒ 流式、分页、导出同一份纯文档 html ✓ ⇒⇒④。
 */

const DOC_MARKDOWN = ['# 占位验收', '', '![x](data:image/png;base64...)', ''].join('\n');

describe('图片来源被拒：诊断随数据走，html 纯文档', () => {
  it('renderDocument 返回 error 诊断，且 html 不含横幅与占位', async () => {
    const doc = createNewDocument('占位验收');
    const artifact = await renderDocument(DOC_MARKDOWN, doc.options.mathMode, undefined, {
      mermaidTheme: doc.theme.mermaidTheme,
    });
    expect(
      artifact.diagnostics.some(
        (d) => d.severity === 'error' && d.nodeId === '3' && d.message === '图片来源被拒绝或缺失',
      ),
    ).toBe(true);
    expect(artifact.html).not.toContain('mf-diagnostic');
    expect(artifact.html).not.toContain('内容兼容性提示');
    // 文档体里那一个 img 原样保留（无 src ⇒⇒ 视口自然不可见 ✓，应用面负责披露 ✓）。
    expect(artifact.html).toContain('<img');
  });

  it('prepareExportContent 冻结同一份纯文档（不影响导出）', async () => {
    const doc = {...createNewDocument('占位验收'), markdown: DOC_MARKDOWN};
    const artifact = await prepareExportContent(doc);
    expect(artifact.html).not.toContain('mf-diagnostic');
    expect(artifact.html).not.toContain('内容兼容性提示');
    expect(artifact.html).toContain('<img');
  });
});

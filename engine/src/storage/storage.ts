import {documentSchema} from '../model/documentSchema';
/**
 * MarkFlow (墨流) 源载荷管理器（引擎纯编码层）
 * 遵循单文件 HTML 往返导入规范；IndexedDB 持久化编排在宿主侧（platform/web/documentStore ✓）
 */

import {
  DocumentRecord,
  DEFAULT_THEME,
  INITIAL_SAMPLE_MARKDOWN,
  IMAGE_QUALITY_DEFAULT,
} from '../model/document';

import {enginePorts} from '../export/enginePorts';

/**
 * 创建新空白或模板文档
 */
export function createNewDocument(title: string = '未命名技术文档'): DocumentRecord {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: 'doc_' + enginePorts().createRenderNonce(),
    revision: 1,
    markdown: `# ${title}\n\n在此开始撰写您的 Markdown 内容...\n`,
    meta: {
      title,
      author: 'MarkFlow Author',
      createdAt: now,
      updatedAt: now,
    },
    theme: {...DEFAULT_THEME, margins: {...DEFAULT_THEME.margins}},
    options: {
      syntaxProfile: 'commonmark-gfm-v1',
      mathMode: 'mathml',
      imageQuality: IMAGE_QUALITY_DEFAULT,
    },
  };
}

export function createInitialDocument(): DocumentRecord {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: 'doc_quantum_report_001',
    revision: 1,
    markdown: INITIAL_SAMPLE_MARKDOWN,
    meta: {
      title: '量子退相干与量子计算系统工程报告',
      author: 'MarkFlow 架构组',
      createdAt: now,
      updatedAt: now,
      tags: ['物理', '量子计算', '系统工程'],
    },
    theme: {...DEFAULT_THEME, margins: {...DEFAULT_THEME.margins}},
    options: {
      syntaxProfile: 'commonmark-gfm-v1',
      mathMode: 'mathml',
      imageQuality: IMAGE_QUALITY_DEFAULT,
    },
  };
}

/**
 * 封装单文件 HTML 中的非执行 Base64 JSON 源载荷
 */
export function encodeSourcePayload(doc: DocumentRecord): string {
  const jsonStr = JSON.stringify(doc);
  // 使用 encodeURIComponent 配合 btoa 支持 UTF-8 中文
  return btoa(encodeURIComponent(jsonStr));
}

/**
 * 从 HTML 字符串中解出源载荷
 */
export function extractPayloadFromHtml(htmlContent: string): DocumentRecord | null {
  try {
    if (htmlContent.length > 50 * 1024 * 1024) return null;
    // **HTML 解析经宿主端口** ✓（R2 同款 ✓）：引擎不点名 `document` ✓——模板语义在装配方 ✓。
    const root = enginePorts().dom.parseHtml(htmlContent);
    const payloads = [...root.querySelectorAll('script[id="markflow-source-payload"]')];
    const payload = payloads[0];
    if (payloads.length !== 1 || !payload) return null;
    if (payload.hasAttribute('type') && payload.getAttribute('type') !== 'application/json')
      return null;
    const base64Data = payload.textContent?.trim();
    if (!base64Data) return null;
    const jsonStr = decodeURIComponent(atob(base64Data));
    const result = documentSchema.safeParse(JSON.parse(jsonStr));
    if (!result.success) return null;
    const parsed = result.data;

    if (parsed && parsed.schemaVersion === 1 && typeof parsed.markdown === 'string') {
      return {
        ...parsed,
        id: parsed.id,
        meta: {
          ...parsed.meta,
          updatedAt: new Date().toISOString(),
        },
      };
    }
  } catch (err) {
    // **不直连 console、不直认应用 failures** ✓ ⇒⇒ 经引擎端口上报 ✓ ⇒⇒ 装配方接到宿主通道 ✓
    // ⇒⇒ 日志里有一条带类别的记录 ✓ ⇒⇒ 类别是"导入被拒" ✓。
    enginePorts().reportFailure({
      category: 'import-rejected',
      detail: 'Failed to parse embedded MarkFlow payload',
      cause: err,
    });
  }
  return null;
}

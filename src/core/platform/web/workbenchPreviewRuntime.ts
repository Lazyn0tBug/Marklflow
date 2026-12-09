import {MarkdownWorkerRuntime} from './markdownWorkerRuntime';
import {RenderConfigVersion} from '../../../application/tasks/previewIdentity';
import {MemoryPreviewCache} from '../../../application/previewCache/memoryPreviewCache';
import type {DocumentSessions} from '../../../application/sessions/documentSessions';
import type {DocumentRecord} from '../../model/document';
import {validateMarkdownWorkerArtifact} from '../../../application/workspace/markdownPreviewValidation';
import {
  renderedPreviewSchema,
  validateRenderedPreview,
  type RenderedPreview,
} from '../../../application/workspace/renderedPreview';
import {renderDocument, assertArtifact} from '../../render/documentRenderer';
import {paginateDocument} from '../../render/documentPaginator';
import {applyDocumentAssets} from '../../export/documentAssets';
import type {PreviewCacheKey} from '../../../application/tasks/previewIdentity';
export interface PreviewView {
  documentId: string;
  kind: PreviewCacheKey['previewKind'];
  state: 'pending' | 'ready' | 'error';
  referenceId?: string;
  /**
   * **这份产物依据的是哪份 md** ✓ ⇒⇒ 内容身份 ✓ ⇒⇒ ⇒④
   *
   * **为什么要有它** ✓ ⇒⇒ 显示侧要判"两侧是不是同一份内容" ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒④ 光看 `state` 不够 ⇒⇒ 编辑之后产物切换之前还有一帧 ✓ ⇒⇒ ⇒④
   * ⇒⇒ ⇒④ 这个值说的就是**屏幕上这份**依据的 md ✓ ⇒⇒ ⇒④
   */
  mdHash?: string;
  rendered?: RenderedPreview;
  error?: string;
}
/**
 * **界面上那一份预览视图** ✓ ⇒⇒ **派生** ⇒⇒ ⇒④
 *
 * **为什么是派生** ⇒⇒ 视图的主人是运行时 ⇒⇒ 外面只照着它渲染 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 运行时不在 ⇒⇒ 那是"预览引擎起不来" ⇒⇒ 那不是视图里的错误** ⇒⇒ ⇒④（文档状态 D-e ✓）
 *
 * **参数** ✓ ⇒⇒ 运行时的那份视图、要看哪一份文档与哪一档、引擎起不来的那句话 ⇒⇒ ⇒④
 */
export function derivePreviewView(
  view: PreviewView,
  target: {readonly documentId: string; readonly kind: PreviewView['kind']},
  unavailable?: string | undefined,
): PreviewView {
  // **引擎起不来 ⇒⇒ 说清它起不来** ⇒⇒ ⇒④
  if (unavailable !== undefined)
    return {documentId: target.documentId, kind: target.kind, state: 'error', error: unavailable};
  // **不是眼下这一份 ⇒⇒ 那是"还没轮到"** ⇒⇒ ⇒④
  if (view.documentId !== target.documentId || view.kind !== target.kind)
    return {documentId: target.documentId, kind: target.kind, state: 'pending'};
  return view;
}

/** Production composition: two compute roles, one DOM entry, one complete-artifact cache. */
export class WorkbenchPreviewRuntime {
  readonly cache = new MemoryPreviewCache();
  readonly worker: MarkdownWorkerRuntime;
  private configs = new Map<string, RenderConfigVersion>();
  private listeners = new Set<() => void>();
  private taskId: string | undefined;
  private disposed = false;
  view: PreviewView = {documentId: '', kind: 'preview.flow', state: 'pending'};
  constructor(sessions: DocumentSessions) {
    const version = (doc: DocumentRecord) => {
      const config = {
        renderer: 1,
        theme: doc.theme,
        options: doc.options,
        assets: doc.assets ?? [],
      };
      let value = this.configs.get(doc.id);
      if (!value) {
        value = new RenderConfigVersion(config);
        this.configs.set(doc.id, value);
      }
      return value.update(config);
    };
    this.worker = new MarkdownWorkerRuntime(
      sessions,
      {
        now: () => performance.now(),
        schedule: (ms, callback) => {
          const timer = setTimeout(callback, ms);
          return () => clearTimeout(timer);
        },
      },
      version,
      this.cache,
      {
        validateArtifact: validateRenderedPreview,
        changed: () => this.refresh(),
        prepareDom: async (claim, artifact, signal) => {
          validateMarkdownWorkerArtifact(claim.work.submission, artifact);
          const parse: unknown = JSON.parse(artifact.content),
            doc = claim.work.submission.document,
            kind = claim.work.submission.cacheKey.previewKind;
          const result =
            kind === 'preview.a4'
              ? await paginateDocument(doc, signal, {priority: claim.role})
              : await renderDocument(doc.markdown, doc.options.mathMode, signal, {
                  priority: claim.role,
                });
          if ('diagnostics' in result) assertArtifact(result);
          const rendered = renderedPreviewSchema.parse({
            schemaVersion: 1,
            kind,
            html:
              kind === 'preview.flow' ? applyDocumentAssets(result.html, doc.assets) : result.html,
            css: 'css' in result ? result.css : '',
            total: 'total' in result ? result.total : 0,
            parse,
          });
          return {...artifact, content: JSON.stringify(rendered)};
        },
      },
    );
  }
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private refresh(): void {
    if (this.disposed) return;
    const reference = this.worker.coordinator.currentPreviewReference();
    if (
      reference &&
      reference.key.documentId === this.view.documentId &&
      reference.key.previewKind === this.view.kind
    ) {
      if (this.view.referenceId === reference.id && this.view.state === 'ready') return;
      const cached = this.cache.resolve(reference);
      if (!cached) return;
      this.view = {
        documentId: this.view.documentId,
        kind: this.view.kind,
        state: 'ready',
        referenceId: reference.id,
        mdHash: reference.key.mdHash,
        rendered: renderedPreviewSchema.parse(JSON.parse(cached.artifact.content)),
      };
    } else {
      const status = this.taskId
        ? this.worker.coordinator.scheduler.status(this.taskId)
        : undefined;
      if (status?.state !== 'failed') return;
      this.view = {
        documentId: this.view.documentId,
        kind: this.view.kind,
        state: 'error',
        error: status.reason ?? '预览生成失败',
      };
    }
    for (const listener of this.listeners) listener();
  }
  activate(documentId: string, kind: PreviewCacheKey['previewKind']): void {
    const priorTaskId = this.taskId;
    /*
     * **同一份文档的同一档 ⇒ ⇒ 保留上次可展示画面** ✓ ⇒ ⇒ ⇒④
     *
     * **不保留会怎样** ✓ ⇒ ⇒ 预览每改一次就空一次 ✓ ⇒ ⇒ 用户看到的是留白 ✓ ⇒ ⇒ ⇒④
     * ⇒ ⇒ 而设计写着「同一文档等待时保留上次可展示画面」✓ ⇒ ⇒（预览重渲染优化 §2 V1 ✓）⇒ ⇒ ⇒④
     * **换文档或换档不保留** ✓ ⇒ ⇒ 那是另一份内容 ✓ ⇒ ⇒ 留着就是错的 ✓ ⇒ ⇒ ⇒④
     */
    const same = this.view.documentId === documentId && this.view.kind === kind;
    this.view = {
      documentId,
      kind,
      state: 'pending',
      ...(same && this.view.rendered
        ? {
            rendered: this.view.rendered,
            referenceId: this.view.referenceId,
            // **这份产物依据的 md 一起留着** ✓ ⇒⇒ 屏幕上是旧的 ✓ ⇒⇒ 它的 md 也是旧的 ✓ ⇒⇒ ⇒④
            mdHash: this.view.mdHash,
          }
        : {}),
    };
    this.taskId = undefined;
    try {
      const result = this.worker.activate(documentId, kind);
      if (result.unchanged) this.taskId = priorTaskId;
      if (result.foreground?.status === 'accepted') this.taskId = result.foreground.taskId;
      if (result.foreground && result.foreground.status !== 'accepted') {
        this.view = {
          documentId,
          kind,
          state: 'error',
          error: '预览任务暂不可用：' + result.foreground.status,
        };
      }
    } catch (error) {
      /**
       * **激活失败 ⇒⇒ 运行时自己报** ⇒⇒ ⇒④
       *
       * **为什么是它报** ⇒⇒ 这个视图是它的 ⇒⇒ ⇒④（文档状态 D-e ✓）
       * ⇒⇒ ⇒⇒ **⇒⇒ 外面那个写这个视图的人 ⇒⇒ 那是订阅有了写入点** ⇒⇒ ⇒④（`INV-WB-3` ✓）
       */
      this.view = {
        documentId,
        kind,
        state: 'error',
        error: '预览激活失败：' + String(error),
      };
      // **不接着结算** ⇒⇒ 结算会把这一条换成"就绪" ⇒⇒ 那就把刚报的那句抹掉了 ⇒⇒ ⇒④
      for (const listener of this.listeners) listener();
      return;
    }
    this.refresh();
    for (const listener of this.listeners) listener();
  }
  clear(): void {
    this.worker.coordinator.scheduler.cancelAll();
    this.worker.coordinator.releasePreviewReference();
    this.view = {documentId: '', kind: 'preview.flow', state: 'pending'};
    this.taskId = undefined;
  }
  forget(documentId: string): void {
    this.cache.invalidate(documentId);
    this.configs.delete(documentId);
  }
  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
    this.worker.dispose();
  }
}

import {MarkdownWorkerRuntime} from './markdownWorkerRuntime';
import {RenderConfigVersion} from '../../application/tasks/previewIdentity';
import {MemoryPreviewCache} from '../../application/previewCache/memoryPreviewCache';
import type {DocumentSessions} from '../../application/sessions/documentSessions';
import type {DocumentRecord} from '@marklflow/engine/model';

import {validateMarkdownWorkerArtifact} from '../../application/workspace/markdownPreviewValidation';
import {
  renderedPreviewSchema,
  validateRenderedPreview,
  type RenderedPreview,
} from '../../application/workspace/renderedPreview';
import {renderDocument, assertArtifact, paginateDocument, ResourceSet} from '@marklflow/engine';
import {reportEvent} from './capture';

import type {PreviewCacheKey} from '../../application/tasks/previewIdentity';
/** **按文档给会话资产集** ✓（§2 组织修订 ✓）：绑定在 ⇒⇒ 集合在 ✓；未绑定 ⇒⇒ 集合的读取端口为空 ⇒⇒ 相对引用记为待处理 ✓（M6-3 ✓）。 */
export type ResourceSetProvider = (documentId: string) => ResourceSet | undefined;
export interface PreviewView {
  documentId: string;
  kind: PreviewCacheKey['previewKind'];
  state: 'pending' | 'ready' | 'error';
  referenceId?: string;
  /**
   * **这份产物依据的是哪份 md** ✓ ⇒⇒ 内容身份 ✓ ⇒⇒⇒④
   *
   * **为什么要有它** ✓ ⇒⇒ 显示侧要判"两侧是不是同一份内容" ✓ ⇒⇒⇒④
   * ⇒⇒⇒④ 光看 `state` 不够 ⇒⇒ 编辑之后产物切换之前还有一帧 ✓ ⇒⇒⇒④
   * ⇒⇒⇒④ 这个值说的就是**屏幕上这份**依据的 md ✓ ⇒⇒⇒④
   */
  mdHash?: string;
  rendered?: RenderedPreview;
  error?: string;
  /**
   * **分页溢出页码** ✓（测量后由分页预览回报，运行时持有 ✓，工作台模型 §14.3 ✓）⇒⇒
   * App 不另设 `useState`，状态显示台与视图经既有外部存储订阅派生取用 ✓。
   */
  overflowPages?: readonly number[];
}
/**
 * **界面上那一份预览视图** ✓ ⇒⇒ **派生** ⇒⇒⇒④
 *
 * **为什么是派生** ⇒⇒ 视图的主人是运行时 ⇒⇒ 外面只照着它渲染 ⇒⇒⇒④
 * ⇒⇒ **⇒⇒ 运行时不在 ⇒⇒ 那是"预览引擎起不来" ⇒⇒ 那不是视图里的错误** ⇒⇒⇒④（文档状态 D-e ✓）
 *
 * **参数** ✓ ⇒⇒ 运行时的那份视图、要看哪一份文档与哪一档、引擎起不来的那句话 ⇒⇒⇒④
 */
export function derivePreviewView(
  view: PreviewView,
  target: {readonly documentId: string; readonly kind: PreviewView['kind']},
  unavailable?: string | undefined,
): PreviewView {
  // **引擎起不来 ⇒⇒ 说清它起不来** ⇒⇒⇒④
  if (unavailable !== undefined)
    return {documentId: target.documentId, kind: target.kind, state: 'error', error: unavailable};
  // **不是眼下这一份 ⇒⇒ 那是"还没轮到"** ⇒⇒⇒④
  if (view.documentId !== target.documentId || view.kind !== target.kind)
    return {documentId: target.documentId, kind: target.kind, state: 'pending'};
  return view;
}

/**
 * **预览运行时** ⇒⇒ 一个从第一帧就在的壳 ⇒⇒ 引擎（两个 worker）由它起停 ⇒⇒⇒④（工作台模型 §14.3）
 *
 * **为什么是壳** ⇒⇒ 原来构造即建 worker ⇒⇒ worker 要在清理时释放、要经得起 StrictMode 挂两次 ⇒⇒
 * 所以只能在挂载 effect 里 `new` ⇒⇒ 对象的**存在**跟着 worker 的生命周期走 ⇒⇒ App 只好把它放进 state 才订得上 ⇒⇒⇒④
 * ⇒⇒ 拆开之后 ⇒⇒ 壳（订阅、视图、缓存）从第一帧就在 ⇒⇒ 引擎 `start()`／`stop()` ⇒⇒ App 用 ref 持有它 ⇒⇒⇒④
 *
 * **有什么** ⇒⇒ 视图、订阅者、产物缓存、渲染配置版本 ⇒⇒ 跨起停都在 ⇒⇒ 引擎每次 `start()` 新建一代 ⇒⇒⇒④
 * ⇒⇒ 内层 `MarkdownWorkerRuntime` 停掉即不能复用（`dispose` 是终态）⇒⇒ 所以不复用、换新的 ⇒⇒⇒④
 *
 * **必须成立** ⇒⇒ 没在跑时 `activate`、`clear` 什么也不做、不抛错 ⇒⇒ 那句"引擎起不来"归 App（§13.7 ②，D-e）⇒⇒⇒④
 * ⇒⇒ 停掉的那一代晚到的结算不改视图 ⇒⇒ `refresh` 只读当前这一代 ⇒⇒ 不需要另记"第几代" ⇒⇒⇒④
 *
 * **不归它管** ⇒⇒ 什么时候起停（App 的挂载 effect）⇒⇒ 起不来怎么说（App 的 `previewUnavailable`）⇒⇒⇒④
 */
export class WorkbenchPreviewRuntime {
  readonly cache = new MemoryPreviewCache();
  private engine: MarkdownWorkerRuntime | undefined;
  private configs = new Map<string, RenderConfigVersion>();
  private listeners = new Set<() => void>();
  private taskId: string | undefined;
  /** **资源结论的上一次签名** ✓ ⇒⇒ 变了才记日志 ⇒⇒ 打字不打刷屏 ✓。 */
  private resourceSignatures = new Map<string, string>();
  /** **预览失败的上一次定位串（按文档×档键控 ✓）** ⇒⇒ 同一句不重记 ✓；成功即清 ⇒⇒ 再失败必再记 ✓（2026-12-16 复审 ✓）。 */
  private failureSignatures = new Map<string, string>();
  view: PreviewView = {documentId: '', kind: 'preview.flow', state: 'pending'};
  constructor(
    private readonly sessions: DocumentSessions,
    /** **资产集提供者** ✓（设计《本地资源支持》§2 ✓）：预览侧唯一的接入缝 ✓；运行时不自持读取与计数 ✓。 */
    private readonly resourceSets?: ResourceSetProvider,
  ) {}
  /** **当前这一代引擎** ⇒⇒ 没在跑时为空 ⇒⇒ 只给诊断与单测看 ⇒⇒ */
  get worker(): MarkdownWorkerRuntime | undefined {
    return this.engine;
  }
  /**
   * **资源结论签名与逐条上报** ✓（调用点在 prepareDom ✓）：每条失败引用一条
   * `引用:判由` 定位串 ✓；判由是引擎 14 稳定码或 `pending` ✓；从有到无记一条 `ok` ✓。
   * **引用截到 150** ✓ ⇒⇒ 连上判由也不越定位串的 200 上限 ⇒⇒ 判由不被长引用挤掉 ✓（2026-12-16 实单：编码形长引用把后缀切没了 ✓）。
   */
  private reportResourceStatus(documentId: string, latest: ResourceSet['latest']): void {
    if (!latest) return;
    const locator = (source: string, tail: string) => source.slice(0, 150) + ':' + tail;
    const pending = [...latest.pending].sort();
    const unavailable = latest.unavailable.map((item) => locator(item.source, item.reason)).sort();
    const signature = pending.join('|') + '#' + unavailable.join('|');
    if (signature === this.resourceSignatures.get(documentId)) return;
    this.resourceSignatures.set(documentId, signature);
    if (!pending.length && !unavailable.length) {
      void reportEvent({kind: 'resource_status', result: 'ok'});
      return;
    }
    for (const source of pending)
      void reportEvent({kind: 'resource_status', source: locator(source, 'pending')});
    for (const entry of unavailable) void reportEvent({kind: 'resource_status', source: entry});
  }
  /**
   * **预览失败进日志** ✓（2026-12-16 实单 ✓）：`page_error` + `preview-failed` 类别 ✓ ⇒⇒
   * 引擎错误串是应用自己的静态词表 ⇒⇒ 作定位串（截 150 ✓）⇒⇒ 下次看日志不用复述 toast ✓。
   * 按**文档×档**键控去重 ⇒⇒ 跨文档同句各记各的 ✓；成功清键 ⇒⇒ 同一句再犯必再记 ✓。
   */
  private reportPreviewFailure(
    documentId: string,
    kind: PreviewView['kind'],
    reason: string,
  ): void {
    const key = documentId + '#' + kind;
    const locator = reason.slice(0, 150);
    if (locator === this.failureSignatures.get(key)) return;
    this.failureSignatures.set(key, locator);
    void reportEvent({kind: 'page_error', errorCategory: 'preview-failed', source: locator});
  }
  get running(): boolean {
    return this.engine !== undefined;
  }
  /**
   * **起引擎** ⇒⇒ 已在跑就不动 ⇒⇒ 建 worker 失败就抛错、壳仍不在跑 ⇒⇒⇒④
   */
  start(): void {
    if (this.engine) return;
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
    this.engine = new MarkdownWorkerRuntime(
      this.sessions,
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
        // **晚到的结算无害** ⇒⇒ `refresh` 只读当前这一代的状态 ⇒⇒ 停掉的那一代来敲一下，也只是多读一次 ⇒⇒
        changed: () => this.refresh(),
        prepareDom: async (claim, artifact, signal) => {
          validateMarkdownWorkerArtifact(claim.work.submission, artifact);
          const parse: unknown = JSON.parse(artifact.content),
            doc = claim.work.submission.document,
            kind = claim.work.submission.cacheKey.previewKind;
          // **流式与 A4 都经资产集的 prepare** ✓（§2 组织修订 ✓）：运行时只消费产物 ✓，
          // 读取与缓存归集合 ✓ ⇒⇒ 不存在第二条预览路径 ✓。未绑定 ⇒⇒ 未命中 ⇒⇒ 相对引用记为待处理 ✓（M6-3 ✓）。
          const resources = this.resourceSets?.(doc.id);
          const result =
            kind === 'preview.a4'
              ? await paginateDocument(doc, signal, {priority: claim.role}, resources)
              : await renderDocument(doc.markdown, doc.options.mathMode, signal, {
                  priority: claim.role,
                });
          if ('diagnostics' in result) assertArtifact(result);
          const html =
            kind === 'preview.a4'
              ? result.html
              : // **预览自动抓外链** ✓（2026-12-16 增补 ✓）：http 引用进资产（A4 那边 `prepare(…, true)` 同策 ✓）。
                (
                  await (resources ?? new ResourceSet(undefined)).organize(result.html, {
                    docAssets: doc.assets ?? [],
                    remote: true,
                  })
                ).html;
          // **资源结论进日志** ✓（设计《本地资源支持》§9 ✓）：`latest` 两种形态都更新过
          // ⇒⇒ 每条失败引用记一条（`引用:判由` ✓）；签名变了才记 ⇒⇒ 编辑不打刷屏 ✓；
          // 从有到无记一条 `ok` ⇒⇒ "补授权后好了"在日志里也看得见 ✓。
          this.reportResourceStatus(doc.id, resources?.latest);
          const rendered = renderedPreviewSchema.parse({
            schemaVersion: 1,
            kind,
            html,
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
  /**
   * **回报分页溢出页码** ✓（工作台模型 §14.3 ✓）：
   * 仅在当前视图为分页且就绪时记录，清空随时放行；与现值逐项相等时不换引用、不通知订阅者 ✓。
   */
  reportOverflow(pages: readonly number[]): void {
    const normalized: readonly number[] =
      this.view.kind === 'preview.a4' && this.view.state === 'ready' ? pages : [];
    const current = this.view.overflowPages ?? [];
    if (
      current.length === normalized.length &&
      current.every((value, index) => value === normalized[index])
    )
      return;
    const next: PreviewView = {...this.view};
    if (normalized.length) next.overflowPages = [...normalized];
    else delete next.overflowPages;
    this.view = next;
    for (const listener of this.listeners) listener();
  }
  private refresh(): void {
    const engine = this.engine;
    if (!engine) return;
    const reference = engine.coordinator.currentPreviewReference();
    if (
      reference &&
      reference.key.documentId === this.view.documentId &&
      reference.key.previewKind === this.view.kind
    ) {
      if (this.view.referenceId === reference.id && this.view.state === 'ready') return;
      const cached = this.cache.resolve(reference);
      if (!cached) return;
      // **成功即清失败键** ✓ ⇒⇒ 同一句失败"再犯"必再记（2026-12-16 复审 ✓）。
      this.failureSignatures.delete(`${this.view.documentId}#${this.view.kind}`);
      this.view = {
        documentId: this.view.documentId,
        kind: this.view.kind,
        state: 'ready',
        referenceId: reference.id,
        mdHash: reference.key.mdHash,
        rendered: renderedPreviewSchema.parse(JSON.parse(cached.artifact.content)),
      };
    } else {
      const status = this.taskId ? engine.coordinator.scheduler.status(this.taskId) : undefined;
      if (status?.state !== 'failed') return;
      const reason = status.reason ?? '预览生成失败';
      const failed = {documentId: this.view.documentId, kind: this.view.kind};
      this.view = {
        documentId: failed.documentId,
        kind: failed.kind,
        state: 'error',
        error: reason,
      };
      this.reportPreviewFailure(failed.documentId, failed.kind, reason);
    }
    for (const listener of this.listeners) listener();
  }
  activate(documentId: string, kind: PreviewCacheKey['previewKind']): void {
    // **没在跑 ⇒⇒ 什么也不做** ⇒⇒ 那句"引擎起不来"归 App ⇒⇒ 这里写它就是往视图里写（D-e）⇒⇒
    const engine = this.engine;
    if (!engine) return;
    const priorTaskId = this.taskId;
    /*
     * **同一份文档的同一档 ⇒⇒ 保留上次可展示画面** ✓ ⇒⇒⇒④
     *
     * **不保留会怎样** ✓ ⇒⇒ 预览每改一次就空一次 ✓ ⇒⇒ 用户看到的是留白 ✓ ⇒⇒⇒④
     * ⇒⇒ 而设计写着「同一文档等待时保留上次可展示画面」✓ ⇒⇒（预览重渲染优化 §2 V1 ✓）⇒⇒⇒④
     * **换文档或换档不保留** ✓ ⇒⇒ 那是另一份内容 ✓ ⇒⇒ 留着就是错的 ✓ ⇒⇒⇒④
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
            // **这份产物依据的 md 一起留着** ✓ ⇒⇒ 屏幕上是旧的 ✓ ⇒⇒ 它的 md 也是旧的 ✓ ⇒⇒⇒④
            mdHash: this.view.mdHash,
          }
        : {}),
    };
    this.taskId = undefined;
    try {
      const result = engine.activate(documentId, kind);
      if (result.unchanged) this.taskId = priorTaskId;
      if (result.foreground?.status === 'accepted') this.taskId = result.foreground.taskId;
      if (result.foreground && result.foreground.status !== 'accepted') {
        const reason = '预览任务暂不可用：' + result.foreground.status;
        this.view = {
          documentId,
          kind,
          state: 'error',
          error: reason,
        };
        this.reportPreviewFailure(documentId, kind, reason);
      }
    } catch (error) {
      /**
       * **激活失败 ⇒⇒ 运行时自己报** ⇒⇒⇒④
       *
       * **为什么是它报** ⇒⇒ 这个视图是它的 ⇒⇒⇒④（文档状态 D-e ✓）
       * ⇒⇒ **⇒⇒ 外面那个写这个视图的人 ⇒⇒ 那是订阅有了写入点** ⇒⇒⇒④（`INV-WB-3` ✓）
       */
      this.view = {
        documentId,
        kind,
        state: 'error',
        error: '预览激活失败：' + String(error),
      };
      this.reportPreviewFailure(documentId, kind, '预览激活失败：' + String(error));
      // **不接着结算** ⇒⇒ 结算会把这一条换成"就绪" ⇒⇒ 那就把刚报的那句抹掉了 ⇒⇒⇒④
      for (const listener of this.listeners) listener();
      return;
    }
    this.refresh();
    for (const listener of this.listeners) listener();
  }
  clear(): void {
    const engine = this.engine;
    if (!engine) return;
    engine.coordinator.scheduler.cancelAll();
    engine.coordinator.releasePreviewReference();
    this.view = {documentId: '', kind: 'preview.flow', state: 'pending'};
    this.taskId = undefined;
  }
  forget(documentId: string): void {
    this.cache.invalidate(documentId);
    this.configs.delete(documentId);
  }
  /**
   * **停引擎** ⇒⇒ 释放这一代 worker ⇒⇒ 之后可以再 `start()`（StrictMode 挂两次）⇒⇒⇒④
   * ⇒⇒ 订阅者留着 ⇒⇒ 订阅归 React 的 `useSyncExternalStore` 自己退 ⇒⇒⇒④
   */
  stop(): void {
    const engine = this.engine;
    if (!engine) return;
    this.engine = undefined;
    this.taskId = undefined;
    engine.dispose();
  }
}

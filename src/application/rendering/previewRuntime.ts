import type {DocumentRecord} from '@marklflow/engine/model';
import {MemoryPreviewCache} from '../previewCache/memoryPreviewCache';
import type {DocumentSessions} from '../sessions/documentSessions';
import {RenderConfigVersion} from '../tasks/previewIdentity';
import {validateMarkdownWorkerArtifact} from '../workspace/markdownPreviewValidation';
import {renderedPreviewSchema, validateRenderedPreview} from '../workspace/renderedPreview';
import type {
  PreviewKind,
  PreviewResourceReport,
  PreviewRuntimePorts,
  PreviewView,
} from './contracts';
import {
  DEFAULT_PREVIEW_DEBOUNCE_MS,
  PreviewActivationScheduler,
  type PreviewActivationTarget,
} from './previewDebounce';
import {PreviewWorkerRuntime} from './previewWorkerRuntime';

/**
 * **共享预览运行时壳（平台无关）** ✓（工作台模型 §14.3 ✓）。
 *
 * **模型**：壳（订阅、视图、缓存、配置版本、日志去重）从第一帧就在 ✓；
 * 引擎（双角色计算运行时 + 渲染管线端口）由 `start()` / `stop()` 起停 ✓ ⇒⇒
 * Web 端与原生端共用同一份编排与状态机，仅注入各自端口（时钟、计算执行器、渲染器、遥测）✓。
 */
export class PreviewRuntime {
  readonly cache = new MemoryPreviewCache();
  private engine: PreviewWorkerRuntime | undefined;
  private configs = new Map<string, RenderConfigVersion>();
  private listeners = new Set<() => void>();
  private taskId: string | undefined;
  /** **资源结论的上一次签名** ✓ ⇒⇒ 变了才记日志 ⇒⇒ 打字不刷屏 ✓。 */
  private resourceSignatures = new Map<string, string>();
  /** **预览失败的上一次定位串（按文档×档键控 ✓）** ⇒⇒ 同句不重记 ✓；成功即清 ⇒⇒ 再失败必再记 ✓。 */
  private failureSignatures = new Map<string, string>();
  private readonly scheduler: PreviewActivationScheduler;
  view: PreviewView = {documentId: '', kind: 'preview.flow', state: 'pending'};

  constructor(
    private readonly sessions: DocumentSessions,
    private readonly ports: PreviewRuntimePorts,
  ) {
    this.scheduler = new PreviewActivationScheduler(
      this.ports.clock,
      (target) => this.executeActivate(target.documentId, target.kind),
      this.ports.debounceMs ?? DEFAULT_PREVIEW_DEBOUNCE_MS,
    );
  }

  /** **当前这一代引擎** ⇒⇒ 没在跑时为空 ⇒⇒ 只给诊断与单测看 ✓。 */
  get worker(): PreviewWorkerRuntime | undefined {
    return this.engine;
  }

  /**
   * **资源结论签名与逐条上报** ✓：每条失败引用一条 `引用:判由` 定位串 ✓；
   * 引用截到 150 字符以防越过定位串 200 上限 ✓；从有到无记一条 `ok` ✓。
   */
  private reportResourceStatus(
    documentId: string,
    latest: PreviewResourceReport | undefined,
  ): void {
    if (!latest) return;
    const locator = (source: string, tail: string) => source.slice(0, 150) + ':' + tail;
    const pending = [...latest.pending].sort();
    const unavailable = latest.unavailable.map((item) => locator(item.source, item.reason)).sort();
    const signature = pending.join('|') + '#' + unavailable.join('|');
    if (signature === this.resourceSignatures.get(documentId)) return;
    this.resourceSignatures.set(documentId, signature);
    if (!pending.length && !unavailable.length) {
      this.ports.telemetry?.reportResourceStatus({result: 'ok'});
      return;
    }
    for (const source of pending)
      this.ports.telemetry?.reportResourceStatus({source: locator(source, 'pending')});
    for (const entry of unavailable) this.ports.telemetry?.reportResourceStatus({source: entry});
  }

  /**
   * **预览失败去重上报** ✓：按文档×档键控去重；成功清键 ⇒⇒ 同句再犯必再记 ✓。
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
    this.ports.telemetry?.reportPreviewFailure(locator);
  }

  get running(): boolean {
    return this.engine !== undefined;
  }

  private renderConfigOf(doc: DocumentRecord) {
    return {
      renderer: 1,
      theme: doc.theme,
      options: doc.options,
      assets: doc.assets ?? [],
    };
  }

  private configVersionOf(doc: DocumentRecord): number {
    const config = this.renderConfigOf(doc);
    let value = this.configs.get(doc.id);
    if (!value) {
      value = new RenderConfigVersion(config);
      this.configs.set(doc.id, value);
    }
    return value.update(config);
  }

  /**
   * **纯只读配置一致性查询** ✓：判断当前视图是否已按 `doc` 的最新渲染配置（主题/纸张/公式模式/资产集）产出 ✓。
   * 仅正文变更时仍返回 `true`（保持 V1 尾沿防抖期间无闪烁）；配置变更首帧即返回 `false` ✓。
   */
  isConfigCurrent(doc: DocumentRecord): boolean {
    const tracked = this.configs.get(doc.id);
    if (!tracked) return false;
    return (
      tracked.matches(this.renderConfigOf(doc)) && this.view.renderConfigVersion === tracked.value
    );
  }

  private readActivationTarget(
    documentId: string,
    kind: PreviewKind,
  ): PreviewActivationTarget | undefined {
    if (!this.sessions.documentIds.includes(documentId)) return undefined;
    const doc = this.sessions.read(documentId).document;
    return {
      documentId,
      kind,
      configVersion: this.configVersionOf(doc),
      revision: doc.revision,
    };
  }

  /** **起引擎** ✓：已在跑就不动；构造失败时抛错且壳仍保持未运行状态 ✓。 */
  start(): void {
    if (this.engine) return;
    const version = (doc: DocumentRecord) => this.configVersionOf(doc);
    this.engine = new PreviewWorkerRuntime(
      this.sessions,
      this.ports.clock,
      version,
      this.cache,
      this.ports.createWorker,
      {
        validateArtifact: validateRenderedPreview,
        changed: () => this.refresh(),
        prepareDom: async (claim, artifact, signal) => {
          validateMarkdownWorkerArtifact(claim.work.submission, artifact);
          const parse: unknown = JSON.parse(artifact.content),
            doc = claim.work.submission.document,
            kind = claim.work.submission.cacheKey.previewKind;
          const output = await this.ports.renderer.render({
            document: doc,
            kind,
            priority: claim.role,
            signal,
          });
          this.reportResourceStatus(doc.id, output.resourceReport);
          const rendered = renderedPreviewSchema.parse({
            schemaVersion: 1,
            kind,
            html: output.html,
            css: output.css,
            total: output.total,
            parse,
            diagnostics: output.diagnostics ?? [],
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
      this.failureSignatures.delete(`${this.view.documentId}#${this.view.kind}`);
      this.view = {
        documentId: this.view.documentId,
        kind: this.view.kind,
        state: 'ready',
        referenceId: reference.id,
        mdHash: reference.key.mdHash,
        renderConfigVersion: reference.key.renderConfigVersion,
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

  /** **按 V1 规则调度预览激活** ✓：切 Tab / 切模式 / 改配置立即执行，连续正文编辑走尾沿防抖与 IME 门控 ✓。 */
  scheduleActivation(documentId: string, kind: PreviewKind): void {
    if (!this.engine) return;
    const target = this.readActivationTarget(documentId, kind);
    if (!target) {
      this.scheduler.reset();
      this.executeActivate(documentId, kind);
      return;
    }
    this.scheduler.schedule(target);
  }

  /** **同步编辑器 IME 组合态** ✓（§8B V1 / §8H P1 ✓）：组合期间挂起正文预览提交 ✓。 */
  setComposing(active: boolean): void {
    this.scheduler.setComposing(active);
  }

  activate(documentId: string, kind: PreviewKind): void {
    if (!this.engine) return;
    const target = this.readActivationTarget(documentId, kind);
    if (target) {
      this.scheduler.activateNow(target);
      return;
    }
    this.scheduler.reset();
    this.executeActivate(documentId, kind);
  }

  private executeActivate(documentId: string, kind: PreviewKind): void {
    const engine = this.engine;
    if (!engine) return;
    const priorTaskId = this.taskId;
    const same = this.view.documentId === documentId && this.view.kind === kind;
    this.view = {
      documentId,
      kind,
      state: 'pending',
      ...(same && this.view.rendered
        ? {
            rendered: this.view.rendered,
            referenceId: this.view.referenceId,
            mdHash: this.view.mdHash,
            renderConfigVersion: this.view.renderConfigVersion,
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
      const reason = '预览激活失败：' + String(error);
      this.view = {
        documentId,
        kind,
        state: 'error',
        error: reason,
      };
      this.reportPreviewFailure(documentId, kind, reason);
      for (const listener of this.listeners) listener();
      return;
    }
    this.refresh();
    for (const listener of this.listeners) listener();
  }

  clear(): void {
    this.scheduler.reset();
    const engine = this.engine;
    if (!engine) return;
    engine.coordinator.scheduler.cancelAll();
    engine.coordinator.releasePreviewReference();
    this.view = {documentId: '', kind: 'preview.flow', state: 'pending'};
    this.taskId = undefined;
  }

  forget(documentId: string): void {
    this.scheduler.forget(documentId);
    this.cache.invalidate(documentId);
    this.configs.delete(documentId);
  }

  stop(): void {
    this.scheduler.reset();
    const engine = this.engine;
    if (!engine) return;
    this.engine = undefined;
    this.taskId = undefined;
    engine.dispose();
  }
}

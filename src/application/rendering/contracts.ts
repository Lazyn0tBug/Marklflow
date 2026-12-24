import type {DocumentRecord} from '@marklflow/engine/model';
import type {TaskClock, WorkerAdapter} from '../tasks/contracts';
import type {PreviewCacheKey} from '../tasks/previewIdentity';
import type {WorkerRole} from '../tasks/roleQueue';
import type {RenderedPreview} from '../workspace/renderedPreview';

/**
 * **共享渲染层契约** ✓：平台无关的预览视图、渲染端口、工作器工厂与遥测端口 ✓。
 *
 * **模型**：应用层只依赖端口契约 ✓，不知道 Web Worker、浏览器捕获或 Tauri 原生细节 ✓ ⇒⇒
 * Web 端与原生端（Tauri 桌面 / 后续原生宿主）共用同一套渲染编排、缓存、去重与视图状态机 ✓，
 * 差异收敛在平台层的薄适配器中 ✓。
 */

export type PreviewKind = PreviewCacheKey['previewKind'];

export interface PreviewView {
  documentId: string;
  kind: PreviewKind;
  state: 'pending' | 'ready' | 'error';
  referenceId?: string;
  /**
   * **这份产物依据的是哪份 md** ✓ ⇒⇒ 内容身份 ✓ ⇒⇒
   * 显示侧据此判断编辑区与预览区是否对应同一份内容 ✓。
   */
  mdHash?: string;
  /**
   * **这份产物对应的渲染配置版本** ✓（主题 / 纸张 / 公式模式 / 资产集）⇒⇒
   * 配置切换但 `mdHash` 未变时，视图层据此在首帧同步进入 `pending`，不向测试或同步层误报旧产物为就绪 ✓。
   */
  renderConfigVersion?: number;
  rendered?: RenderedPreview;
  error?: string;
  /**
   * **分页溢出页码** ✓（测量后由分页预览回报，运行时持有 ✓，工作台模型 §14.3 ✓）⇒⇒
   * App 不另设 `useState`，状态显示台与视图经既有外部存储订阅派生取用 ✓。
   */
  overflowPages?: readonly number[];
}

/**
 * **界面上那一份预览视图** ✓ ⇒⇒ **派生** ✓。
 *
 * 视图的主人是运行时，外面只照着它渲染；引擎起不来归 App 说明，不写进运行时视图（文档状态 D-e ✓）。
 */
export function derivePreviewView(
  view: PreviewView,
  target: {
    readonly documentId: string;
    readonly kind: PreviewView['kind'];
    readonly configStale?: boolean;
  },
  unavailable?: string | undefined,
): PreviewView {
  if (unavailable !== undefined)
    return {documentId: target.documentId, kind: target.kind, state: 'error', error: unavailable};
  if (view.documentId !== target.documentId || view.kind !== target.kind)
    return {documentId: target.documentId, kind: target.kind, state: 'pending'};
  if (target.configStale && view.state === 'ready') return {...view, state: 'pending'};
  return view;
}

/** **渲染阶段回报的资源解析结论** ✓（与引擎 `ResourceSet['latest']` 结构兼容 ✓）。 */
export interface PreviewResourceReport {
  readonly pending: readonly string[];
  readonly unavailable: readonly {readonly source: string; readonly reason: string}[];
}

/** **一次预览渲染请求** ✓：传给平台/引擎渲染适配器的冻结输入 ✓。 */
export interface PreviewRenderRequest {
  readonly document: DocumentRecord;
  readonly kind: PreviewKind;
  readonly priority: WorkerRole;
  readonly signal: AbortSignal;
}

/** **一条渲染诊断的视图形态** ✓（与引擎 `RenderDiagnostic` 结构兼容 ✓）：应用面（状态台/消息区 ✓）消费 ✓。 */
export interface PreviewDiagnosticView {
  readonly nodeId: string;
  readonly message: string;
  readonly severity: string;
}

/** **一次预览渲染产出** ✓：流式或 A4 产物 + 可选的诊断与资源状态结论 ✓。 */
export interface PreviewRenderOutput {
  readonly html: string;
  readonly css: string;
  readonly total: number;
  readonly diagnosticCount?: number | undefined;
  /** **诊断列表** ✓：**横幅不进 html** ✓ ⇒⇒ 聚合披露由应用面（状态台/消息区 ✓）承担 ✓ ⇒⇒④。 */
  readonly diagnostics?: readonly PreviewDiagnosticView[] | undefined;
  readonly resourceReport?: PreviewResourceReport | undefined;
}

/**
 * **预览渲染端口** ✓：把"如何用引擎执行文档渲染与分页"抽象为平台无关契约 ✓。
 * Web 与原生端可共用同一份引擎管线适配器，也允许特定宿主替换渲染执行器 ✓。
 */
export interface PreviewRendererPort {
  render(request: PreviewRenderRequest): Promise<PreviewRenderOutput>;
}

/** **可管理生命周期的计算执行器句柄** ✓（Web Worker / 原生后台执行器 / 测试桩同形 ✓）。 */
export interface PreviewWorkerHandle extends WorkerAdapter {
  readonly stopped: boolean;
  dispose(): void;
}

/** **按代号构造计算执行器** ✓：故障或硬停后按代递增重建 ✓。 */
export type PreviewWorkerFactory = (generation: number) => PreviewWorkerHandle;

/** **渲染遥测端口** ✓：资源状态与预览失败经端口上报，应用层不直碰平台捕获通道 ✓。 */
export interface PreviewTelemetryPort {
  reportResourceStatus(input: {result?: 'ok'; source?: string}): void;
  reportPreviewFailure(locator: string): void;
}

/** **共享预览运行时端口表** ✓：Web 与原生组合根各按需注入宿主原语 ✓。 */
export interface PreviewRuntimePorts {
  readonly clock: TaskClock;
  readonly createWorker: PreviewWorkerFactory;
  readonly renderer: PreviewRendererPort;
  readonly telemetry?: PreviewTelemetryPort | undefined;
  /** **正文变更尾沿静默窗口（ms）** ✓（§8B V1 / §8H P1 ✓，默认 300ms）。 */
  readonly debounceMs?: number | undefined;
}

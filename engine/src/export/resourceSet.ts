import type {DocumentAsset} from '../model/document';
import {
  collectAssets,
  verifyAssets,
  type LocalResourceProduct,
  type LocalResourceReader,
  type UnavailableAsset,
} from './documentAssets';

/** **读取端口的形状经门面转口** ✓（R4 ✓）：宿主装配只 import 门面 ✓。 */
export type {LocalResourceReader, LocalResourceProduct};

/** **一次准备得到的"已组织的资源"** ✓：预览与导出消费的就是这份 ✓（§2 组织修订 ✓）。 */
export interface PreparedResources {
  /** 引用已内联为 `data:` 的渲染后 HTML ✓。 */
  html: string;
  assets: DocumentAsset[];
  /** **待处理** ✓：未绑定时的相对引用 ✓（M6-3 ✓）。 */
  pending: string[];
  /** **资源不可用** ✓：按引用收集的失败 ✓（M6-2 ✓、§6 ✓）。 */
  unavailable: UnavailableAsset[];
}

/**
 * **资产组织上下文** ✓（M6c ✓）：导出与打包**只消费**它 ✓ ⇒⇒ 不感知来源、不自持读取 ✓（§2 组织修订 ✓）。
 *
 * **两种实现**：会话集合本身（预告与预览共享缓存和刷新 ✓）与 `freeze()` 的冻结形态（接受操作后 ✓）。
 */
export interface AssetOrganizer {
  /** 可选桌面绑定文档授权句柄：供桌面原生归档执行器直接读盘装包（Web 端恒为 undefined）。 */
  readonly authorizedDocumentKey?: string | undefined;
  organize(
    html: string,
    options?: {remote?: boolean; docAssets?: DocumentAsset[]},
  ): Promise<PreparedResources>;
}

/**
 * **会话资产集** ✓（设计《本地资源支持》§2 组织修订 ✓）：上下文 **resources 面**的那一份 ✓。
 *
 * **模型**：按 `引用原文` 键控"资产 | 失败原因"✓ ⇒⇒ `prepare` 是**唯一读取入口** ✓
 * ⇒⇒ 判法全在 `collectAssets` ✓ ⇒⇒ 这里只有"调用、缓存与失效" ✓。
 * **本地端口归它持有** ✓ ⇒⇒ 渲染管线不穿端口 ✓ ⇒⇒ 流式、A4、导出、打包
 * **不因资源来源不同而不同** ✓——不存在第二条预览/导出路径 ✓。
 *
 * **必须成立** ✓：markdown 编辑**不**淘汰字节 ✓（引用出现 / 消失，命中即复用 ✓）；
 * 换绑 / 授权失效由**换掉整个集合**实现 ✓（调用方按绑定句柄键控 ✓，M6-11 ✓）。
 *
 * **不归它管** ✓：怎么判型、怎么净化、预算怎么算 ✓（documentAssets ✓）；
 * 导出何时冻结 ✓（M6c ✓）；状态区怎么展示计数 ✓（界面读 `latest` ✓）。
 */
/**
 * **并集按 `source` 去重** ✓（2026-12-16 实单 ✓）：文档自带资产与它被复用后落进的会话缓存
 * 会同名共存 ⇒⇒ 不去重时第二次 organize 被 `verifyAssets` 判"资产清单损坏或超过限制"
 * ⇒⇒ 表现为"加载成功后点分页整场失败" ✓。**先到先得** ⇒⇒ 文档那份（持久层的事实 ✓）优先 ✓。
 */
function mergeAssets(...groups: DocumentAsset[][]): DocumentAsset[] {
  const merged = new Map<string, DocumentAsset>();
  for (const group of groups)
    for (const asset of group) if (!merged.has(asset.source)) merged.set(asset.source, asset);
  return [...merged.values()];
}

export class ResourceSet implements AssetOrganizer {
  private cached: DocumentAsset[] = [];
  /** **已验证过的文档清单** ✓（2026-12-16 收口 ✓）：按**引用**记忆 ⇒⇒ 同一份数组只验一次。 */
  private verified = new WeakSet<DocumentAsset[]>();
  /** **在途的那次准备** ✓：接受操作时锚定它 ⇒⇒ 刷新不得替换 ✓（§2 ✓）。 */
  private inFlight: Promise<PreparedResources> | undefined;
  /** **最近一次准备的结论** ✓：失败项计数是**派生量** ✓ ⇒⇒ 界面直接读它 ✓（§9 ✓），不另存副本 ✓。 */
  latest: PreparedResources | undefined;

  constructor(
    private readonly local: LocalResourceReader | undefined,
    readonly authorizedDocumentKey?: string | undefined,
  ) {}

  /**
   * **唯一的读取入口** ✓：文档自带资产与缓存合并后交给判法 ✓ ⇒⇒ 命中即复用、不重读 ✓。
   * **单条资源失败不让整份文档失败** ✓ ⇒⇒ 预览照常渲染 ✓，导出侧对失败项明确把关 ✓（M6c ✓）。
   * **`remote` 只给预览用**（2026-12-16 ✓）：预览自动抓外链进资产 ⇒⇒ 导出仍按自己的
   * `allowRemoteAssets` 选项冻结 ✓——两边语义不同源 ✓。
   */
  prepare(
    html: string,
    docAssets: DocumentAsset[] = [],
    remote = false,
  ): Promise<PreparedResources> {
    return this.organize(html, {docAssets, remote});
  }

  /**
   * **边界验证** ✓（2026-12-16 收口 ✓）：文档清单（**持久层的事实** ✓）进会话验一次——
   * sha256 是唯一抓"等长内容损坏"的（位翻转 / 旧构建毒资产 / 被改的捆绑 ✓）⇒⇒ 必须在数据
   * 跨过信任边界时验 ✓。按**引用**记忆 ⇒⇒ 同一份数组（编辑不改清单引用 ✓）不重复解码与
   * 哈希；**记忆只在验成后落** ⇒⇒ 毒清单每次进会话都被拒，一次不放过 ✓。
   * 会话缓存**不在此列**：它是本会话 `register` 自建、自洽 ⇒⇒ 反复自证防的是"自己的代码
   * 写坏内存"，那不是运行时校验的事 ✓。
   */
  verifyBoundary(docAssets: DocumentAsset[]): Promise<void> {
    if (!docAssets.length || this.verified.has(docAssets)) return Promise.resolve();
    return verifyAssets(docAssets).then(() => {
      this.verified.add(docAssets);
    });
  }

  /** **会话语义的组织** ✓：落缓存、更新 `latest` ⇒⇒ 预览与**预告**（页数、DOCX 降级项）共用它 ✓。 */
  async organize(
    html: string,
    options: {remote?: boolean; docAssets?: DocumentAsset[]} = {},
  ): Promise<PreparedResources> {
    const task = (async () => {
      await this.verifyBoundary(options.docAssets ?? []);
      const existing = mergeAssets(options.docAssets ?? [], this.cached);
      const result = await collectAssets(html, existing, options.remote ?? false, this.local);
      this.cached = result.assets;
      this.latest = result;
      return result;
    })();
    this.inFlight = task;
    try {
      return await task;
    } finally {
      if (this.inFlight === task) this.inFlight = undefined;
    }
  }

  /**
   * **接受操作那一刻的冻结** ✓（§2 ✓、M6-10 ✓、M6-13 ✓）：拷贝**此刻**的缓存并锚定在途准备 ✓
   * ⇒⇒ 之后的编辑、刷新与换绑**不再改变**这份导出输入 ✓。
   * 冻结形态的组织**不写回会话缓存** ✓ ⇒⇒ 导出是只读消费者 ✓，不为导出另行重读已读过的字节 ✓。
   */
  freeze(): AssetOrganizer {
    const cached = this.cached,
      inFlight = this.inFlight,
      local = this.local,
      authorizedDocumentKey = this.authorizedDocumentKey,
      verifyBoundary = (docAssets: DocumentAsset[]) => this.verifyBoundary(docAssets);
    return {
      ...(authorizedDocumentKey ? {authorizedDocumentKey} : {}),
      async organize(html, options = {}) {
        // **锚定的那次在途准备** ✓：等它、共用它的读取 ✓；意外失败就退回拷贝的缓存 ✓。
        const settled = await inFlight?.then(
          (result) => result,
          () => undefined,
        );
        // **冻结也是边界** ✓：导出输入的清单照验（共用同一份记忆 ✓）。
        await verifyBoundary(options.docAssets ?? []);
        const existing = mergeAssets(options.docAssets ?? [], cached, settled?.assets ?? []);
        return await collectAssets(html, existing, options.remote ?? false, local);
      },
    };
  }
}

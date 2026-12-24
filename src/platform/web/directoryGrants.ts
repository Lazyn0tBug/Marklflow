import type {LocalResourceProduct} from '@marklflow/engine';
import {FileFailure} from '../fileFailure';

/**
 * **Web 端目录授权之家** ✓（设计《本地资源支持》增补"Web 端目录授权" ✓，2026-12-16）。
 *
 * **模型**：**待处理时补授权** ✓ ⇒⇒ 文档有相对引用（pending ✓）时状态栏给入口 ⇒⇒ 用户点一次
 * 目录授权（Chromium 系 File System Access ✓）⇒⇒ 相对引用按桌面同一语义解析 ✓。
 * **键控每文档** ✓ ⇒⇒ 授权跟文档走（`'webdir:'+documentId`），重开仍在 ✓。
 * **落在平台层** ✓：FSA 的形状、权限、IndexedDB 存取都在这里 ⇒⇒ 资产集只见
 * `activeBinding / readResource` 两个方法 ✓（[workspaceResourceSets](./workspaceResourceSets.ts) ✓）。
 *
 * **不归它管** ✓：判型与预算（引擎 `classifyLocalProduct` ✓）；**不碰 DocumentFileContexts** ✓
 * （那是文件绑定与同步生命周期 ✓，目录授权是第二条来源 ✓）；导出门禁 ✓（授权后资产进集 ⇒⇒ 门禁照判 ✓）。
 * Firefox / Safari 没有 FSA ⇒⇒ 工厂给出 `available: false` ⇒⇒ 入口不出现 ⇒⇒ 行为回到 M6-3 待处理 ✓。
 */

/**
 * FSA 句柄的**结构化形状** ✓：不依赖 dom lib 版本 ⇒⇒ tsconfig 升级不破编译 ✓。
 * 子目录引用按段走（`assets/x.png` ⇒⇒ 逐级 `getDirectoryHandle` ✓）。
 */
export interface GrantedDirectoryHandle {
  queryPermission(descriptor: {mode: 'read'}): Promise<PermissionState>;
  requestPermission(descriptor: {mode: 'read'}): Promise<PermissionState>;
  getFileHandle(name: string): Promise<{getFile(): Promise<File>}>;
  getDirectoryHandle(name: string): Promise<GrantedDirectoryHandle>;
}
type DirectoryPicker = () => Promise<GrantedDirectoryHandle | undefined>;

/** **授权来源的窄缝** ✓：资产集只认这两个方法 ⇒⇒ 测试给假句柄就走同一链 ✓。 */
export interface DirectoryGrantSource {
  activeBinding(documentId: string): string | undefined;
  readResource(
    documentId: string,
    source: string,
    remainingBytes: number,
  ): Promise<LocalResourceProduct>;
}

/** 目录授权持久化适配器：默认走浏览器 IndexedDB，单测可注入内存实现以验证删文档清理与孤儿裁剪。 */
export interface DirectoryGrantPersistence {
  put(docId: string, handle: GrantedDirectoryHandle): Promise<void>;
  loadAll(): Promise<Map<string, GrantedDirectoryHandle>>;
  removeMany(docIds: readonly string[]): Promise<void>;
}

const STORE = 'dirs';
let connection: Promise<IDBDatabase> | undefined;

/** 独立库 ✓：`markflow_db` 的版本序列不因授权存储而动 ✓（[documentRepository](./documentRepository.ts) 同款写法 ✓）。 */
function openGrants(): Promise<IDBDatabase> {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('markflow_dir_grants', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE))
          request.result.createObjectStore(STORE, {keyPath: 'docId'});
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        // **失败不缓存** ✓（2026-12-16 复审 ✓）：缓住被拒的连接 ⇒⇒ 整会话静默降级 ⇒⇒ 清掉下次重试 ✓。
        connection = undefined;
        reject(request.error);
      };
    });
  return connection;
}
/** **持久化尽力而为** ✓：句柄不可结构化克隆（测试假句柄）或 IDB 缺席 ⇒⇒ 只存内存 ✓，本会话照用 ✓。 */
async function persist(docId: string, handle: GrantedDirectoryHandle): Promise<void> {
  try {
    const db = await openGrants();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({docId, handle});
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* 内存会话即可 ✓ */
  }
}
async function loadPersisted(): Promise<Map<string, GrantedDirectoryHandle>> {
  const out = new Map<string, GrantedDirectoryHandle>();
  try {
    const db = await openGrants();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => {
        for (const row of request.result as {docId: string; handle: GrantedDirectoryHandle}[])
          out.set(row.docId, row.handle);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  } catch {
    /* 读不到 ⇒⇒ 当作没有历史授权 ✓ */
  }
  return out;
}
async function removePersisted(docIds: readonly string[]): Promise<void> {
  if (docIds.length === 0) return;
  try {
    const db = await openGrants();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      for (const docId of docIds) store.delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* 内存会话清理已完成 ✓ */
  }
}

const idbPersistence: DirectoryGrantPersistence = {
  put: persist,
  loadAll: loadPersisted,
  removeMany: removePersisted,
};

export class DirectoryGrants implements DirectoryGrantSource {
  /** 已确认权限的授权 ✓：`for()` 是同步的 ⇒⇒ 只看这份表 ✓。 */
  private readonly active = new Map<string, GrantedDirectoryHandle>();

  constructor(
    /** **选目录的原语** ✓：注入 ⇒⇒ 测试与生产同链 ✓；生产是 `showDirectoryPicker` ✓。 */
    private readonly picker: DirectoryPicker,
    readonly available: boolean,
    private readonly persistence: DirectoryGrantPersistence = idbPersistence,
  ) {}

  /** **授权在 ⇒⇒ 绑定在** ✓：与文件绑定同一键语义 ⇒⇒ 换键即换集 ✓（M6-11 ✓）。 */
  activeBinding(documentId: string): string | undefined {
    return this.active.has(documentId) ? 'webdir:' + documentId : undefined;
  }

  /**
   * **启动恢复** ✓（App 一次）：历史授权里 `queryPermission` 已 granted 的直接激活 ✓；
   * 'prompt' / 'denied' 留存不激活 ⇒⇒ 状态栏入口再次出现 ⇒⇒ 一次手势恢复 ✓（会话权限模型 ✓）。
   */
  async restore(): Promise<void> {
    for (const [docId, handle] of await this.persistence.loadAll())
      try {
        if ((await handle.queryPermission({mode: 'read'})) === 'granted')
          this.active.set(docId, handle);
      } catch {
        /* 单条坏句柄不拖累其余 ✓ */
      }
  }

  /**
   * **删除文档时清理授权** ✓：同时移除内存激活态与 IndexedDB 持久化记录，避免孤儿句柄堆积。
   */
  async remove(documentId: string): Promise<void> {
    this.active.delete(documentId);
    await this.persistence.removeMany([documentId]);
  }

  /**
   * **启动孤儿裁剪** ✓：移除不再属于当前文档库的过期目录授权（含内存激活态与持久化记录）。
   */
  async prune(liveDocumentIds: Iterable<string>): Promise<number> {
    const live = new Set(liveDocumentIds);
    const stale = new Set<string>();
    for (const docId of this.active.keys()) {
      if (!live.has(docId)) {
        this.active.delete(docId);
        stale.add(docId);
      }
    }
    for (const docId of (await this.persistence.loadAll()).keys()) {
      if (!live.has(docId)) stale.add(docId);
    }
    const staleIds = [...stale];
    if (staleIds.length > 0) await this.persistence.removeMany(staleIds);
    return staleIds.length;
  }

  /**
   * **入口的动作** ✓（按钮点击链内，有手势 ✓）：优先恢复既有授权（`requestPermission`），
   * 不行再选新目录 ✓；成功 ⇒⇒ 持久化 + 激活 ⇒⇒ 调用方换集重跑预览 ✓。
   */
  async pick(documentId: string): Promise<boolean> {
    const stored = (await this.persistence.loadAll()).get(documentId);
    if (stored) {
      try {
        if ((await stored.requestPermission({mode: 'read'})) === 'granted') {
          this.active.set(documentId, stored);
          return true;
        }
      } catch {
        /* 手势窗口已过或被拒 ⇒⇒ 落到重选 ✓ */
      }
    }
    const picked = await this.picker().catch(() => undefined);
    if (!picked) return false;
    this.active.set(documentId, picked);
    await this.persistence.put(documentId, picked);
    return true;
  }

  /**
   * **拖拽授权的入口** ✓（增补 2026-12-16 ✓）：文件夹拖进预览 ⇒⇒ `getAsFileSystemHandle`
   * 给真句柄、权限随拖放手势已给 ✓ ⇒⇒ 激活 + 持久化 ⇒⇒ 与 `pick()` 同一套后续 ✓。
   */
  async adopt(documentId: string, handle: GrantedDirectoryHandle): Promise<boolean> {
    this.active.set(documentId, handle);
    await this.persistence.put(documentId, handle);
    return true;
  }

  /**
   * **读取相对引用** ✓：失败按稳定码抛 `FileFailure` ⇒⇒ 引擎按码表收口 ✓（两端同一批码 ✓）。
   * 越界再挡一道 ✓（引擎 `safeUrl` 先挡过 ✓）；子目录逐级走 ✓；超限带 `limitBytes` ✓。
   */
  async readResource(
    documentId: string,
    source: string,
    remainingBytes: number,
  ): Promise<LocalResourceProduct> {
    const root = this.active.get(documentId);
    if (!root) throw new FileFailure('resource-read-unavailable');
    if (source.split('/').includes('..')) throw new FileFailure('resource-out-of-bounds');
    let directory = root;
    try {
      const segments = source.split('/');
      const name = segments.at(-1);
      if (name === undefined) throw new FileFailure('resource-read-failed');
      for (const step of segments.slice(0, -1))
        directory = await directory.getDirectoryHandle(step);
      const file = await (await directory.getFileHandle(name)).getFile();
      // **超限在读取前判** ✓（2026-12-16 复审 ✓）：`File.size` 现成 ⇒⇒ 不整读进内存才拒绝 ✓。
      if (file.size > remainingBytes)
        throw new FileFailure('resource-too-large', {limitBytes: remainingBytes});
      const bytes = new Uint8Array(await file.arrayBuffer());
      return {bytes};
    } catch (error) {
      // 上面抛出的 FileFailure 原样透传 ✓；其余按事实归码 ✓。
      if (error instanceof FileFailure) throw error;
      if (error instanceof Error && error.name === 'TypeMismatchError')
        throw new FileFailure('not-a-file');
      throw new FileFailure('resource-read-failed');
    }
  }
}

/** **生产工厂** ✓：特性检测 ⇒⇒ 没有 FSA 的浏览器入口不出现 ✓（`available` 给 App 判 ✓）。 */
export function createDirectoryGrants(): DirectoryGrants {
  const candidate = (window as {showDirectoryPicker?: DirectoryPicker}).showDirectoryPicker;
  const picker: DirectoryPicker =
    typeof candidate === 'function' ? () => candidate() : async () => undefined;
  return new DirectoryGrants(picker, typeof candidate === 'function');
}

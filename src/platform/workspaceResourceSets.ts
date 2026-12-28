import type {DiskPorts} from '../application/workspace/diskPorts';
import type {DocumentFileContexts} from '../application/workspace/documentFileContext';
import {ResourceSet, type LocalResourceProduct, type LocalResourceReader} from '@marklflow/engine';

/** **次级目录授权来源的窄缝** ✓（Web 目录授权或测试桩按此结构接入，原生端可不传 ✓）。 */
export interface ResourceGrantSource {
  activeBinding(documentId: string): string | undefined;
  readResource(
    documentId: string,
    source: string,
    remainingBytes: number,
  ): Promise<LocalResourceProduct>;
}

/**
 * **工作台的共享资产集之家（Web 与原生共用）** ✓（设计《本地资源支持》§2 组织修订 ✓）。
 *
 * **模型**：按**绑定句柄**键控 `ResourceSet` ✓ ⇒⇒ 换绑即换集 ✓ ⇒⇒ 旧字节自然淘汰 ✓（M6-11 ✓）。
 * 两条来源按优先级取键：文件绑定（桌面原生）优先 ⇒⇒ 目录授权（Web 补授权）其次 ⇒⇒
 * 都没有则使用无端口集合 ⇒⇒ 相对引用记为待处理 ✓（M6-3 ✓）。
 */
export class WorkspaceResourceSets {
  private readonly byBinding = new Map<string, ResourceSet>();

  constructor(
    private readonly contexts: DocumentFileContexts,
    private readonly ports: Pick<DiskPorts, 'readResource'>,
    private readonly grants?: ResourceGrantSource,
  ) {}

  /** **绑定在 ⇒⇒ 集合在** ✓：同一句柄的多次取用拿到同一个集合 ✓（缓存因此成立 ✓）。 */
  for(documentId: string): ResourceSet {
    const file = this.contexts.read(documentId)?.file;
    const grantKey = this.grants?.activeBinding(documentId);
    const binding = file?.handle ?? grantKey ?? 'unbound:' + documentId;
    let set = this.byBinding.get(binding);
    if (!set) {
      const grants = this.grants;
      const reader: LocalResourceReader | undefined = file
        ? (source, remainingBytes) => this.ports.readResource(file.handle, source, remainingBytes)
        : grantKey && grants
          ? (source, remainingBytes) => grants.readResource(documentId, source, remainingBytes)
          : undefined;
      set = new ResourceSet(reader, file?.handle);
      this.byBinding.set(binding, set);
    }
    return set;
  }
}

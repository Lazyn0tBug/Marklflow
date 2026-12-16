import type {DocumentFileContexts} from '@/src/application/workspace/documentFileContext';
import type {DiskPorts} from '@/src/application/workspace/diskPorts';
import {ResourceSet, type LocalResourceReader} from '@marklflow/engine';
import type {DirectoryGrantSource} from './directoryGrants';

/**
 * **工作台的资产集之家** ✓（设计《本地资源支持》§2 组织修订 ✓）。
 *
 * **模型**：按**绑定句柄**键控 `ResourceSet` ✓ ⇒⇒ 换绑即换集 ✓ ⇒⇒ 旧字节自然淘汰 ✓（M6-11 ✓）。
 * **绑定有两条来源** ✓（增补"Web 端目录授权" ✓，2026-12-16）：文件绑定（桌面 ✓）优先 ⇒⇒
 * 目录授权（Web 待处理时补授权 ✓）其次 ⇒⇒ 都没有 ⇒⇒ 无端口集合 ⇒⇒ 相对引用记为待处理 ✓（M6-3 ✓）。
 * **它是协作对象** ✓ ⇒⇒ 工作台模型 §14.3 允许 ref 持有它 ✓ ⇒⇒ 预览运行时只收 `(documentId) => ResourceSet` 那个缝 ✓。
 *
 * **落在平台层** ✓：它是**端口之上的运行期接线** ✓（上下文 × 磁盘端口 × 目录授权 ⇒⇒ 资产集 ✓），
 * workspace 那一层是纯的 ✓、不碰端口实现 ✓。
 *
 * **不归它管** ✓：怎么判型、怎么缓存 ✓（ResourceSet / documentAssets ✓）；集合何时冻结 ✓（M6c ✓）。
 */
export class WorkspaceResourceSets {
  private readonly byBinding = new Map<string, ResourceSet>();

  constructor(
    private readonly contexts: DocumentFileContexts,
    private readonly ports: Pick<DiskPorts, 'readResource'>,
    private readonly grants?: DirectoryGrantSource,
  ) {}

  /** **绑定在 ⇒⇒ 集合在** ✓：同一句柄的多次取用拿到同一个集合 ✓（缓存因此成立 ✓）。 */
  for(documentId: string): ResourceSet {
    const file = this.contexts.read(documentId)?.file;
    // **两条来源按优先级取键** ✓：文件绑定优先（桌面）⇒⇒ 目录授权其次（Web）⇒⇒ 未绑定各用各的集合 ✓
    // （计数不互相污染 ✓）；同一文档的多次取用仍命中同一集合 ✓。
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
      set = new ResourceSet(reader);
      this.byBinding.set(binding, set);
    }
    return set;
  }
}

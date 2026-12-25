import type {DocumentRecord} from '@marklflow/engine/model';
import type {NativeBindingStorePort} from '../application/workspace/bindingPersistence';
import type {DiskPorts} from '../application/workspace/diskPorts';
import type {DocumentFileContexts} from '../application/workspace/documentFileContext';
import {
  resolveHostCapabilities,
  type HostCapabilities,
} from '../application/workspace/hostCapabilities';
import {createImportServices, type ImportServices} from '../application/workspace/importServices';
import type {LogDirectoryPort} from '../application/workspace/logDirectoryEntry';
import type {OpenResult} from '../application/workspace/sourceImport';
import type {WindowAppearancePort} from '../application/workbench/windowChrome';
import {logDirectory as defaultLogDirectory} from './logDirectory';
import {defaultWindowAppearancePort} from './windowChrome';
import {nativeDiskPorts} from './tauri/filePorts';
import {
  detectNativeTarget,
  listenNativeDrop as defaultListenNativeDrop,
  persistNativeBinding as defaultPersistNativeBinding,
  releaseNativeFile as defaultReleaseNativeFile,
  removeNativeBinding as defaultRemoveNativeBinding,
  restoreNativeBindings as defaultRestoreNativeBindings,
  selectNativeOpen as defaultSelectNativeOpen,
  type NativeSelection,
} from './tauri/files';
import {installNativeDiagramAdapters as defaultInstallNativeDiagrams} from './tauri/diagrams';
import {listNativeSystemFonts as defaultListSystemFonts} from './tauri/fonts';
import {isDesktopRuntime} from './tauri/runtime';
import {createNativeSourceImport, nativeFileReference} from './tauri/sourceImport';
import {
  adoptDroppedDirectory as defaultAdoptDroppedDirectory,
  type DropLike,
} from './web/directoryDrop';
import {createDirectoryGrants, type DirectoryGrants} from './web/directoryGrants';
import {webDiskPorts} from './web/filePorts';
import {createWebSourceImport} from './web/sourceImport';
import {WorkspaceResourceSets} from './workspaceResourceSets';

/**
 * 统一宿主平台装配根（Web 与 Tauri 原生壳的唯一组合入口）。
 *
 * 职责：把磁盘写回端口、导入器工厂、原生打开/拖放/句柄释放、Web 目录授权、
 * 本地资源集与日志目录入口收口在一处；`App.tsx` 只消费 `HostPlatform` 及其声明的
 * `HostCapabilities`，不再直接引入 `platform/tauri/*` 或并发装配两套磁盘端口。
 */

export type HostNativeSelection = NativeSelection;

export interface HostImportServicesDeps {
  readonly contexts: DocumentFileContexts;
  readonly open: (doc: DocumentRecord) => Promise<OpenResult>;
}

export type HostImportServices = ImportServices<
  HostNativeSelection,
  ReturnType<typeof createWebSourceImport>,
  ReturnType<typeof createNativeSourceImport>
>;

export interface HostPlatform {
  /** 探测当前是否运行在桌面壳环境中。 */
  detectDesktop(): Promise<boolean>;
  /** 按当前运行形态派生声明式宿主能力。 */
  capabilities(desktop: boolean): HostCapabilities;
  /** 按调用时运行形态返回对应的磁盘端口（满足 INV-WB-20 调用时读取）。 */
  diskPorts(desktop: boolean): DiskPorts;
  /** 装配工作台共享资产集（桌面文件绑定优先，Web 目录授权兜底）。 */
  createResourceSets(contexts: DocumentFileContexts): WorkspaceResourceSets;
  /** 装配 Web 与原生双路导入服务，隐藏具体平台适配模块。 */
  createImportServices(deps: HostImportServicesDeps): HostImportServices;
  /** 桌面原生文件选择对话框。 */
  selectNativeOpen(): Promise<HostNativeSelection[] | undefined>;
  /** 桌面原生操作系统文件拖放监听。 */
  listenNativeDrop(handler: (files: HostNativeSelection[]) => void): Promise<() => void>;
  /** 释放不再使用的原生文件授权句柄。 */
  releaseNativeFile(key: string): Promise<void>;
  /** 桌面端本地文件关联持久化账本端口（Web 端由调用方按桌面能力跳过）。 */
  readonly bindings: NativeBindingStorePort;
  /** 启动时恢复已持久化的 Web 目录授权。 */
  restoreDirectoryGrants(): Promise<void>;
  /** 永久删除文档时同步清理对应的 Web 目录授权。 */
  removeDirectoryGrant(documentId: string): Promise<void>;
  /** 启动就绪后裁剪不再属于当前文档库的孤儿目录授权。 */
  pruneDirectoryGrants(liveDocumentIds: readonly string[]): Promise<number>;
  /** 触发用户选择目录授权。 */
  pickDirectoryGrant(documentId: string): Promise<boolean>;
  /** 接收拖放到预览区的文件夹作为目录授权。 */
  adoptDroppedDirectory(drop: DropLike, documentId: string): Promise<boolean>;
  /** 桌面日志目录打开端口。 */
  readonly logDirectory: LogDirectoryPort;
  /** 窗口外观与主题同步端口（Web 端更新 theme-color，桌面端转发原生 `sync_window_theme`）。 */
  readonly windowAppearance: WindowAppearancePort;
  /** 按运行期配置装配受控本机图形引擎（PlantUML / Graphviz）；未启用或 Web 端返回 `false`。 */
  installNativeDiagrams(): Promise<boolean>;
  /** 桌面端受控枚举本机已安装系统字体家族名（只返家族名、零路径泄露；Web 端返回空数组）。 */
  listSystemFonts(): Promise<readonly string[]>;
}

export interface HostPlatformDependencies {
  readonly detectDesktop?: () => Promise<boolean>;
  readonly nativeDisk?: DiskPorts;
  readonly webDisk?: DiskPorts;
  readonly directoryGrants?: DirectoryGrants;
  readonly adoptDirectory?: typeof defaultAdoptDroppedDirectory;
  readonly logDirectory?: LogDirectoryPort;
  readonly windowAppearance?: WindowAppearancePort;
  readonly selectNativeOpen?: () => Promise<HostNativeSelection[] | undefined>;
  readonly listenNativeDrop?: (
    handler: (files: HostNativeSelection[]) => void,
  ) => Promise<() => void>;
  readonly releaseNativeFile?: (key: string) => Promise<void>;
  readonly bindings?: NativeBindingStorePort;
  readonly installNativeDiagrams?: () => Promise<boolean>;
  readonly listSystemFonts?: () => Promise<readonly string[]>;
}

/**
 * 装配当前宿主平台能力对象（支持测试通过依赖注入替换底层平台原语）。
 */
export function createHostPlatform(deps: HostPlatformDependencies = {}): HostPlatform {
  const detectDesktop = deps.detectDesktop ?? isDesktopRuntime;
  const nativeDisk = deps.nativeDisk ?? nativeDiskPorts;
  const webDisk = deps.webDisk ?? webDiskPorts;
  const directoryGrants = deps.directoryGrants ?? createDirectoryGrants();
  const adoptDirectory = deps.adoptDirectory ?? defaultAdoptDroppedDirectory;
  const logDir = deps.logDirectory ?? defaultLogDirectory;
  const windowAppearance = deps.windowAppearance ?? defaultWindowAppearancePort;
  const selectOpen = deps.selectNativeOpen ?? defaultSelectNativeOpen;
  const listenDrop = deps.listenNativeDrop ?? defaultListenNativeDrop;
  const releaseFile = deps.releaseNativeFile ?? defaultReleaseNativeFile;
  const bindings: NativeBindingStorePort = deps.bindings ?? {
    persist: defaultPersistNativeBinding,
    remove: defaultRemoveNativeBinding,
    restore: defaultRestoreNativeBindings,
  };
  const installNativeDiagrams = deps.installNativeDiagrams ?? defaultInstallNativeDiagrams;
  const listSystemFonts = deps.listSystemFonts ?? defaultListSystemFonts;

  return {
    detectDesktop,
    capabilities: (desktop) =>
      resolveHostCapabilities({
        desktop,
        directoryGrantPickerAvailable: directoryGrants.available,
      }),
    diskPorts: (desktop) => (desktop ? nativeDisk : webDisk),
    createResourceSets: (contexts) =>
      new WorkspaceResourceSets(contexts, nativeDisk, directoryGrants),
    createImportServices: ({contexts, open}) =>
      createImportServices<
        HostNativeSelection,
        ReturnType<typeof createWebSourceImport>,
        ReturnType<typeof createNativeSourceImport>
      >(
        {
          contexts,
          open,
          reference: nativeFileReference,
          boundDocument: (reference) => contexts.documentFor(reference),
          detect: (handle) => detectNativeTarget(handle),
          releaseHandle: (handle) => releaseFile(handle),
        },
        {
          web: (openDoc) => createWebSourceImport(openDoc),
          native: ({boundSelection, open: openNative}) =>
            createNativeSourceImport({boundSelection}, openNative),
        },
      ),
    selectNativeOpen: () => selectOpen(),
    listenNativeDrop: (handler) => listenDrop(handler),
    releaseNativeFile: (key) => releaseFile(key),
    bindings,
    restoreDirectoryGrants: () => directoryGrants.restore(),
    removeDirectoryGrant: (documentId) => directoryGrants.remove(documentId),
    pruneDirectoryGrants: (liveDocumentIds) => directoryGrants.prune(liveDocumentIds),
    pickDirectoryGrant: (documentId) => directoryGrants.pick(documentId),
    adoptDroppedDirectory: (drop, documentId) => adoptDirectory(drop, directoryGrants, documentId),
    logDirectory: logDir,
    windowAppearance,
    installNativeDiagrams: () => installNativeDiagrams(),
    listSystemFonts: () => listSystemFonts(),
  };
}

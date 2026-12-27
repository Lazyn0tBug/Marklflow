# 数据、存储与配置汇聚规格

本规格汇总 MarkFlow 全系统的持久化数据清单、存储架构审查结论，以及面向 Web 与 Tauri 桌面双端的分步汇聚设计契约。本文档为演进规划与架构契约，未在 `CHANGELOG.md` 标注交付的阶段条目不代表已实现。

---

## 1. 现状全景与审查发现

### 1.1 现行持久化落点（6 处物理存储）

| #   | 数据域                                       | 现行载体与落点                                                                                                                                                    | 适用端                 |
| :-- | :------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| 1   | 文档本体（`DocumentRecord`）与损坏恢复槽     | WebView IndexedDB `markflow_db`（`documents` / `metadata`；降级 `localStorage`：`markflow_docs` / `markflow_recovery_v1`）                                        | Web + 桌面（当前共用） |
| 2   | 工作台 UI 偏好（软换行、分栏比例、界面主题） | `localStorage` 3 个分散键（`markflow_editor_preferences_v1`、`markflow_split_preferences_v1` 含旧只读键 `markflow_split_ratio`、`markflow_theme_preferences_v1`） | Web + 桌面（当前共用） |
| 3   | Web 本地资源目录授权句柄                     | 独立 IndexedDB `markflow_dir_grants`（`dirs` 表，依赖 structured clone）                                                                                          | 仅 Web                 |
| 4   | 运行期静态/运维配置                          | `<app_root>/conf/markflow.toml`                                                                                                                                   | 仅桌面                 |
| 5   | 运行诊断日志                                 | `<app_root>/log/`（UTC 按日轮转，按 `retention_days` 清理）                                                                                                       | 仅桌面                 |
| 6   | 本地文件关联账本                             | `<app_local_data_dir>/file-bindings.json`（路径、源格式、磁盘基线摘要、`lastSyncedRevision`）                                                                     | 仅桌面                 |

### 1.2 审查识别的 7 项结构性缺口

1. **桌面端双根写入与存储裂脑**：文档本体留在绑定 origin 的 WebView IndexedDB，文件关联落在 `<app_local_data_dir>/`，日志落在 `<app_root>/log/`。一旦 WebView 缓存被清或 dev/release origin 变更，文档库与绑定账本脱节；且发布安装包落入 `Program Files` 等只读目录时，`<app_root>/log/` 存在无写权限风险。
2. **偏好持久化半截断层**：`PreferenceState` 中 `softWrap` 与 `theme` 已落盘，但同样在设置面板或工具栏暴露的 `contentMaxWidth` 与 `syncScroll` 未落盘（重启即退回默认值）；`splitRatio` 已落盘但游离于 `PreferenceState` 之外。
3. **工作区会话恢复未闭环**：重启后固定仅打开 `documents[0]`，未恢复上次打开的标签页列表、当前激活文档、每篇的流式/A4 预览档位、侧栏显隐状态与桌面窗口尺寸/位置/最大化状态。
4. **Web 目录授权孤儿泄漏**：`src/platform/web/directoryGrants.ts` 仅支持写入与全量读取，删除文档时不移除对应目录句柄，启动时也不裁剪已删文档的孤儿记录。
5. **损坏恢复槽缺少清理出口**：用户下载损坏备份后，缺少显式清空恢复槽的交互与端口，导致告警横幅持续滞留。
6. **`conf/markflow.toml` 职责混杂**：开发探针夹具（`[probe]`）、运维排障开关（`[log]`、`[export]`、`[resources]`）与用户级外观/工具配置（`[window].style`、`[diagrams]`）混在同一份安装目录 TOML 中，普通用户不便修改且安装目录通常不可写。
7. **新建默认预设与大资产存储边界**：缺少“新建文档默认呈现/纸张预设”；`DocumentRecord.assets` 内嵌大体积 base64 data URI，在未来桌面原生持久化时需预留正文与大二进制资产分离（content-addressed blob）的扩展空间。

---

## 2. 治理原则与安全红线

1. **便携优先、用户数据根兜底（桌面端）**：本应用定位为**小工具** ⇒ 配置覆写与运行日志**优先随应用目录走**（`<app_root>/markflow.toml`、`<app_root>/log/`）：拷贝目录即迁移、删除目录即重置；应用目录不可写（如 `Program Files`）时这两项回退 `<app_local_data_dir>/`。其余运行期自动写入（文档库、文件关联、偏好、会话快照、窗口几何）一律收敛 `<app_local_data_dir>/`，绝不假设其外任何位置可写。
2. **安全边界不可破（`INV-SYNC-8` / `INV-SELECT-1`）**：真实本地文件路径与磁盘内容摘要始终只驻留 Rust 原生层，绝不进入 `DocumentRecord`、前端状态、WebView IndexedDB 或 `localStorage`。
3. **手工配置与自动落盘严格隔离**：程序自动高频写回的偏好与工作区状态不得写回 `markflow.toml`，避免破坏人工手写的注释与格式。
4. **中立端口与双端对等**：上层业务只消费 `DocumentStorePort`、`PreferencesPort`、`WorkspaceSessionPort` 与 `NativeBindingStorePort` 等纯应用层端口；Web 与桌面端按宿主特征注入底层实现，不向应用层泄漏平台分支。
5. **向后兼容与零静默丢数据**：所有键结构与表结构均显式带 `version`；旧键/旧库迁移遵循“先读旧、幂等写入新、确认成功后再停止写旧”的原则，损坏数据一律降级保留而不阻断启动。

---

## 3. 目标存储拓扑（桌面 2 根 · Web 3 槽）

### 3.1 桌面端（Tauri）

```text
<app_root>/                          # 应用随行根（小工具定位：配置与日志随目录走）
  conf/markflow.toml                 # 基线配置（只读基线；开发期即仓库 conf/）
  markflow.toml                      # 可选用户覆写层（手写，程序不自动回写）
  log/                               # 运行日志目录（发布版优先；应用目录只读时回退用户数据根）

<app_local_data_dir>/                # 用户数据根（方便备份、迁移与重置）
  workspace/                         # 纯 Rust 原生工作区存储（零 C 依赖，单文件原子写盘）
    documents/<sha256(id)>.json      # 文档本体（每篇独立原子 JSON，带修订号防旧写覆盖）
    recoveries.json                  # 损坏文档恢复槽（原件保留，显式清空）
    preferences.json                 # 用户偏好快照（建窗前同步读取并首帧注入）
    session.json                     # 工作区会话快照（建窗前同步读取并首帧注入）
    migration.json                   # 首次升级 WebView 存量导入完成标记（幂等）
  file-bindings.json                 # 本地文件关联账本（路径与摘要仅驻留原生层，删文档联动清理）
  window-state.json                  # 桌面窗口几何状态（多显示器护栏）
```

> 说明：桌面端主窗口建窗前同步读取 `workspace/preferences.json` 与 `workspace/session.json`，通过 Tauri 初始化脚本注入只读 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__`，确保首帧同步渲染零闪烁；WebView `localStorage` 仅保留写回镜像，不再作为桌面端事实源。

### 3.2 Web 端

```text
IndexedDB: markflow_db                                      # 文档库（documents）+ 损坏恢复槽（metadata）
localStorage: markflow_preferences_v1 / markflow_session_v1 # 统一工作台偏好（只读兼容旧键）+ 轻量工作区会话快照
IndexedDB: markflow_dir_grants                              # 目录授权句柄（保持独立库，补齐删文档删除与启动孤儿裁剪）
```

---

## 4. 各数据域端口与迁移契约

### 4.1 统一工作台偏好（`PreferencesPort`）

将全部跨文档工作台偏好收口至单一版本化结构（`version: 1`）：

```ts
export interface WorkbenchPreferencesSnapshot {
  readonly version: 1;
  readonly softWrap: boolean;
  readonly contentMaxWidth: number | 'full';
  readonly syncScroll: boolean;
  readonly splitRatio: number;
  readonly theme: ThemePreference;
}
```

- **单键收敛与只读迁移**：Web 端新写入统一落于 `markflow_preferences_v1`；首次读取若新键缺失，按优先级只读迁移既有 3 个 v1 键（`markflow_editor_preferences_v1`、`markflow_split_preferences_v1`、`markflow_theme_preferences_v1`）及旧键 `markflow_split_ratio`，不静默破坏旧键。
- **边界校验**：每个字段均经 Zod 严格受界解析；单字段损坏回退该字段默认值，不牵连其余有效偏好。

### 4.2 工作区会话快照（`WorkspaceSessionPort`）

记录轻量、可丢弃、非破坏性的工作台现场，用于重启连续性恢复：

```ts
export interface WorkspaceSessionSnapshot {
  readonly version: 1;
  readonly openDocumentIds: readonly string[];
  readonly activeDocumentId: string | null;
  readonly previewModes: Readonly<Record<string, 'flow' | 'a4'>>;
  readonly sidebarOpen: boolean;
}
```

- **启动恢复语义**：启动加载文档库后，仅恢复仍存在于 `library` 的 `openDocumentIds`（遵守 32 标签上限）；若快照为空或全部失效，平滑回退现行行为（打开 `documents[0]`）。
- **桌面窗口几何（原生侧独立持有）**：窗口的 `x`、`y`、`width`、`height`、`maximized` 由 Rust 在 `<app_local_data_dir>/` 侧持久化并在建窗前恢复；恢复前必须校验目标矩形至少与当前任一可用显示器存在有效交集（防止拔掉外接屏后窗口落到屏外），非法时回退默认居中尺寸。

### 4.3 孤儿清理与损坏恢复槽闭环

- **Web 目录授权清理**：`DirectoryGrants` 增补 `remove(documentId)` 与 `prune(liveDocumentIds)`；删除文档时联动删除授权记录，启动就绪后裁剪不在文档库中的孤儿句柄。
- **恢复槽显式清空**：`DocumentStorePort` 增补 `clearStorageRecoveries(): Promise<void>`；仅在用户显式点击“已备份并清除提示”后执行，绝不静默丢弃损坏原始记录。

### 4.4 桌面端写入根统一与两层配置

- **日志目录路由（便携优先）**：开发构建（`cfg!(debug_assertions)`）保持 `<仓库根>/log/` 以对齐前端开发日志；发布构建优先落 **`<app_root>/log/`**（小工具定位：日志随应用目录走），应用目录不可写（如 `Program Files`）时回退 `<app_local_data_dir>/log/`，全部不可用则文件 sink 停用、应用照常运行；实际落点在启动日志 `run_start` 的 `log_directory_source` 如实记录（`current_directory` / `application_directory` / `app_local_data_dir` / `unavailable`）。
- **两层 TOML 配置**：先加载 `<app_root>/conf/markflow.toml`（基线），若存在 **`<app_root>/markflow.toml`**（随应用目录走，便携定位）则按表级字段覆写；两层缺失或损坏均降级为默认值并写入 `config_source` 证据。

### 4.5 桌面端原生工作区汇聚（Phase 4）

- **纯 Rust 零 C 依赖原子工作区（`<app_local_data_dir>/workspace/`）**：
  - 为遵守桌面端“纯 Rust、零 C 工具链依赖”以及 `Cargo.lock` 锁定构建约束，Phase 4 以原生 Rust `workspace_store.rs` 落地独立原子文件工作区（复用既有 `serde_json` / `tempfile` / `sha2` 依赖，不引入 `libsqlite3-sys`）：
    - `documents/<sha256(id)>.json`：按文档 ID 的 SHA-256 寻址，每次写入走同目录临时文件 + `sync_all` + `persist` + `sync_dir` 原子替换，并在落盘前校验修订号非回退；单篇损坏文件在加载时自动隔离进 `recoveries.json` 而不阻断其余有效文档，若恢复备份写入失败则记录 `workspace_recovery_backup_failed` 警告并向用户如实提示「备份写入失败，原文件未覆盖」。
    - `recoveries.json`：统一承载损坏文档与迁移恢复条目，支持只读列出与显式清空。
    - `preferences.json` / `session.json`：受白名单（`preferences` / `session`）与流式体积上限（`File::take(16 KiB + 1)`）约束的原子键值快照；建窗前由 `WorkspaceStore::attach_store` 同步读取并通过 `initialization_script` 注入冻结对象 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__`，实现与 Web 端同构的同步首帧读取与零闪烁渲染；首次迁移若偏好或会话快照落盘失败，显式记录 `workspace_migration_kv_failed` 警告。
    - `migration.json`：记录首次 WebView 存量导入完成标记（含迁移文档与恢复条目计数）。
- **受保护命令联动删绑**：全部 7 个原生工作区命令（`load_native_workspace`、`save_native_document`、`delete_native_document`、`list_native_recoveries`、`clear_native_recoveries`、`import_native_workspace`、`write_native_workspace_kv`）均受 `in_blocking_command_span` 来源守卫与阻塞线程池保护；其中 `delete_native_document` 在同一命令内先删文档文件再调用 `FileAccess::remove_binding` 清理 `file-bindings.json`，消除双存储裂脑与孤儿绑定。
- **首次启动无损幂等迁移**：桌面端首次启动检测到 `migrated === false` 时，前端原生仓储适配一次性读取旧 WebView IndexedDB（`webDocumentRepository`）的存量文档与恢复槽，以及旧 `localStorage` 偏好与会话快照，通过 `import_native_workspace` 幂等导入原生目录（绝不覆盖原生目录中已存在的同 ID 文档），落盘 `migration.json` 后后续启动完全跳过迁移与 WebView IndexedDB 启动预读。
- **后续引擎替换与大资产扩展预留**：前端与业务层只消费 `DocumentStorePort`、`PreferencesPort`、`WorkspaceSessionPort` 与上述 7 个窄 IPC 命令；未来若需升级为 SQLite WAL 或增加按 `sha256` 寻址的 `blobs/` 大资产拆离目录，只需替换 `src-tauri/src/workspace_store.rs` 内部实现，前端与契约零改动。

---

## 5. 分步实施路线（每步独立补丁）

| 阶段        | 范围                     | 核心交付                                                                                                                                                                                                                                                                                                              | 验证重点                                                          |
| :---------- | :----------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| **Phase 1** | 偏好收口与清理闭环       | `PreferencesPort` 纳入 `contentMaxWidth` / `syncScroll` / `splitRatio` 并汇聚为 `markflow_preferences_v1`（兼容只读旧键）；补齐 Web `DirectoryGrants` 删文档清理与启动裁剪；补齐恢复槽显式清理端口与入口                                                                                                              | 偏好迁移与边界单测、删文档清理单测、`bun run check` 全绿          |
| **Phase 2** | 工作区会话恢复           | 引入 `WorkspaceSessionPort` 持久化多标签、激活文档、每篇 `flow/a4` 档位与侧栏折叠；桌面原生侧记录并带多屏护栏恢复窗口几何                                                                                                                                                                                             | 会话恢复/回退单测、桌面窗口几何越界保护 Rust 单测                 |
| **Phase 3** | 桌面写入根统一与两层配置 | 发布版日志迁至 `<app_local_data_dir>/log/`；支持 `<app_local_data_dir>/markflow.toml` 覆写 `<app_root>/conf/markflow.toml`；日志证据与文档同步。**2026-12-27 便携定位反转**：覆写层与日志根改回应用目录（`<app_root>/markflow.toml`、`<app_root>/log/`），`<app_local_data_dir>` 降为不可写回退，见 §2 原则 1 与 §4.4 | 配置覆写与日志目录 Rust 单测、全量静态门禁                        |
| **Phase 4** | 桌面端原生工作区汇聚     | 落地纯 Rust `<app_local_data_dir>/workspace/` 原子文档/恢复/偏好/会话存储、首帧 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__` 注入、首次启动 WebView 存量幂等迁移与删文档联动清绑                                                                                                                                         | 原生工作区 Rust+TS 单测、命令准入与模块边界门禁、桌面真机重启验收 |

---

## 6. 验证与支持边界

- **自动化覆盖**：纯应用层偏好编解码与旧键迁移、会话快照恢复与越界回退、Web 目录授权清理、桌面原生工作区适配与首帧引导切换单测、Rust 配置覆写 / 窗口几何 / 原生工作区原子读写与损坏隔离单测、以及全量静态边界与命令准入门禁。
- **真实平台实测验收**：Windows 安装到只读目录（`Program Files`）后的日志与数据写入、多显示器拔出后的窗口几何安全复位、桌面端旧 WebView IndexedDB → `<app_local_data_dir>/workspace/` 真实升级迁移与强制断电恢复。

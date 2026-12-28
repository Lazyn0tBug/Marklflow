# 数据、存储与配置规格

本规格汇总 MarkFlow 面向 Web 与 Tauri 桌面双端的持久化数据落点、存储拓扑、版本化契约与无损迁移规则，均为现行实现所遵循的约束。

---

## 1. 治理原则与安全红线

1. **便携优先、用户数据根兜底（桌面端）**：MarkFlow 定位为轻量小工具——手写配置覆写与运行日志**优先随应用目录走**（`<app_root>/markflow.toml`、`<app_root>/log/`），拷贝目录即迁移、删除目录即重置；应用目录只读（如 `Program Files`）时运行日志自动回退 `<app_local_data_dir>/log/`；手写覆写只认 `<app_root>/markflow.toml`，不回退（见 §4.4）。其余运行期自动写入（文档库、文件关联、偏好、会话快照、窗口几何）一律收敛于 `<app_local_data_dir>/`，绝不假设其外任何位置可写。
2. **安全边界不可破（`INV-SYNC-8` / `INV-SELECT-1`）**：真实本地文件路径与磁盘内容摘要始终只驻留 Rust 原生层，绝不进入 `DocumentRecord`、前端状态、WebView IndexedDB 或 `localStorage`。
3. **手工配置与自动落盘严格隔离**：程序自动高频写回的偏好与工作区状态绝不写回 `markflow.toml`，避免破坏人工手写的注释与格式。
4. **中立端口与双端对等**：上层业务只消费 `DocumentStorePort`、`PreferencesPort`、`WorkspaceSessionPort` 与 `NativeBindingStorePort` 等纯应用层端口；Web 与桌面端按宿主特征注入底层实现，不向应用层泄漏平台分支。
5. **向后兼容与零静默丢数据**：所有键结构与文件格式均显式带 `version`；旧键/旧库迁移遵循「先读旧、幂等写入新、确认成功后再停止写旧」的原则，损坏数据一律隔离保留而不阻断启动。

---

## 2. 存储拓扑（桌面 2 根 · Web 3 槽）

### 2.1 桌面端（Tauri）

```text
<app_root>/                          # 应用随行根（便携定位：配置与日志优先随目录走）
  conf/markflow.toml                 # 只读基线配置（开发期即仓库 conf/）
  markflow.toml                      # 可选用户覆写层（手写，程序不自动回写）
  log/                               # 运行日志目录（发布版优先；应用目录只读时回退用户数据根）

<app_local_data_dir>/                # 用户数据根（自动持久化数据集中收敛）
  workspace/                         # 纯 Rust 原生工作区存储（零 C 依赖，单文件原子写盘）
    documents/<sha256(id)>.json      # 文档本体（每篇独立原子 JSON，带修订号防旧写覆盖）
    recoveries.json                  # 损坏文档恢复槽（原件保留，显式清空）
    preferences.json                 # 用户偏好快照（建窗前同步读取并首帧注入）
    session.json                     # 工作区会话快照（建窗前同步读取并首帧注入）
    migration.json                   # 首次升级 WebView 存量导入完成标记（幂等）
  file-bindings.json                 # 本地文件关联账本（路径与摘要仅驻留原生层，删文档联动清理）
  window-state.json                  # 桌面窗口几何状态（多显示器越界护栏）
```

> 说明：桌面端主窗口建窗前同步读取 `workspace/preferences.json` 与 `workspace/session.json`，通过 Tauri 初始化脚本注入冻结对象 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__`，确保首帧同步渲染零闪烁；WebView `localStorage` 仅保留写回镜像，不再作为桌面端事实源。

### 2.2 Web 端

```text
IndexedDB: markflow_db                                      # 文档库（documents）+ 损坏恢复槽（metadata）
localStorage: markflow_preferences_v1 / markflow_session_v1 # 统一工作台偏好（兼容只读旧键）+ 工作区会话快照
IndexedDB: markflow_dir_grants                              # 本地目录授权句柄（独立库，删文档联动清理 + 启动裁剪孤儿）
```

---

## 3. 旧存储兼容与无损迁移

- **Web 偏好键只读迁移**：首次读取 `markflow_preferences_v1` 缺失时，按优先级只读迁移历史键（`markflow_editor_preferences_v1`、`markflow_split_preferences_v1`、`markflow_theme_preferences_v1`、`markflow_split_ratio`），不破坏旧键。
- **桌面端 WebView 存量幂等迁移**：桌面端首次启动检测到 `workspace/migration.json` 尚未完成时，前端原生仓储适配一次性读取旧 WebView IndexedDB（`markflow_db`）存量文档与恢复槽以及 `localStorage` 偏好/会话快照，通过 `import_native_workspace` 幂等导入 `<app_local_data_dir>/workspace/`（绝不覆盖原生目录已有同 ID 文档）；落盘 `migration.json` 后，后续启动完全跳过迁移与 WebView IndexedDB 预读。

---

## 4. 各数据域契约与落盘规则

### 4.1 统一工作台偏好（`PreferencesPort`）

全部跨文档工作台偏好收口至单一版本化快照（`version: 1`）：

```ts
export interface WorkbenchPreferencesSnapshot {
  readonly version: 1;
  readonly softWrap: boolean;
  readonly contentMaxWidth: number | 'full';
  readonly syncScroll: boolean;
  readonly splitRatio: number;
  readonly theme: ThemePreference;
  readonly editorTheme?: EditorThemePreference;
  readonly typography?: TypographyPreferences;
}
```

- **边界与容错**：所有字段经 Zod 受界校验（原始序列化上限 `WORKBENCH_PREFERENCES_RAW_MAX_LEN = 4096`，远低于原生 `MAX_KV_BYTES = 16 KiB`）；单字段缺失或损坏仅回退该字段默认值，不牵连其余有效偏好。

### 4.2 工作区会话快照与窗口几何（`WorkspaceSessionPort`）

记录轻量、可丢弃的工作台现场，用于重启连续性恢复：

```ts
export interface WorkspaceSessionSnapshot {
  readonly version: 1;
  readonly openDocumentIds: readonly string[];
  readonly activeDocumentId: string | null;
  readonly previewModes: Readonly<Record<string, 'flow' | 'a4'>>;
  readonly sidebarOpen: boolean;
}
```

- **启动恢复语义**：加载文档库后仅恢复仍存在于 `library` 中的 `openDocumentIds`（遵守 32 标签上限）；快照为空或全部失效时平滑回退打开 `documents[0]`。
- **桌面窗口几何（`src-tauri/src/window_state.rs`）**：窗口的 `x`、`y`、`width`、`height`、`maximized` 由 Rust 在 `<app_local_data_dir>/window-state.json` 持久化并在建窗前恢复；恢复前校验目标矩形至少与当前任一可用显示器存在有效交集（防止拔掉外接屏后窗口落到屏外），非法时回退默认居中尺寸。

### 4.3 孤儿清理与损坏恢复槽闭环

- **Web 目录授权清理**：`DirectoryGrants` 提供 `remove(documentId)` 与 `prune(liveDocumentIds)`；删除文档时联动移除对应授权记录，启动就绪后裁剪不在文档库中的孤儿句柄。
- **恢复槽显式清空**：`DocumentStorePort` 提供 `clearStorageRecoveries(): Promise<void>`；仅在用户确认已下载备份并显式点击清空后执行，绝不静默丢弃损坏原始记录。

### 4.4 桌面端两层配置与便携日志目录路由

- **两层 TOML 配置**：启动时先加载 `<app_root>/conf/markflow.toml`（只读基线），若存在 **`<app_root>/markflow.toml`**（随应用目录走）则按表级字段覆写；任一层缺失或损坏均降级保留有效层或默认值，并在启动日志 `run_start` 中写入 `config_source` 证据。
- **日志目录路由（便携优先）**：开发构建（`cfg!(debug_assertions)`）保持 `<仓库根>/log/`（`current_directory`）以与开发态前端日志同目录；发布构建优先落 **`<app_root>/log/`**（`application_directory`），应用目录不可写（如 `Program Files`）时回退 `<app_local_data_dir>/log/`（`app_local_data_dir`），全部不可用则文件 sink 停用（`unavailable`）、应用照常运行；实际落点记入 `run_start` 的 `log_directory_source`。

### 4.5 桌面端原生原子工作区（`workspace_store.rs`）

- **纯 Rust 零 C 依赖原子存储（`<app_local_data_dir>/workspace/`）**：复用 `serde_json` / `tempfile` / `sha2`，不引入 `libsqlite3-sys`：
  - `documents/<sha256(id)>.json`：按文档 ID 的 SHA-256 寻址，写入走同目录临时文件 + `sync_all` + `persist` + `sync_dir` 原子替换，并校验修订号非回退；单篇损坏文件加载时自动隔离进 `recoveries.json` 而不阻断其余文档，若备份写入失败则记录 `workspace_recovery_backup_failed` 警告并提示原文件未覆盖。
  - `recoveries.json`：统一承载损坏文档与迁移恢复条目，支持列出与显式清空。
  - `preferences.json` / `session.json`：受白名单（`preferences` / `session`）与流式体积上限（`File::take(16 KiB + 1)`）保护的原子键值快照；建窗前由 `WorkspaceStore::attach_store` 同步读取并通过 `initialization_script` 注入 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__`；迁移写入失败时记录 `workspace_migration_kv_failed` 警告。
  - `migration.json`：记录首次存量导入完成状态与计数。
- **受保护命令联动删绑**：7 个原生工作区命令（`load_native_workspace`、`save_native_document`、`delete_native_document`、`list_native_recoveries`、`clear_native_recoveries`、`import_native_workspace`、`write_native_workspace_kv`）均受 `in_blocking_command_span` 来源守卫与阻塞线程池保护；`delete_native_document` 在同一命令内先删文档文件再调用 `FileAccess::remove_binding` 清理 `file-bindings.json`，消除双存储裂脑与孤儿绑定。
- **扩展预留**：前端仅依赖中立存储端口与上述 7 个窄 IPC 命令；未来若需升级存储后端或拆离大体积 `blobs/`，仅需替换 `workspace_store.rs` 内部实现，前端与契约无需改动。

---

## 5. 验证与支持边界

- **自动化覆盖**：偏好编解码与旧键迁移单测、会话快照恢复与回退单测、Web 目录授权清理单测、桌面原生工作区适配与首帧引导单测、Rust 两层配置覆写 / 日志目录路由 / 窗口几何越界保护 / 原子工作区读写与损坏隔离单测，以及全量静态边界与命令准入门禁。
- **真实平台实测验收**：Windows 安装到只读目录（`Program Files`）后的日志回退与数据写入、多显示器拔出后的窗口几何安全复位、桌面端旧 WebView 存量迁移与强制断电恢复。

//! 桌面端原生工作区存储（`<app_local_data_dir>/workspace/`，`docs/specs/data-and-storage.md` §3.1、§4.5）。
//!
//! 职责：
//! - 将文档库（按文档 ID 的 sha256 映射独立原子 JSON 文件）、损坏恢复槽、偏好快照、工作区会话与迁移标记
//!   统一收敛于 `<app_local_data_dir>/workspace/`，脱离易失的 WebView IndexedDB 与 origin 绑定；
//! - 每次写盘走同目录临时文件 + `sync_all` + `persist` + `sync_dir` 原子替换；
//! - `delete_native_document` 在同一受保护命令内联动清理文档文件与 `FileAccess` 持久化绑定账本，消除孤儿绑定；
//! - 启动建窗时通过初始化脚本向首帧注入只读 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__`，消除主题/分栏/会话异步闪烁；
//! - 零新增第三方 crate 与 C 依赖，同时以窄端口与原生命令边界为后续平滑切换 SQLite 留口。

use serde::Serialize;
use std::collections::HashSet;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::Manager;

use crate::commands::WebCommand;
use crate::files::ipc::{in_blocking_command_span, NativeFailure};
use crate::files::FileAccess;
use crate::hash::sha256_hex;

/// 注入到主窗口首帧的只读引导全局名（仅含偏好与会话快照文本，不含本地文件路径与摘要）。
pub const PAGE_GLOBAL: &str = "__MARKFLOW_WORKSPACE_BOOTSTRAP__";

const DOCUMENTS_DIR_NAME: &str = "documents";
const RECOVERIES_FILE_NAME: &str = "recoveries.json";
const PREFERENCES_FILE_NAME: &str = "preferences.json";
const SESSION_FILE_NAME: &str = "session.json";
const MIGRATION_FILE_NAME: &str = "migration.json";
const MAX_DOCUMENT_ID_LEN: usize = 128;
const MAX_DOCUMENT_BYTES: usize = 64 * 1024 * 1024;
const MAX_KV_BYTES: usize = 16 * 1024;
const MIGRATION_SCHEMA_VERSION: u32 = 1;

/// 建窗前同步读取的工作台轻量引导快照，经 `initialization_script` 注入首帧以防闪烁。
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct WorkspaceBootstrap {
    pub preferences: Option<String>,
    pub session: Option<String>,
}

impl WorkspaceBootstrap {
    /// 生成冻结只读的引导脚本，值经 JSON 序列化，绝不手拼字符串。
    pub fn page_script(&self) -> String {
        let value = serde_json::json!({
            "preferences": self.preferences,
            "session": self.session,
        });
        format!(
            "Object.defineProperty(window, {name}, {{ value: Object.freeze({value}) }});",
            name = serde_json::Value::from(PAGE_GLOBAL),
        )
    }
}

/// 启动加载工作区时返回给前端的结构（不含任何真实路径与磁盘基线摘要）。
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceLoadPayload {
    pub documents: Vec<serde_json::Value>,
    pub migrated: bool,
    pub warnings: Vec<String>,
}

fn is_valid_document_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= MAX_DOCUMENT_ID_LEN
}

fn document_path(root: &Path, document_id: &str) -> PathBuf {
    let hash = sha256_hex(document_id.as_bytes());
    root.join(DOCUMENTS_DIR_NAME).join(format!("{hash}.json"))
}

fn kv_file_name(key: &str) -> Option<&'static str> {
    match key {
        "preferences" => Some(PREFERENCES_FILE_NAME),
        "session" => Some(SESSION_FILE_NAME),
        _ => None,
    }
}

fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let Some(parent) = path.parent() else {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "missing parent directory",
        ));
    };
    std::fs::create_dir_all(parent)?;
    let mut temp = tempfile::NamedTempFile::new_in(parent)?;
    temp.write_all(bytes)?;
    temp.as_file().sync_all()?;
    temp.persist(path).map_err(|error| error.error)?;
    crate::platform::fs_permissions::sync_dir(parent);
    Ok(())
}

fn read_bounded_json_string(path: &Path, max_bytes: usize) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    let cap = u64::try_from(max_bytes.saturating_add(1)).unwrap_or(u64::MAX);
    let mut bytes = Vec::new();
    file.take(cap).read_to_end(&mut bytes).ok()?;
    if bytes.len() > max_bytes {
        return None;
    }
    let raw = String::from_utf8(bytes).ok()?;
    serde_json::from_str::<serde_json::Value>(&raw).ok()?;
    Some(raw)
}

fn read_recoveries_from_disk(root: &Path) -> Result<Vec<serde_json::Value>, String> {
    let path = root.join(RECOVERIES_FILE_NAME);
    let raw = match std::fs::read_to_string(&path) {
        Ok(content) => content,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(_) => return Err("storage-unreadable".to_owned()),
    };
    let parsed: serde_json::Value =
        serde_json::from_str(&raw).map_err(|_| "storage-corrupted".to_owned())?;
    let Some(items) = parsed.as_array() else {
        return Err("storage-corrupted".to_owned());
    };
    Ok(items.clone())
}

fn append_recoveries_to_disk(root: &Path, incoming: &[serde_json::Value]) -> Result<usize, String> {
    if incoming.is_empty() {
        return Ok(0);
    }
    let mut existing = read_recoveries_from_disk(root).unwrap_or_default();
    let mut seen_keys: HashSet<String> = existing
        .iter()
        .filter_map(|entry| entry.get("key").and_then(serde_json::Value::as_str))
        .map(str::to_owned)
        .collect();
    let mut added = 0;
    for item in incoming {
        let Some(key) = item.get("key").and_then(serde_json::Value::as_str) else {
            continue;
        };
        if seen_keys.insert(key.to_owned()) {
            existing.push(item.clone());
            added += 1;
        }
    }
    if added > 0 {
        let bytes = serde_json::to_vec_pretty(&existing)
            .map_err(|_| "native-internal-failed".to_owned())?;
        write_atomic(&root.join(RECOVERIES_FILE_NAME), &bytes)
            .map_err(|_| "storage-write-failed".to_owned())?;
    }
    Ok(added)
}

fn clear_recoveries_on_disk(root: &Path) -> Result<(), String> {
    let path = root.join(RECOVERIES_FILE_NAME);
    match std::fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("storage-write-failed".to_owned()),
    }
}

fn extract_document_meta(document: &serde_json::Value) -> Option<(&str, u64)> {
    let obj = document.as_object()?;
    let id = obj.get("id")?.as_str()?;
    if !is_valid_document_id(id) {
        return None;
    }
    let revision = obj.get("revision")?.as_u64()?;
    Some((id, revision))
}

fn load_workspace_from_disk(root: &Path) -> Result<WorkspaceLoadPayload, String> {
    let migrated = root.join(MIGRATION_FILE_NAME).is_file();
    let docs_dir = root.join(DOCUMENTS_DIR_NAME);
    let entries = match std::fs::read_dir(&docs_dir) {
        Ok(dir) => dir,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(WorkspaceLoadPayload {
                documents: Vec::new(),
                migrated,
                warnings: Vec::new(),
            });
        }
        Err(_) => return Err("storage-unreadable".to_owned()),
    };

    let mut files: Vec<PathBuf> = Vec::new();
    for entry in entries {
        let Ok(entry) = entry else {
            continue;
        };
        let path = entry.path();
        if path.extension().and_then(std::ffi::OsStr::to_str) == Some("json") && path.is_file() {
            files.push(path);
        }
    }
    files.sort();

    let mut documents = Vec::new();
    let mut warnings = Vec::new();
    let mut corrupted_entries: Vec<(String, &'static str, serde_json::Value)> = Vec::new();
    let mut seen_ids = HashSet::new();

    for path in files {
        let file_name = path
            .file_name()
            .and_then(std::ffi::OsStr::to_str)
            .unwrap_or("unknown.json");
        let Ok(raw) = std::fs::read_to_string(&path) else {
            warnings.push(format!("原生文档记录不可读取，已跳过：{file_name}"));
            continue;
        };
        let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&raw) else {
            corrupted_entries.push((
                file_name.to_owned(),
                "损坏",
                serde_json::json!({
                    "key": format!("markflow-recovery:native:{file_name}"),
                    "source": format!("native:{file_name}"),
                    "capturedAt": "",
                    "reason": "原生文档 JSON 损坏，原件未覆盖",
                    "raw": raw,
                    "persistence": "persisted",
                }),
            ));
            continue;
        };
        let Some((id, _)) = extract_document_meta(&parsed) else {
            corrupted_entries.push((
                file_name.to_owned(),
                "结构异常",
                serde_json::json!({
                    "key": format!("markflow-recovery:native:{file_name}"),
                    "source": format!("native:{file_name}"),
                    "capturedAt": "",
                    "reason": "原生文档缺少有效标识或修订号，原件未覆盖",
                    "raw": parsed,
                    "persistence": "persisted",
                }),
            ));
            continue;
        };
        if !seen_ids.insert(id.to_owned()) {
            warnings.push(format!("跳过重复文档标识记录：{file_name}"));
            continue;
        }
        documents.push(parsed);
    }

    if !corrupted_entries.is_empty() {
        let recovery_records: Vec<serde_json::Value> = corrupted_entries
            .iter()
            .map(|(_, _, entry)| entry.clone())
            .collect();
        match append_recoveries_to_disk(root, &recovery_records) {
            Ok(_) => {
                for (file_name, kind, _) in &corrupted_entries {
                    warnings.push(format!(
                        "检测到{kind}的原生文档记录，已保留备份：{file_name}"
                    ));
                }
            }
            Err(code) => {
                tracing::warn!(
                    event = "workspace_recovery_backup_failed",
                    reason_code = code.as_str(),
                    count = corrupted_entries.len(),
                );
                for (file_name, kind, _) in &corrupted_entries {
                    warnings.push(format!(
                        "检测到{kind}的原生文档记录，备份写入失败，原文件未覆盖：{file_name}"
                    ));
                }
            }
        }
    }

    Ok(WorkspaceLoadPayload {
        documents,
        migrated,
        warnings,
    })
}

fn save_document_to_disk(root: &Path, document: &serde_json::Value) -> Result<(), String> {
    let Some((id, next_revision)) = extract_document_meta(document) else {
        return Err("app-internal-failed".to_owned());
    };
    let bytes = serde_json::to_vec(document).map_err(|_| "native-internal-failed".to_owned())?;
    if bytes.len() > MAX_DOCUMENT_BYTES {
        return Err("input-too-large".to_owned());
    }
    let path = document_path(root, id);
    if path.exists() {
        let existing_raw =
            std::fs::read_to_string(&path).map_err(|_| "storage-unreadable".to_owned())?;
        let existing_val: serde_json::Value =
            serde_json::from_str(&existing_raw).map_err(|_| "storage-corrupted".to_owned())?;
        let Some((existing_id, existing_rev)) = extract_document_meta(&existing_val) else {
            return Err("storage-corrupted".to_owned());
        };
        if existing_id != id {
            return Err("storage-corrupted".to_owned());
        }
        if existing_rev > next_revision {
            return Err("storage-write-failed".to_owned());
        }
    }
    write_atomic(&path, &bytes).map_err(|_| "storage-write-failed".to_owned())
}

fn delete_document_from_disk(root: &Path, document_id: &str) -> Result<(), String> {
    if !is_valid_document_id(document_id) {
        return Err("app-internal-failed".to_owned());
    }
    let path = document_path(root, document_id);
    match std::fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("storage-write-failed".to_owned()),
    }
}

/// 删除一份原生文档的全部落点 ✓：可选把**关联的本地源文件**移入系统回收站 ✓，
/// 再删工作区记录、移除绑定账本条目（顺序：先源文件后记录 ✓ ⇒⇒ 中途失败时记录还在 ✓
/// ⇒⇒ 文档在工作区仍可重试 ✓，已进回收站的源文件可从系统回收站找回 ✓）。
///
/// **源文件的路径由原生侧按文档 ID 自己解析** ✓（`bound_document_path` ✓）：
/// 前端不递句柄 ✓ ⇒⇒ 关掉标签页放掉的只是上下文 ✓ ⇒⇒ 账本条目还在 ✓
/// ⇒⇒ 那样的文档同样能移入回收站 ✓（绑定的事实归账本管 ✓ 不归前端上下文的有无管 ✓）。
/// **没有关联就无事可做** ✓：记录照删 ✓（从未关联文件的文档没有回收站预期 ✓）。
///
/// **移入回收站的动作作为参数注入** ✓：命令里给真实现（`trash` crate ✓），
/// 单测给确定性替身 ✓ ⇒⇒ 我们的逻辑（路径解析、顺序、幂等）有自己能跑的证据 ✓，
/// 第三方 crate 的平台行为不进单测 ✓（各平台回收站基础设施在无桌面环境的 CI 里不可靠 ✓）。
pub(crate) fn delete_document_artifacts(
    root: &Path,
    access: &FileAccess,
    document_id: &str,
    to_trash: bool,
    move_to_trash: impl Fn(&Path) -> Result<(), String>,
) -> Result<(), String> {
    if to_trash {
        if let Some(path) = access.bound_document_path(document_id)? {
            // 源文件已经不在（外部移走/删过一次）⇒⇒ 回收站这步无事可做 ✓，记录照删 ✓。
            if path.exists() {
                move_to_trash(&path)?;
            }
        }
    }
    delete_document_from_disk(root, document_id)?;
    access.remove_binding(document_id)
}

fn write_kv_to_disk(root: &Path, key: &str, value_json: &str) -> Result<(), String> {
    let Some(file_name) = kv_file_name(key) else {
        return Err("app-internal-failed".to_owned());
    };
    if value_json.len() > MAX_KV_BYTES {
        return Err("input-too-large".to_owned());
    }
    serde_json::from_str::<serde_json::Value>(value_json)
        .map_err(|_| "app-internal-failed".to_owned())?;
    write_atomic(&root.join(file_name), value_json.as_bytes())
        .map_err(|_| "storage-write-failed".to_owned())
}

fn import_workspace_to_disk(
    root: &Path,
    documents: &[serde_json::Value],
    recoveries: &[serde_json::Value],
    preferences_json: Option<&str>,
    session_json: Option<&str>,
) -> Result<bool, String> {
    let marker_path = root.join(MIGRATION_FILE_NAME);
    if marker_path.is_file() {
        return Ok(false);
    }

    let mut migrated_documents: usize = 0;
    for document in documents {
        let Some((id, _)) = extract_document_meta(document) else {
            continue;
        };
        let path = document_path(root, id);
        if path.exists() {
            continue;
        }
        let bytes =
            serde_json::to_vec(document).map_err(|_| "native-internal-failed".to_owned())?;
        if bytes.len() > MAX_DOCUMENT_BYTES {
            continue;
        }
        write_atomic(&path, &bytes).map_err(|_| "storage-write-failed".to_owned())?;
        migrated_documents += 1;
    }

    let migrated_recoveries = append_recoveries_to_disk(root, recoveries)?;

    if let Some(prefs) = preferences_json {
        let path = root.join(PREFERENCES_FILE_NAME);
        if !path.exists() {
            if let Err(code) = write_kv_to_disk(root, "preferences", prefs) {
                tracing::warn!(
                    event = "workspace_migration_kv_failed",
                    key = "preferences",
                    reason_code = code.as_str(),
                );
            }
        }
    }
    if let Some(session) = session_json {
        let path = root.join(SESSION_FILE_NAME);
        if !path.exists() {
            if let Err(code) = write_kv_to_disk(root, "session", session) {
                tracing::warn!(
                    event = "workspace_migration_kv_failed",
                    key = "session",
                    reason_code = code.as_str(),
                );
            }
        }
    }

    let marker = serde_json::json!({
        "version": MIGRATION_SCHEMA_VERSION,
        "migratedDocuments": migrated_documents,
        "migratedRecoveries": migrated_recoveries,
    });
    let marker_bytes =
        serde_json::to_vec_pretty(&marker).map_err(|_| "native-internal-failed".to_owned())?;
    write_atomic(&marker_path, &marker_bytes).map_err(|_| "storage-write-failed".to_owned())?;
    Ok(true)
}

#[derive(Default)]
struct WorkspaceInner {
    root: Option<PathBuf>,
}

/// Tauri 托管态的桌面原生工作区存储。
#[derive(Default)]
pub struct WorkspaceStore {
    inner: Mutex<WorkspaceInner>,
}

impl WorkspaceStore {
    /// 挂载 `<app_local_data_dir>/workspace/` 并同步读取首帧引导快照（偏好与会话）。
    pub fn attach_store(&self, root: PathBuf) -> WorkspaceBootstrap {
        let bootstrap = WorkspaceBootstrap {
            preferences: read_bounded_json_string(&root.join(PREFERENCES_FILE_NAME), MAX_KV_BYTES),
            session: read_bounded_json_string(&root.join(SESSION_FILE_NAME), MAX_KV_BYTES),
        };
        if let Ok(mut guard) = self.inner.lock() {
            guard.root = Some(root);
        }
        bootstrap
    }

    fn with_root<T>(&self, f: impl FnOnce(&Path) -> Result<T, String>) -> Result<T, String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "native-internal-failed".to_owned())?;
        let Some(root) = guard.root.as_deref() else {
            return Err("storage-unreadable".to_owned());
        };
        f(root)
    }
}

#[tauri::command]
pub(crate) async fn load_native_workspace(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
) -> Result<WorkspaceLoadPayload, NativeFailure> {
    in_blocking_command_span(
        WebCommand::LoadNativeWorkspace,
        &webview,
        call_id,
        move |started, command| {
            let store = app.state::<WorkspaceStore>();
            let result = store.with_root(load_workspace_from_disk);
            log_command_result(command, started, &result);
            result
        },
    )
    .await
}

#[tauri::command]
pub(crate) async fn save_native_document(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    document: serde_json::Value,
    call_id: Option<String>,
) -> Result<(), NativeFailure> {
    in_blocking_command_span(
        WebCommand::SaveNativeDocument,
        &webview,
        call_id,
        move |started, command| {
            let store = app.state::<WorkspaceStore>();
            let result = store.with_root(|root| save_document_to_disk(root, &document));
            log_command_result(command, started, &result);
            result
        },
    )
    .await
}

/// 永久删除原生文档并联动移除对应的本地文件绑定账本条目，避免双存储裂脑。
/// `to_trash` 勾选时把关联源文件移入系统回收站：路径由原生侧按文档 ID 自己解析（账本管绑定的事实）。
#[tauri::command]
pub(crate) async fn delete_native_document(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    document_id: String,
    to_trash: Option<bool>,
    call_id: Option<String>,
) -> Result<(), NativeFailure> {
    in_blocking_command_span(
        WebCommand::DeleteNativeDocument,
        &webview,
        call_id,
        move |started, command| {
            let store = app.state::<WorkspaceStore>();
            let access = app.state::<FileAccess>();
            let trash = to_trash.unwrap_or(false);
            let result = store.with_root(|root| {
                delete_document_artifacts(root, &access, &document_id, trash, |path| {
                    trash::delete(path).map_err(|_| "storage-write-failed".to_owned())
                })
            });
            log_command_result(command, started, &result);
            result
        },
    )
    .await
}

#[tauri::command]
pub(crate) async fn list_native_recoveries(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
) -> Result<Vec<serde_json::Value>, NativeFailure> {
    in_blocking_command_span(
        WebCommand::ListNativeRecoveries,
        &webview,
        call_id,
        move |started, command| {
            let store = app.state::<WorkspaceStore>();
            let result = store.with_root(read_recoveries_from_disk);
            log_command_result(command, started, &result);
            result
        },
    )
    .await
}

#[tauri::command]
pub(crate) async fn clear_native_recoveries(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
) -> Result<(), NativeFailure> {
    in_blocking_command_span(
        WebCommand::ClearNativeRecoveries,
        &webview,
        call_id,
        move |started, command| {
            let store = app.state::<WorkspaceStore>();
            let result = store.with_root(clear_recoveries_on_disk);
            log_command_result(command, started, &result);
            result
        },
    )
    .await
}

#[tauri::command]
pub(crate) async fn import_native_workspace(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    documents: Vec<serde_json::Value>,
    recoveries: Vec<serde_json::Value>,
    preferences_json: Option<String>,
    session_json: Option<String>,
    call_id: Option<String>,
) -> Result<bool, NativeFailure> {
    in_blocking_command_span(
        WebCommand::ImportNativeWorkspace,
        &webview,
        call_id,
        move |started, command| {
            let store = app.state::<WorkspaceStore>();
            let result = store.with_root(|root| {
                import_workspace_to_disk(
                    root,
                    &documents,
                    &recoveries,
                    preferences_json.as_deref(),
                    session_json.as_deref(),
                )
            });
            log_command_result(command, started, &result);
            result
        },
    )
    .await
}

#[tauri::command]
pub(crate) async fn write_native_workspace_kv(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    key: String,
    value_json: String,
    call_id: Option<String>,
) -> Result<(), NativeFailure> {
    in_blocking_command_span(
        WebCommand::WriteNativeWorkspaceKv,
        &webview,
        call_id,
        move |started, command| {
            let store = app.state::<WorkspaceStore>();
            let result = store.with_root(|root| write_kv_to_disk(root, &key, &value_json));
            log_command_result(command, started, &result);
            result
        },
    )
    .await
}

fn log_command_result<T>(command: &str, started: std::time::Instant, result: &Result<T, String>) {
    match result {
        Ok(_) => tracing::info!(
            event = "operation_result",
            result = "ok",
            command = command,
            elapsed_ms = started.elapsed().as_millis(),
        ),
        Err(code) => tracing::warn!(
            event = "operation_result",
            result = "error",
            command = command,
            reason_code = code.as_str(),
            elapsed_ms = started.elapsed().as_millis(),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_doc(id: &str, revision: u64, markdown: &str) -> serde_json::Value {
        serde_json::json!({
            "schemaVersion": 1,
            "id": id,
            "revision": revision,
            "markdown": markdown,
        })
    }

    #[test]
    fn save_load_revision_guard_and_delete_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");

        let v1 = sample_doc("doc_alpha", 1, "# Alpha");
        save_document_to_disk(&root, &v1).unwrap();
        let loaded = load_workspace_from_disk(&root).unwrap();
        assert_eq!(loaded.documents, vec![v1.clone()]);
        assert!(!loaded.migrated);
        assert!(loaded.warnings.is_empty());

        // Newer revision succeeds; stale revision is rejected while preserving v2.
        let v2 = sample_doc("doc_alpha", 2, "# Alpha v2");
        save_document_to_disk(&root, &v2).unwrap();
        assert_eq!(
            save_document_to_disk(&root, &v1),
            Err("storage-write-failed".to_owned())
        );
        assert_eq!(load_workspace_from_disk(&root).unwrap().documents, vec![v2]);

        // Delete removes document cleanly and is idempotent on missing IDs.
        delete_document_from_disk(&root, "doc_alpha").unwrap();
        delete_document_from_disk(&root, "doc_alpha").unwrap();
        assert!(load_workspace_from_disk(&root)
            .unwrap()
            .documents
            .is_empty());
    }

    /// 回收站删除的确定性替身：把文件移出原位（记录去向），不碰系统回收站。
    fn fake_trash_mover(destination: &Path) -> impl Fn(&Path) -> Result<(), String> {
        let destination = destination.to_path_buf();
        move |path: &Path| {
            std::fs::rename(path, &destination).map_err(|_| "storage-write-failed".to_owned())
        }
    }

    #[test]
    fn trash_delete_resolves_the_source_file_from_the_live_grant() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");
        let ledger = dir.path().join("bindings.json");
        let access = FileAccess::with_binding_store(ledger);

        let v1 = sample_doc("doc_trash", 1, "# Trash me");
        save_document_to_disk(&root, &v1).unwrap();

        let source = dir.path().join("report.md");
        std::fs::write(&source, b"# report").unwrap();

        // 活着的绑定（授权表挂着这份文档）：路径从授权表解析出来。
        let key = access.grant(source.clone(), true).unwrap().key;
        access
            .persist_binding(&key, "doc_trash", "markdown", None)
            .unwrap();
        let destination = dir.path().join("trashed-from-grant.md");
        assert_eq!(
            delete_document_artifacts(
                &root,
                &access,
                "doc_trash",
                true,
                fake_trash_mover(&destination),
            ),
            Ok(())
        );
        assert!(!source.exists());
        assert!(destination.exists());
        assert!(!document_path(&root, "doc_trash").exists());
    }

    #[test]
    fn trash_delete_still_finds_the_file_after_the_tab_was_closed() {
        // 关掉标签页的状态：授权已放（这里根本不签发）、账本条目还在。
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");
        let ledger = dir.path().join("bindings.json");
        let access = FileAccess::with_binding_store(ledger);

        let v1 = sample_doc("doc_closed", 1, "# Closed tab");
        save_document_to_disk(&root, &v1).unwrap();

        let source = dir.path().join("closed.md");
        std::fs::write(&source, b"# closed").unwrap();
        access.seed_ledger_binding("doc_closed", source.clone());

        let destination = dir.path().join("trashed-from-ledger.md");
        assert_eq!(
            delete_document_artifacts(
                &root,
                &access,
                "doc_closed",
                true,
                fake_trash_mover(&destination),
            ),
            Ok(())
        );
        assert!(!source.exists());
        assert!(destination.exists());
        assert!(!document_path(&root, "doc_closed").exists());
    }

    #[test]
    fn trash_delete_without_a_bound_file_only_clears_the_record() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");
        let ledger = dir.path().join("bindings.json");
        let access = FileAccess::with_binding_store(ledger);

        let v1 = sample_doc("doc_unbound", 1, "# No file");
        save_document_to_disk(&root, &v1).unwrap();

        // 从未关联文件的文档：没有回收站预期 ⇒⇒ 无事可做，记录照删（不是失败）。
        let destination = dir.path().join("never.md");
        assert_eq!(
            delete_document_artifacts(
                &root,
                &access,
                "doc_unbound",
                true,
                fake_trash_mover(&destination),
            ),
            Ok(())
        );
        assert!(!destination.exists());
        assert!(!document_path(&root, "doc_unbound").exists());
    }

    #[test]
    fn delete_without_trash_keeps_source_file_and_clears_record() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");
        let ledger = dir.path().join("bindings.json");
        let access = FileAccess::with_binding_store(ledger);

        let v1 = sample_doc("doc_plain", 1, "# Plain");
        save_document_to_disk(&root, &v1).unwrap();

        let source = dir.path().join("keep.md");
        std::fs::write(&source, b"# keep").unwrap();
        let key = access.grant(source.clone(), true).unwrap().key;
        access
            .persist_binding(&key, "doc_plain", "markdown", None)
            .unwrap();

        // 不勾回收站：源文件原样保留，记录与绑定照删（与 1.0.0 的行为一致）。
        assert_eq!(
            delete_document_artifacts(
                &root,
                &access,
                "doc_plain",
                false,
                fake_trash_mover(&dir.path().join("never.md")),
            ),
            Ok(())
        );
        assert!(source.exists());
        assert!(!document_path(&root, "doc_plain").exists());
        assert!(!dir.path().join("never.md").exists());
    }

    #[test]
    fn corrupted_document_is_quarantined_into_recoveries_without_blocking_valid_siblings() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");

        let valid = sample_doc("doc_good", 1, "# Good");
        save_document_to_disk(&root, &valid).unwrap();
        std::fs::write(root.join(DOCUMENTS_DIR_NAME).join("broken.json"), b"{bad").unwrap();

        let loaded = load_workspace_from_disk(&root).unwrap();
        assert_eq!(loaded.documents, vec![valid]);
        assert_eq!(loaded.warnings.len(), 1);

        let recoveries = read_recoveries_from_disk(&root).unwrap();
        assert_eq!(recoveries.len(), 1);
        assert_eq!(recoveries[0]["key"], "markflow-recovery:native:broken.json");

        clear_recoveries_on_disk(&root).unwrap();
        assert!(read_recoveries_from_disk(&root).unwrap().is_empty());
    }

    #[test]
    fn idempotent_first_run_migration_imports_once_and_preserves_existing_native_docs() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");

        // Pre-existing native document must not be overwritten during migration.
        let native_doc = sample_doc("doc_1", 5, "# Native newer");
        save_document_to_disk(&root, &native_doc).unwrap();

        let legacy_docs = vec![
            sample_doc("doc_1", 1, "# Legacy older"),
            sample_doc("doc_2", 3, "# Legacy second"),
        ];
        let legacy_recoveries = vec![serde_json::json!({
            "key": "markflow-recovery:legacy:1",
            "source": "indexedDB:1",
            "capturedAt": "2026-12-20T00:00:00.000Z",
            "reason": "legacy corrupted",
            "raw": {"broken": true},
            "persistence": "persisted",
        })];
        let prefs = r#"{"version":1,"softWrap":false}"#;
        let session = r#"{"version":1,"openDocumentIds":["doc_2"]}"#;

        let first_imported = import_workspace_to_disk(
            &root,
            &legacy_docs,
            &legacy_recoveries,
            Some(prefs),
            Some(session),
        )
        .unwrap();
        assert!(first_imported);

        // Second call is an idempotent no-op.
        let second_imported = import_workspace_to_disk(
            &root,
            &[sample_doc("doc_3", 1, "# Should not import")],
            &[],
            None,
            None,
        )
        .unwrap();
        assert!(!second_imported);

        let loaded = load_workspace_from_disk(&root).unwrap();
        assert!(loaded.migrated);
        assert_eq!(loaded.documents.len(), 2);
        let doc1 = loaded
            .documents
            .iter()
            .find(|doc| doc["id"] == "doc_1")
            .unwrap();
        assert_eq!(doc1["revision"], 5);
        assert_eq!(read_recoveries_from_disk(&root).unwrap().len(), 1);

        let store = WorkspaceStore::default();
        let bootstrap = store.attach_store(root);
        assert_eq!(bootstrap.preferences.as_deref(), Some(prefs));
        assert_eq!(bootstrap.session.as_deref(), Some(session));
    }

    #[test]
    fn kv_allowlist_and_bootstrap_page_script_work_safely() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");

        assert!(write_kv_to_disk(&root, "preferences", r#"{"version":1}"#).is_ok());
        assert!(write_kv_to_disk(&root, "session", r#"{"version":1}"#).is_ok());
        assert_eq!(
            write_kv_to_disk(&root, "../evil", r#"{"version":1}"#),
            Err("app-internal-failed".to_owned())
        );
        assert_eq!(
            write_kv_to_disk(&root, "preferences", "{not json"),
            Err("app-internal-failed".to_owned())
        );

        let script = WorkspaceBootstrap {
            preferences: Some(r#"{"version":1}"#.to_owned()),
            session: None,
        }
        .page_script();
        assert!(script.contains("__MARKFLOW_WORKSPACE_BOOTSTRAP__"));
        assert!(script.contains("Object.freeze("));
    }

    #[test]
    fn bounded_json_reader_rejects_oversized_files_and_backup_failure_warns_honestly() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("workspace");

        let valid = sample_doc("doc_valid", 1, "# Valid");
        save_document_to_disk(&root, &valid).unwrap();
        std::fs::write(root.join(DOCUMENTS_DIR_NAME).join("bad.json"), b"{broken").unwrap();

        // Replace recoveries.json with a directory so backup persistence fails cleanly.
        std::fs::create_dir(root.join(RECOVERIES_FILE_NAME)).unwrap();
        let loaded = load_workspace_from_disk(&root).unwrap();
        assert_eq!(loaded.documents, vec![valid]);
        assert_eq!(loaded.warnings.len(), 1);
        assert!(loaded.warnings[0].contains("备份写入失败"));
        assert!(!loaded.warnings[0].contains("已保留备份"));

        // Oversized KV JSON is rejected without loading unbounded bytes.
        let big_path = root.join("oversized.json");
        let big_payload = format!(r#"{{"pad":"{}"}}"#, "x".repeat(64));
        std::fs::write(&big_path, big_payload).unwrap();
        assert!(read_bounded_json_string(&big_path, 32).is_none());
        assert!(read_bounded_json_string(&big_path, 128).is_some());
    }
}

//! 本地文件关联的持久化账本（仅驻留原生侧，路径与摘要不出 Rust）。
//!
//! 职责：把 `document_id <-> (path, source_format, digest, last_synced_revision)` 以版本化
//! JSON 原子落盘到用户级应用数据目录；账本缺失或损坏时记录警告并降级为空表，不阻断启动。

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::io::Write;
use std::path::{Path, PathBuf};

use super::access::canonical_name;
use super::io::io_error;

const STORE_VERSION: u32 = 1;

/// 一条持久化的文档-本地文件关联记录。
///
/// 仅在原生侧读写，绝不直接序列化回前端（前端只接收不透明的 `key` 与 `reference`）。
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(super) struct PersistedBinding {
    pub document_id: String,
    pub path: PathBuf,
    pub source_format: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub digest: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_synced_revision: Option<u64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BindingLedgerFile {
    version: u32,
    bindings: Vec<PersistedBinding>,
}

/// 合法的源格式封闭词表（与前端 `SourceFormat` 对齐）。
pub(super) fn is_valid_source_format(format: &str) -> bool {
    matches!(format, "markdown" | "editable-html")
}

/// 校验并按 `document_id` 与规范路径去重（保留最后一条有效记录）。
fn normalize_entries(raw: Vec<PersistedBinding>) -> Vec<PersistedBinding> {
    let mut seen_docs = HashSet::new();
    let mut seen_paths = HashSet::new();
    let mut kept = Vec::new();
    for entry in raw.into_iter().rev() {
        if entry.document_id.is_empty()
            || entry.path.as_os_str().is_empty()
            || !is_valid_source_format(&entry.source_format)
        {
            continue;
        }
        let canonical = canonical_name(&entry.path);
        if !seen_docs.insert(entry.document_id.clone()) || !seen_paths.insert(canonical) {
            continue;
        }
        kept.push(entry);
    }
    kept.reverse();
    kept
}

/// 从磁盘读取关联账本；文件不存在、版本不匹配或 JSON 损坏时降级为空表。
pub(super) fn load_bindings(path: &Path) -> Vec<PersistedBinding> {
    let raw = match std::fs::read_to_string(path) {
        Ok(content) => content,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Vec::new(),
        Err(error) => {
            tracing::warn!(
                event = "binding_ledger_degraded",
                reason = "read_failed",
                error = %error,
            );
            return Vec::new();
        }
    };
    let parsed: BindingLedgerFile = match serde_json::from_str(&raw) {
        Ok(file) => file,
        Err(error) => {
            tracing::warn!(
                event = "binding_ledger_degraded",
                reason = "invalid_json",
                error = %error,
            );
            return Vec::new();
        }
    };
    if parsed.version != STORE_VERSION {
        tracing::warn!(
            event = "binding_ledger_degraded",
            reason = "unsupported_version",
            version = parsed.version,
        );
        return Vec::new();
    }
    normalize_entries(parsed.bindings)
}

/// 将关联账本原子写入磁盘（同目录临时文件 + `sync_all` + `persist` + `sync_dir`）。
pub(super) fn save_bindings(path: &Path, bindings: &[PersistedBinding]) -> Result<(), String> {
    let Some(parent) = path.parent() else {
        return Err("native-internal-failed".into());
    };
    std::fs::create_dir_all(parent).map_err(|e| io_error(&e))?;
    let payload = BindingLedgerFile {
        version: STORE_VERSION,
        bindings: normalize_entries(bindings.to_vec()),
    };
    let Ok(bytes) = serde_json::to_vec_pretty(&payload) else {
        return Err("native-internal-failed".into());
    };
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|e| io_error(&e))?;
    temp.write_all(&bytes).map_err(|e| io_error(&e))?;
    temp.as_file().sync_all().map_err(|e| io_error(&e))?;
    temp.persist(path).map_err(|e| io_error(&e.error))?;
    crate::platform::fs_permissions::sync_dir(parent);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_or_corrupted_ledger_degrades_to_empty() {
        let dir = tempfile::tempdir().unwrap();
        let ledger = dir.path().join("file-bindings.json");
        assert!(load_bindings(&ledger).is_empty());

        std::fs::write(&ledger, b"{not valid json").unwrap();
        assert!(load_bindings(&ledger).is_empty());

        std::fs::write(&ledger, br#"{"version":99,"bindings":[]}"#).unwrap();
        assert!(load_bindings(&ledger).is_empty());
    }

    #[test]
    fn save_and_load_round_trip_deduplicates_by_document_and_canonical_path() {
        let dir = tempfile::tempdir().unwrap();
        let ledger = dir.path().join("nested").join("file-bindings.json");
        let a = dir.path().join("a.md");
        let b = dir.path().join("b.html");
        std::fs::write(&a, b"# A").unwrap();
        std::fs::write(&b, b"<p>B</p>").unwrap();

        let entries = vec![
            PersistedBinding {
                document_id: "doc-old".into(),
                path: a.clone(),
                source_format: "markdown".into(),
                digest: Some("1111".into()),
                last_synced_revision: Some(1),
            },
            PersistedBinding {
                document_id: "doc-new".into(),
                path: a,
                source_format: "markdown".into(),
                digest: Some("2222".into()),
                last_synced_revision: Some(3),
            },
            PersistedBinding {
                document_id: "doc-html".into(),
                path: b.clone(),
                source_format: "editable-html".into(),
                digest: Some("3333".into()),
                last_synced_revision: Some(5),
            },
            PersistedBinding {
                document_id: "doc-bad".into(),
                path: b,
                source_format: "unknown".into(),
                digest: None,
                last_synced_revision: None,
            },
        ];

        save_bindings(&ledger, &entries).unwrap();
        let loaded = load_bindings(&ledger);
        assert_eq!(loaded.len(), 2);
        assert_eq!(loaded[0].document_id, "doc-new");
        assert_eq!(loaded[0].digest.as_deref(), Some("2222"));
        assert_eq!(loaded[0].last_synced_revision, Some(3));
        assert_eq!(loaded[1].document_id, "doc-html");
        assert_eq!(loaded[1].source_format, "editable-html");
    }
}

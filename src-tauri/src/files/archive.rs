//! 原生流式 ZIP 清单执行器（《原生执行器端口与双端演进契约》§3）。
//!
//! **模型**：消费前端引擎产出的中立归档清单（`utf8` / `bytes` / `authorized-resource`），
//! 在原生层直接流式写出同目录临时文件并原子提交到已授权的目标写入句柄；
//! 遇到 `authorized-resource` 时复用 `resource::read` 路径守卫直读磁盘装包，字节不跨 IPC ✓。
//! **安全红线**：路径不出原生层、独立复核归档相对路径、复用写入字节上限、任意失败自动回滚临时文件 ✓。

use std::collections::HashSet;
use std::io::BufWriter;

use base64::Engine as _;
use serde::Deserialize;

use crate::commands::WebCommand;
use crate::zip_writer::{
    validate_archive_path, StreamingZipWriter, ZipWriteError, MAX_ARCHIVE_ENTRIES,
};

use tauri::Manager;

use super::access::FileAccess;
use super::io::{io_error, FILE_TOO_LARGE};
use super::ipc::{in_blocking_command_span, NativeFailure};
use super::resource;
use super::WRITE_LIMIT;

/// 归档条目的内容来源（与前端 `ArchiveEntrySource` 契约 1:1 对齐）。
#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum ArchiveEntrySourceInput {
    Utf8 {
        text: String,
    },
    Bytes {
        #[serde(rename = "dataBase64")]
        data_base64: String,
    },
    AuthorizedResource {
        #[serde(rename = "documentKey")]
        document_key: String,
        #[serde(rename = "relativePath")]
        relative_path: String,
    },
}

/// 单条归档清单项（与前端 `ArchiveManifestEntry` 契约 1:1 对齐）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveManifestEntryInput {
    pub archive_path: String,
    pub source: ArchiveEntrySourceInput,
}

fn map_zip_error(error: ZipWriteError) -> String {
    match error {
        ZipWriteError::InvalidPayload => "invalid-payload".to_owned(),
        ZipWriteError::TooLarge => FILE_TOO_LARGE.to_owned(),
        ZipWriteError::Io(io_err) => io_error(&io_err),
    }
}

/// 预校验整份归档清单：非空、条数受限、路径合法且不重名，失败前不创建临时文件。
fn precheck_manifest(entries: &[ArchiveManifestEntryInput]) -> Result<(), String> {
    if entries.is_empty() || entries.len() > MAX_ARCHIVE_ENTRIES {
        return Err("invalid-payload".to_owned());
    }
    let mut seen = HashSet::with_capacity(entries.len());
    for entry in entries {
        validate_archive_path(&entry.archive_path).map_err(|_| "invalid-payload".to_owned())?;
        if !seen.insert(entry.archive_path.to_ascii_lowercase()) {
            return Err("invalid-payload".to_owned());
        }
    }
    Ok(())
}

/// 按已授权写入句柄流式组装 ZIP 并原子替换目标文件；任意失败回滚临时文件、原文件保持不变。
pub(super) fn write_manifest_to_target(
    access: &FileAccess,
    target_key: &str,
    entries: &[ArchiveManifestEntryInput],
    max_bytes: u64,
) -> Result<u64, String> {
    precheck_manifest(entries)?;
    let target_path = access.path_for_write(target_key)?;

    // 与 `io::commit_bytes` 同口径：拒绝替换符号链接或非普通文件目标。
    match std::fs::symlink_metadata(&target_path) {
        Ok(meta) if !meta.is_file() || meta.file_type().is_symlink() => {
            return Err("not-a-regular-target".to_owned());
        }
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
            return Err(io_error(&error));
        }
        _ => {}
    }
    let parent = target_path.parent().ok_or("invalid-target")?;
    let existing_mode = crate::platform::fs_permissions::existing_mode(&target_path);
    let temp = tempfile::NamedTempFile::new_in(parent).map_err(|error| io_error(&error))?;
    if let Some(mode) = existing_mode {
        crate::platform::fs_permissions::apply_mode(temp.as_file(), mode);
    }

    let total_bytes = {
        let mut writer = StreamingZipWriter::new(BufWriter::new(temp.as_file()), max_bytes);
        for entry in entries {
            match &entry.source {
                ArchiveEntrySourceInput::Utf8 { text } => {
                    writer
                        .add_entry(&entry.archive_path, text.as_bytes())
                        .map_err(map_zip_error)?;
                }
                ArchiveEntrySourceInput::Bytes { data_base64 } => {
                    let decoded = base64::engine::general_purpose::STANDARD
                        .decode(data_base64)
                        .map_err(|_| "invalid-payload".to_owned())?;
                    writer
                        .add_entry(&entry.archive_path, &decoded)
                        .map_err(map_zip_error)?;
                }
                ArchiveEntrySourceInput::AuthorizedResource {
                    document_key,
                    relative_path,
                } => {
                    let remaining = writer.remaining_payload_budget(&entry.archive_path);
                    let bytes =
                        resource::read(access, document_key, relative_path, Some(remaining))?;
                    writer
                        .add_entry(&entry.archive_path, &bytes)
                        .map_err(map_zip_error)?;
                }
            }
        }
        writer.finish().map_err(map_zip_error)?
    };

    temp.as_file()
        .sync_all()
        .map_err(|error| io_error(&error))?;
    temp.persist(&target_path)
        .map_err(|error| io_error(&error.error))?;
    crate::platform::fs_permissions::sync_dir(parent);
    Ok(total_bytes)
}

/// 桌面原生流式 ZIP 清单写入命令：受 `source_guard` 保护，在阻塞线程池中执行，完成后回收一次性保存授权。
#[tauri::command]
pub async fn write_native_zip_manifest(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    target_key: String,
    entries: Vec<ArchiveManifestEntryInput>,
) -> Result<u64, NativeFailure> {
    in_blocking_command_span(
        WebCommand::WriteNativeZipManifest,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
            let entry_count = entries.len();
            let max_bytes = u64::try_from(WRITE_LIMIT).unwrap_or(u64::MAX);
            let outcome = write_manifest_to_target(&access, &target_key, &entries, max_bytes);
            // 与 `print_native_pdf` 一致：导出目标授权用完即撤（成败都撤）。
            access.revoke(&target_key);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(total_bytes) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        entries = entry_count,
                        bytes = total_bytes,
                        elapsed_ms = elapsed,
                    );
                    Ok(total_bytes)
                }
                Err(code) => {
                    tracing::warn!(
                        event = "operation_result",
                        result = "error",
                        command = cmd,
                        reason_code = code,
                        elapsed_ms = elapsed,
                    );
                    Err(code)
                }
            }
        },
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_utf8_bytes_and_authorized_resource_into_valid_zip_atomically() {
        let dir = tempfile::tempdir().unwrap();
        let doc_path = dir.path().join("note.md");
        let img_dir = dir.path().join("images");
        std::fs::create_dir(&img_dir).unwrap();
        let img_path = img_dir.join("cover.png");
        std::fs::write(&doc_path, b"# Note").unwrap();
        std::fs::write(&img_path, b"\x89PNG\r\n\x1a\ncover").unwrap();
        let out_path = dir.path().join("bundle.zip");

        let access = FileAccess::default();
        let doc_grant = access.grant(doc_path, true).unwrap();
        let target_grant = access.grant(out_path.clone(), true).unwrap();

        let entries = vec![
            ArchiveManifestEntryInput {
                archive_path: "document.md".to_owned(),
                source: ArchiveEntrySourceInput::Utf8 {
                    text: "# Hello".to_owned(),
                },
            },
            ArchiveManifestEntryInput {
                archive_path: "assets/raw.bin".to_owned(),
                source: ArchiveEntrySourceInput::Bytes {
                    data_base64: base64::engine::general_purpose::STANDARD.encode(b"raw-data"),
                },
            },
            ArchiveManifestEntryInput {
                archive_path: "assets/cover.png".to_owned(),
                source: ArchiveEntrySourceInput::AuthorizedResource {
                    document_key: doc_grant.key,
                    relative_path: "images/cover.png".to_owned(),
                },
            },
        ];

        let total = write_manifest_to_target(&access, &target_grant.key, &entries, 1024 * 1024)
            .expect("zip manifest write should succeed");
        let written = std::fs::read(&out_path).unwrap();
        assert_eq!(total, u64::try_from(written.len()).unwrap());
        assert_eq!(&written[0..4], b"PK\x03\x04");
        let expected_png = b"\x89PNG\r\n\x1a\ncover";
        assert!(written
            .windows(expected_png.len())
            .any(|w| w == expected_png));
        // 确认目录内没有遗留临时文件。
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 3);
    }

    #[test]
    fn rejects_path_traversal_and_duplicates_without_touching_existing_target() {
        let dir = tempfile::tempdir().unwrap();
        let out_path = dir.path().join("existing.zip");
        std::fs::write(&out_path, b"original-intact").unwrap();

        let access = FileAccess::default();
        let target_grant = access.grant(out_path.clone(), true).unwrap();

        let traversal = vec![ArchiveManifestEntryInput {
            archive_path: "../escape.txt".to_owned(),
            source: ArchiveEntrySourceInput::Utf8 {
                text: "bad".to_owned(),
            },
        }];
        assert_eq!(
            write_manifest_to_target(&access, &target_grant.key, &traversal, 1024 * 1024)
                .unwrap_err(),
            "invalid-payload"
        );
        assert_eq!(std::fs::read(&out_path).unwrap(), b"original-intact");

        let duplicates = vec![
            ArchiveManifestEntryInput {
                archive_path: "a.txt".to_owned(),
                source: ArchiveEntrySourceInput::Utf8 {
                    text: "1".to_owned(),
                },
            },
            ArchiveManifestEntryInput {
                archive_path: "A.txt".to_owned(),
                source: ArchiveEntrySourceInput::Utf8 {
                    text: "2".to_owned(),
                },
            },
        ];
        assert_eq!(
            write_manifest_to_target(&access, &target_grant.key, &duplicates, 1024 * 1024)
                .unwrap_err(),
            "invalid-payload"
        );
        assert_eq!(std::fs::read(&out_path).unwrap(), b"original-intact");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn rolls_back_temp_file_and_preserves_target_when_resource_fails_or_exceeds_limit() {
        let dir = tempfile::tempdir().unwrap();
        let doc_path = dir.path().join("note.md");
        let out_path = dir.path().join("bundle.zip");
        std::fs::write(&doc_path, b"# Note").unwrap();
        std::fs::write(&out_path, b"keep-me").unwrap();

        let access = FileAccess::default();
        let doc_grant = access.grant(doc_path, true).unwrap();
        let target_grant = access.grant(out_path.clone(), true).unwrap();

        // 1. 授权资源越界（`../outside.png`）应失败并回滚临时文件。
        let escaping_resource = vec![
            ArchiveManifestEntryInput {
                archive_path: "document.md".to_owned(),
                source: ArchiveEntrySourceInput::Utf8 {
                    text: "ok".to_owned(),
                },
            },
            ArchiveManifestEntryInput {
                archive_path: "assets/bad.png".to_owned(),
                source: ArchiveEntrySourceInput::AuthorizedResource {
                    document_key: doc_grant.key,
                    relative_path: "../outside.png".to_owned(),
                },
            },
        ];
        assert_eq!(
            write_manifest_to_target(&access, &target_grant.key, &escaping_resource, 1024 * 1024)
                .unwrap_err(),
            "resource-out-of-bounds"
        );
        assert_eq!(std::fs::read(&out_path).unwrap(), b"keep-me");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 2);

        // 2. 超出写入上限应失败、原文件不变且不遗留临时文件。
        let oversized = vec![ArchiveManifestEntryInput {
            archive_path: "big.txt".to_owned(),
            source: ArchiveEntrySourceInput::Utf8 {
                text: "x".repeat(512),
            },
        }];
        assert_eq!(
            write_manifest_to_target(&access, &target_grant.key, &oversized, 256).unwrap_err(),
            FILE_TOO_LARGE
        );
        assert_eq!(std::fs::read(&out_path).unwrap(), b"keep-me");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 2);
    }
}

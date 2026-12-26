//! 字节层：读取、解码、条件提交与相关错误映射。
//!
//! **模型**：这一层只碰字节 ✓——读一份 ✓、解成文本 ✓、按期望摘要写回 ✓；
//! **它不知道授权是什么** ✓ ⇒ ⇒ 要复核哪一份，由上面给进来 ✓。
//! **依赖方向**：这一层不依赖任何人 ✓ ⇒ ⇒ 不依赖 access ✓ ⇒ ⇒ 不依赖命令层 ✓。
//! **不归它管**：授权 ✓、状态 ✓ ⇒ ⇒ 那些在 access 里 ✓。

use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;

use super::{READ_LIMIT, WRITE_LIMIT};

/// **超过大小上限**这一类的机器码 ✓：一处定义 ✓ ⇒ ⇒ 命令体据此把上限带出去 ✓。
pub(super) const FILE_TOO_LARGE: &str = "file-too-large";
/// 超大文件（> READ_LIMIT）冲突基线指纹仅读取的头部字节数，避免全量读盘撑爆内存。
const OVERSIZED_FINGERPRINT_HEAD_BYTES: u64 = 64 * 1024;

/// **Windows 的锁** ✓ ⇒⇒ 共享冲突 ✓ 与锁冲突 ✓ ⇒⇒ 那两个机器码 ✓ ⇒⇒⇒④
///
/// **它们在 Rust 里落成"未归类"** ✓ ⇒⇒ ⇒④
/// ⇒⇒ ⇒□ 于是那条"在、但写不进去 ⇒⇒ 建议另存"的状态在 Windows 上从来没到过 ⇒□ ⇒□ ⇒□
#[cfg(target_os = "windows")]
fn is_sharing_violation(error: &std::io::Error) -> bool {
    // ERROR_SHARING_VIOLATION = 32 ✓、ERROR_LOCK_VIOLATION = 33 ✓ ⇒⇒⇒④
    matches!(error.raw_os_error(), Some(32) | Some(33))
}

/// **别的平台没有那一类** ✓ ⇒⇒ ⇒④
#[cfg(not(target_os = "windows"))]
fn is_sharing_violation(_: &std::io::Error) -> bool {
    false
}

/// IO 失败按原因细分 ✓：UI 要能区分"文件被移走"与"磁盘写不进去"（§9）。
/// 目标不存在 / 权限不足 / 其余，各有自己的机器码 ✓。
pub(super) fn io_error(error: &std::io::Error) -> String {
    // **被别的进程占着** ✓ ⇒⇒ 那是"写不进去" ✓ ⇒⇒ 不是"磁盘坏了" ✓ ⇒⇒⇒④
    if is_sharing_violation(error) {
        return "native-permission-denied".into();
    }
    match error.kind() {
        std::io::ErrorKind::NotFound => "native-target-missing".into(),
        std::io::ErrorKind::PermissionDenied => "native-permission-denied".into(),
        _ => "native-io-failed".into(),
    }
}

/// **读到的内容与它的版本** ✓：一次读，两样东西 ✓。
///
/// **摘要算的就是应用拿到的那份字节** ✓ ⇒ ⇒ 记下来的就是"应用手上那一版" ✓
/// ⇒ ⇒ 不是另读一遍 ✓（§3.4 ✓）。
#[derive(Debug)]
pub struct ReadContent {
    /// 应用拿到的那份文本 ✓。
    pub text: String,
    /// 那份字节的摘要 ✓：**留在原生侧** ✓ ⇒ ⇒ 应用侧拿不到这个值 ✓。
    pub digest: String,
}

/// **读原始字节** ✓：上限与失败原因照旧 ✓。
pub fn read_bytes(path: &Path) -> Result<Vec<u8>, String> {
    let file = File::open(path).map_err(|e| io_error(&e))?;
    if !file.metadata().map_err(|e| io_error(&e))?.is_file() {
        return Err("not-a-file".into());
    }
    let mut bytes = Vec::new();
    file.take(READ_LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| io_error(&e))?;
    if bytes.len() as u64 > READ_LIMIT {
        return Err(FILE_TOO_LARGE.into());
    }
    Ok(bytes)
}

/// 字节按文本解 ✓：严格 UTF-8 ✓，只去开头的 BOM ✓（与 Web 的 TextDecoder 一致 ✓）。
fn decode_text(bytes: Vec<u8>) -> Result<String, String> {
    let text = String::from_utf8(bytes).map_err(|_| "invalid-utf8".to_string())?;
    Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned())
}

/// **读一份文件** ✓：文本与版本一起 ✓ ⇒ ⇒ 摘要与内容出自同一次读 ✓。
pub fn read_content(path: &Path) -> Result<ReadContent, String> {
    let bytes = read_bytes(path)?;
    let digest = crate::hash::sha256_hex(&bytes);
    let text = decode_text(bytes)?;
    Ok(ReadContent { text, digest })
}

/// 计算磁盘目标的当前版本指纹：
/// - 体积在 `limit` 以内时与 `sha256_hex` 完全一致（64 位十六进制）；
/// - 超过 `limit` 时不整文件读入内存，而是基于文件长度、修改时间与前 64 KiB 摘要生成有界指纹，
///   既能可靠识别外部变更，也让用户在冲突确认后可以继续覆盖写回。
pub(super) fn target_fingerprint_with_limit(path: &Path, limit: u64) -> Result<String, String> {
    let file = File::open(path).map_err(|e| io_error(&e))?;
    let meta = file.metadata().map_err(|e| io_error(&e))?;
    let len = meta.len();
    if len <= limit {
        let mut bytes = Vec::new();
        file.take(limit.saturating_add(1))
            .read_to_end(&mut bytes)
            .map_err(|e| io_error(&e))?;
        if u64::try_from(bytes.len()).unwrap_or(u64::MAX) <= limit {
            return Ok(crate::hash::sha256_hex(&bytes));
        }
        let observed_len = u64::try_from(bytes.len()).unwrap_or(len);
        let head_limit = usize::try_from(OVERSIZED_FINGERPRINT_HEAD_BYTES).unwrap_or(64 * 1024);
        let head_hash = crate::hash::sha256_hex(&bytes[..bytes.len().min(head_limit)]);
        let mtime_nanos = meta
            .modified()
            .ok()
            .and_then(|modified| modified.duration_since(std::time::UNIX_EPOCH).ok())
            .map_or(0, |duration| duration.as_nanos());
        return Ok(format!(
            "oversized:{observed_len}:{mtime_nanos}:{head_hash}"
        ));
    }
    let mut head = Vec::new();
    file.take(OVERSIZED_FINGERPRINT_HEAD_BYTES)
        .read_to_end(&mut head)
        .map_err(|e| io_error(&e))?;
    let head_hash = crate::hash::sha256_hex(&head);
    let mtime_nanos = meta
        .modified()
        .ok()
        .and_then(|modified| modified.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |duration| duration.as_nanos());
    Ok(format!("oversized:{len}:{mtime_nanos}:{head_hash}"))
}
/// **写回一份文件** ✓：同目录临时文件 + rename ✓（原子替换 ✓）。
///
/// **复核在临时文件写完之后、最终替换之前** ✓ ⇒ ⇒ 检查与替换的间隔最短 ✓
/// ⇒ ⇒ 外部进程想插进来得挤进这两步之间 ✓。
///
/// **期望摘要是可选的** ✓ ⇒ ⇒ **不给**就是无条件写 ✓（新文件 ✓、另存为选的新目标 ✓）
/// ⇒ ⇒ **给了**就是"只在这个版本上写" ✓ ⇒ ⇒ 匹配才提交 ✓ ⇒ ⇒ 不匹配 ⇒ 清理临时文件 ✓
/// ⇒ ⇒ 报 `write-target-changed` ✓ ⇒ ⇒ **调用方自己决定下一步** ✓。
///
/// **目标允许不存在** ✓ ⇒ ⇒ **用户说了继续** ✓ ⇒ ⇒ **目标没了就创建它** ✓
/// ⇒ ⇒ **其余复核照旧** ✓ ⇒ ⇒ **目标还在却变了 ⇒ ⇒ 照样不写它** ✓ ⇒ ⇒ **复核没有变松** ✓（§6.1 ✓）。
pub fn commit_bytes(
    path: &Path,
    bytes: &[u8],
    expected: Option<&str>,
    allow_missing: bool,
) -> Result<(), String> {
    commit_bytes_with_limit(path, bytes, expected, allow_missing, READ_LIMIT)
}

pub(super) fn commit_bytes_with_limit(
    path: &Path,
    bytes: &[u8],
    expected: Option<&str>,
    allow_missing: bool,
    fingerprint_limit: u64,
) -> Result<(), String> {
    if bytes.len() > WRITE_LIMIT {
        return Err(FILE_TOO_LARGE.into());
    }
    // Reject symbolic links rather than silently replacing their directory entry.
    match std::fs::symlink_metadata(path) {
        Ok(meta) if !meta.is_file() || meta.file_type().is_symlink() => {
            return Err("not-a-regular-target".into())
        }
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(io_error(&e)),
        _ => {}
    }
    // **无变更跳过物理落盘** ✓（runtime-and-ui.md §6.5 ✓）：
    // 待写字节摘要与期望摘要一致时，复核磁盘现态仍等于期望摘要则直接返回 `Ok(())`——
    // 不建临时文件、不触碰磁盘 mtime；外部已改写或目标缺失仍照常由守卫拦住。
    if let Some(expected) = expected.filter(|exp| crate::hash::sha256_hex(bytes) == *exp) {
        match target_fingerprint_with_limit(path, fingerprint_limit) {
            Ok(current) if current == expected => return Ok(()),
            Ok(_) => return Err("write-target-changed".into()),
            Err(code) if code == "native-target-missing" && allow_missing => {}
            Err(code) => return Err(code),
        }
    }
    let parent = path.parent().ok_or("invalid-target")?;
    // The temporary file is created 0600; the target keeps its own permission bits.
    // **平台机制在 `platform` 里** ✓ ⇒ ⇒ 这里只说"要什么" ✓ ⇒ ⇒ 不说"怎么做" ✓。
    let existing_mode = crate::platform::fs_permissions::existing_mode(path);
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|e| io_error(&e))?;
    if let Some(mode) = existing_mode {
        crate::platform::fs_permissions::apply_mode(temp.as_file(), mode);
    }
    temp.write_all(bytes).map_err(|e| io_error(&e))?;
    temp.as_file().sync_all().map_err(|e| io_error(&e))?;
    // **临时文件已就位、还没替换** ✓ ⇒ ⇒ 这是复核的最后一刻 ✓。
    // **比对的是目标当前的摘要** ✓ ⇒ ⇒ 外部改过就答"变了" ✓ ⇒ ⇒ 不动它 ✓。
    if let Some(expected) = expected {
        match target_fingerprint_with_limit(path, fingerprint_limit) {
            Ok(current) => {
                if current != expected {
                    // **临时文件随这一句一起被丢掉** ✓ ⇒ ⇒ 目录不留残骸 ✓。
                    return Err("write-target-changed".into());
                }
            }
            // **目标没了而用户说了继续** ✓ ⇒ ⇒ **创建它** ✓ ⇒ ⇒ **复核照旧，只是这一支放行** ✓。
            Err(code) if code == "native-target-missing" && allow_missing => {}
            Err(code) => return Err(code),
        }
    }
    temp.persist(path).map_err(|e| io_error(&e.error))?;
    // The rename is only durable once the directory entry reaches the disk.
    crate::platform::fs_permissions::sync_dir(parent);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::shared_file_read_cases;
    use super::*;
    use std::io::Write;

    #[test]
    fn read_text_accepts_limit_and_rejects_one_byte_over() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("boundary.md");
        let mut file = File::create(&path).unwrap();
        #[expect(
            clippy::cast_possible_truncation,
            reason = "上限是 50MB，恒小于 32 位 usize 的上限"
        )]
        let limit = READ_LIMIT as usize;
        file.write_all(&vec![b'a'; limit]).unwrap();
        drop(file);
        assert_eq!(read_content(&path).unwrap().text.len() as u64, READ_LIMIT);
        let mut file = File::create(&path).unwrap();
        file.write_all(&vec![b'a'; limit + 1]).unwrap();
        drop(file);
        assert_eq!(read_content(&path).unwrap_err(), "file-too-large");
    }

    #[test]
    fn read_text_is_strict_utf8_and_removes_only_initial_bom() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("utf8.md");
        std::fs::write(&path, "\u{feff}中文🙂".as_bytes()).unwrap();
        assert_eq!(read_content(&path).unwrap().text, "中文🙂");
        std::fs::write(&path, [0xE4, 0xB8]).unwrap();
        assert_eq!(read_content(&path).unwrap_err(), "invalid-utf8");
        std::fs::write(&path, [0xC0, 0xAF]).unwrap();
        assert_eq!(read_content(&path).unwrap_err(), "invalid-utf8");
        std::fs::write(&path, [0xEF, 0xBB, 0xBF, b'x', 0xEF, 0xBB, 0xBF]).unwrap();
        assert_eq!(read_content(&path).unwrap().text, "x\u{feff}");
    }

    #[test]
    fn commit_bytes_replaces_exactly_and_keeps_directory_clean() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("saved.md");
        std::fs::write(&path, b"old bytes").unwrap();
        commit_bytes(&path, "新🙂内容".as_bytes(), None, false).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), "新🙂内容".as_bytes());
        let new_path = dir.path().join("new.md");
        commit_bytes(&new_path, b"new target", None, false).unwrap();
        assert_eq!(std::fs::read(&new_path).unwrap(), b"new target");
        let empty_path = dir.path().join("empty.md");
        std::fs::write(&empty_path, b"").unwrap();
        assert_eq!(read_content(&empty_path).unwrap().text, "");
        commit_bytes(&empty_path, b"", None, false).unwrap();
        assert_eq!(std::fs::read(&empty_path).unwrap(), b"");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 3);
    }

    #[test]
    fn failed_commit_preserves_existing_target_and_cleans_temporary_files() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("target-directory");
        std::fs::create_dir(&path).unwrap();
        std::fs::write(path.join("keep"), b"intact").unwrap();
        assert_eq!(
            commit_bytes(&path, b"replacement", None, false).unwrap_err(),
            "not-a-regular-target"
        );
        assert_eq!(std::fs::read(path.join("keep")).unwrap(), b"intact");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn size_limit_is_checked_before_creating_temporary_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("target.md");
        std::fs::write(&path, b"original").unwrap();
        assert_eq!(
            commit_bytes(&path, &vec![0; WRITE_LIMIT + 1], None, false).unwrap_err(),
            "file-too-large"
        );
        assert_eq!(std::fs::read(&path).unwrap(), b"original");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn a_missing_target_reads_as_target_missing() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("gone.md");
        assert_eq!(read_content(&path).unwrap_err(), "native-target-missing");
    }

    /// **契约测试：写出去的文件不扩大访问权限** ✓ ⇒ ⇒ 每个平台都跑这一条 ✓。
    ///
    /// **统一的是契约，不是机制** ✓：Unix 上答"mode 与目标原有的一样" ✓；
    /// Windows 上没有 mode 这个概念 ✓ ⇒ ⇒ 答"这一层不提供" ✓ ⇒ ⇒
    /// 但**两个平台都断言同一件事** ⇒ ⇒ 那就是"写出去之后目标仍按原来的方式可访问" ✓。
    #[test]
    fn a_write_keeps_the_permissions_the_target_had() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("mode.md");
        std::fs::write(&path, b"old").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        }
        let before = crate::platform::fs_permissions::existing_mode(&path);
        commit_bytes(&path, b"new", None, false).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"new");
        // **权限没有扩大** ✓：有 mode 的平台上 mode 不变 ✓；没有的平台上前后都是"没有" ✓。
        assert_eq!(
            crate::platform::fs_permissions::existing_mode(&path),
            before
        );
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o644);
        }
        // **写出去之后仍可读** ✓ ⇒ ⇒ 权限没有把文件锁死 ✓（两个平台都成立 ✓）。
        assert_eq!(std::fs::read(&path).unwrap(), b"new");
    }

    /// 同一批 UTF-8 / BOM 字节样本与浏览器侧产出一致结果（夹具：`tests/fixtures/file-read-cases.json`）。
    #[test]
    fn the_read_port_gives_the_same_result_as_the_browser_side() {
        let value = shared_file_read_cases();
        let cases = value["cases"].as_array().expect("cases must be an array");
        assert!(!cases.is_empty(), "the shared read cases must not be empty");
        for case in cases {
            let id = case["id"].as_str().expect("a case needs an id");
            let hex = case["bytes"].as_str().expect("a case needs bytes");
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("sample.md");
            std::fs::write(&path, decode_hex(hex)).unwrap();
            let outcome = read_content(&path);
            match case["expect"]["kind"].as_str() {
                Some("text") => {
                    let expected = case["expect"]["text"]
                        .as_str()
                        .expect("a text case needs text");
                    assert_eq!(
                        outcome.map(|content| content.text).unwrap_or_default(),
                        expected,
                        "case {id}"
                    );
                }
                Some("code") => {
                    let expected = case["expect"]["code"]
                        .as_str()
                        .expect("a code case needs code");
                    assert_eq!(outcome.unwrap_err(), expected, "case {id}");
                }
                other => panic!("a case needs an expectation, got {other:?}"),
            }
        }
    }

    /// 十六进制 ⇒ 字节 ✓。
    fn decode_hex(hex: &str) -> Vec<u8> {
        hex.as_bytes()
            .chunks(2)
            .map(|pair| {
                let text = std::str::from_utf8(pair).expect("hex pairs are ascii");
                u8::from_str_radix(text, 16).expect("hex pairs are hex")
            })
            .collect()
    }

    #[cfg(windows)]
    #[test]
    fn persist_failure_preserves_existing_file_and_cleans_temp_file() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("locked.md");
        std::fs::write(&path, b"original bytes").unwrap();
        let locked = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .share_mode(0x0000_0001 | 0x0000_0002) // deny FILE_SHARE_DELETE
            .open(&path)
            .unwrap();
        // 写不进被占用的文件 ⇒ IO 家族的码 ✓：具体归到"权限"还是"其余"，
        // 取决于操作系统对共享冲突的归类 ✓，这里只断言它是 IO 失败 ✓。
        let code = commit_bytes(&path, b"replacement", None, false).unwrap_err();
        assert!(
            code == "native-permission-denied" || code == "native-io-failed",
            "unexpected code {code}"
        );
        assert_eq!(std::fs::read(&path).unwrap(), b"original bytes");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
        drop(locked);
    }

    #[test]
    fn commit_bytes_skips_physical_write_when_digest_matches_expected_and_keeps_guards() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("unchanged.md");
        std::fs::write(&path, b"# Same content").unwrap();
        let expected = crate::hash::sha256_hex(b"# Same content");

        let mtime_before = std::fs::metadata(&path).unwrap().modified().unwrap();
        #[cfg(unix)]
        let ino_before = {
            use std::os::unix::fs::MetadataExt;
            std::fs::metadata(&path).unwrap().ino()
        };
        std::thread::sleep(std::time::Duration::from_millis(25));

        // 1. 待写字节与磁盘现态均等于 expected：跳过物理落盘，mtime 与 inode 均不变。
        commit_bytes(&path, b"# Same content", Some(&expected), false).unwrap();
        assert_eq!(
            std::fs::metadata(&path).unwrap().modified().unwrap(),
            mtime_before
        );
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            assert_eq!(std::fs::metadata(&path).unwrap().ino(), ino_before);
        }
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);

        // 2. 磁盘被外部改写：即便新字节等于 expected，仍必须报 write-target-changed。
        std::fs::write(&path, b"# Edited externally").unwrap();
        assert_eq!(
            commit_bytes(&path, b"# Same content", Some(&expected), false).unwrap_err(),
            "write-target-changed"
        );
        assert_eq!(std::fs::read(&path).unwrap(), b"# Edited externally");

        // 3. 磁盘目标被删：allow_missing = false 必须报缺失；allow_missing = true 允许重建。
        std::fs::remove_file(&path).unwrap();
        assert_eq!(
            commit_bytes(&path, b"# Same content", Some(&expected), false).unwrap_err(),
            "native-target-missing"
        );
        assert!(!path.exists());
        commit_bytes(&path, b"# Same content", Some(&expected), true).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"# Same content");
    }

    #[test]
    fn target_fingerprint_uses_sha256_within_limit_and_bounded_token_above_limit() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("fingerprinted.bin");
        std::fs::write(&path, b"hello").unwrap();
        assert_eq!(
            target_fingerprint_with_limit(&path, 16).unwrap(),
            crate::hash::sha256_hex(b"hello")
        );

        std::fs::write(&path, vec![b'X'; 64]).unwrap();
        let fp1 = target_fingerprint_with_limit(&path, 16).unwrap();
        assert!(fp1.starts_with("oversized:64:"));

        std::fs::write(&path, vec![b'Y'; 64]).unwrap();
        let fp2 = target_fingerprint_with_limit(&path, 16).unwrap();
        assert!(fp2.starts_with("oversized:64:"));
        assert_ne!(fp1, fp2);
    }
}

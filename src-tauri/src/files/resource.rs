//! 引用资源读取：以绑定目录为基准的受限读取（设计《本地资源支持》§5 ✓）。
//!
//! **模型**：这里拥有一件事 ✓——"文档里的相对引用 ⇒ 授权目录内的字节" ✓。
//! 基准目录**从文件授权派生**（`directory_of` ✓）⇒ ⇒ 目录授权随文件授权生灭 ✓：
//! 打开文件即授权其所在目录 ✓，放掉 / 作废 / 换绑即收回 ✓ ⇒⇒ 没有第二张要同步的表 ✓。
//! **必须成立** ✓：校验的对象与读取的对象是**同一个已打开的句柄** ✓ ⇒⇒
//! 只比较 realpath、或先查路径再按字符串重开，都不算数 ✓（§5 ✓）。
//! **统一的是语义，不是机制** ✓：每个平台用各自的机制实现"句柄的最终名字" ✓
//! ⇒⇒ 同一组断言在所有平台成立 ✓（M6-12 ✓：做不到语义的平台**明确不启用** ✓）。
//! **不归它管** ✓：引用是链接型还是嵌入型 ✓（角色分派在 `collectAssets` ✓）、
//! MIME 与签名校验 ✓（资产管线 ✓）、128 项 / 25MiB 的合计预算 ✓（调用方按剩余预算传入 ✓）。
//!
//! **依赖方向**：这一层 → access（取绑定路径 ✓）⇒ ⇒ access 不反过来依赖这一层 ✓。

use std::ffi::OsString;
use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use base64::Engine as _;

use super::access::{directory_of, FileAccess};
use super::io::{io_error, FILE_TOO_LARGE};
use super::RESOURCE_READ_LIMIT;

/// 这台机器有没有"句柄验证读取"这个能力 ✓（M6-12 ✓）。
///
/// 三个平台各有机制 ✓（Windows 取最终名 ✓、macOS 问 vnode ✓、Linux 走 procfs ✓）；
/// 其余平台**明确说没有** ✓ ⇒⇒ 不是"试试看失败" ✓ ⇒⇒ 前端按"资源不可用"处理 ✓。
pub const IS_AVAILABLE: bool = cfg!(any(
    target_os = "windows",
    target_os = "macos",
    target_os = "linux"
));

/// 越界 / 绝对引用 / 以 `..` 走出基准 ✓：同一类拒绝 ✓。
pub(super) const RESOURCE_OUT_OF_BOUNDS: &str = "resource-out-of-bounds";
/// 路径组件或目标本身是符号链接 / 重解析点 ✓（目录内指向目录内的链接也拒 ✓，§5 ✓）。
pub(super) const RESOURCE_LINK_REJECTED: &str = "resource-link-rejected";
/// 平台没有这个能力 ✓（能力缺席 ✓，不是降级实现 ✓，M6-12 ✓）。
pub(super) const RESOURCE_UNAVAILABLE: &str = "resource-read-unavailable";

/// **词法解析** ✓：把文档里的引用原文归一成相对分量 ✓，**只在词法层** ✓。
///
/// 绝对引用与以 `..` 走出基准的引用 ⇒⇒ 直接拒 ✓：净化器已丢弃绝对引用 ✓
/// ⇒⇒ 这里是**第二道** ✓ ⇒⇒ 前端漏过一条也读不到磁盘 ✓（§5 ✓、M6-8 ✓）。
/// `.` 与分量内的 `..` 照常归一 ✓ ⇒⇒ 与引用在文件系统上的词法语义一致 ✓。
fn resolve_parts(reference: &str) -> Result<Vec<OsString>, String> {
    if reference.is_empty() || reference.contains('\0') {
        return Err(RESOURCE_OUT_OF_BOUNDS.into());
    }
    let mut parts: Vec<OsString> = Vec::new();
    for component in Path::new(reference).components() {
        match component {
            Component::Normal(part) => parts.push(part.to_os_string()),
            Component::CurDir => {}
            // **`..` 走出基准** ✓ ⇒⇒ 基准以上不在授权范围 ✓（§5 ✓）。
            Component::ParentDir => {
                if parts.pop().is_none() {
                    return Err(RESOURCE_OUT_OF_BOUNDS.into());
                }
            }
            // **前缀与根** ✓ ⇒⇒ 绝对引用（含盘符相对的 `C:x` ✓）⇒⇒ 拒 ✓。
            Component::Prefix(_) | Component::RootDir => return Err(RESOURCE_OUT_OF_BOUNDS.into()),
        }
    }
    Ok(parts)
}

/// **这一段是不是链接** ✓：机制按平台不同 ✓ ⇒⇒ 语义只有一个 ✓（是链接 ⇒⇒ 拒 ✓）。
///
/// Windows 的重解析点**整类都拒** ✓（符号链接、联结、挂载点、云占位 ✓）⇒⇒
/// 只挑 tag 认就成了"机制清单"而不是语义 ✓ ⇒⇒ 新 tag 默认拒 ✓（§5 ✓）。
#[cfg(target_os = "windows")]
fn is_link(metadata: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    // FILE_ATTRIBUTE_REPARSE_POINT = 0x400 ✓：**整类都拒** ✓
    //（符号链接、联结、挂载点、云占位 ✓）⇒⇒ 符号链接是它的子集 ✓。
    metadata.file_attributes() & 0x400 != 0
}

#[cfg(not(target_os = "windows"))]
fn is_link(metadata: &std::fs::Metadata) -> bool {
    metadata.file_type().is_symlink()
}

/// **基线以下逐分量校验** ✓：打开之前先走一遍 ✓（§5 ✓）。
///
/// 拒两件事 ✓：链接 ✓（含目录内指向目录内的 ✓）与**引用不是文件** ✓
/// （中间分量是文件 ✓ / 末分量是目录 ✓）⇒⇒ **语义不依赖 `open()` 在各平台怎么报错** ✓
/// （Windows 开目录报 access-denied ✓、Unix 让开 ⇒⇒ 不拿平台报错当语义 ✓）。
/// 基线自身**不在检查范围** ✓：基线可能经由系统符号链接到达（macOS 的 `/tmp` ✓），
/// 那是文件系统布局 ✓，不是被授权对象的逃逸 ✓（§5 ✓）。
/// 目标不在了 ⇒⇒ 归到"资源不可用"那类的事实 ⇒⇒ 由前端按引用处理 ✓。
fn resolve_target_below(baseline: &Path, parts: &[OsString]) -> Result<PathBuf, String> {
    let mut current = baseline.to_path_buf();
    for (index, part) in parts.iter().enumerate() {
        let last = index + 1 == parts.len();
        current.push(part);
        let metadata = std::fs::symlink_metadata(&current).map_err(|error| io_error(&error))?;
        if is_link(&metadata) {
            return Err(RESOURCE_LINK_REJECTED.into());
        }
        // **中间分量必须是目录 ✓ 末分量不能是目录** ✓ ⇒⇒ 这条引用指的不是文件 ✓。
        if metadata.is_dir() == last {
            return Err("not-a-file".into());
        }
    }
    Ok(current)
}

/// **句柄的最终名字** ✓：**统一的是契约，不是机制** ✓——
/// 每个平台各自回答"这个已打开的对象在文件系统上最终叫什么" ✓。
/// 两侧（基准与对象）都是规范形 ✓ ⇒⇒ 比较是同形之间的比较 ✓。
#[cfg(target_os = "windows")]
fn canonical_of_handle(file: &File) -> std::io::Result<PathBuf> {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Storage::FileSystem::{GetFinalPathNameByHandleW, FILE_NAME_NORMALIZED};
    let handle = HANDLE(file.as_raw_handle());
    // `FILE_NAME_NORMALIZED` 与 `VOLUME_NAME_DOS` 的值都是 0 ✓ ⇒⇒ 一个常量即两者 ✓
    // ⇒⇒ 与 std::fs::canonicalize 给出的 `\\?\` 形同形 ✓ ⇒⇒ 可比 ✓。
    // 第一次问长度 ✓：返回值不含结尾 NUL ✓。
    let empty: &mut [u16] = &mut [];
    let needed = unsafe { GetFinalPathNameByHandleW(handle, empty, FILE_NAME_NORMALIZED) };
    if needed == 0 {
        return Err(std::io::Error::last_os_error());
    }
    let mut buffer = vec![0u16; needed as usize + 1];
    let written = unsafe { GetFinalPathNameByHandleW(handle, &mut buffer, FILE_NAME_NORMALIZED) };
    if written == 0 || written as usize >= buffer.len() {
        return Err(std::io::Error::last_os_error());
    }
    let text = String::from_utf16(&buffer[..written as usize])
        .map_err(|_| std::io::Error::other("GetFinalPathNameByHandleW 不是合法 UTF-16"))?;
    Ok(PathBuf::from(text))
}

#[cfg(target_os = "macos")]
fn canonical_of_handle(file: &File) -> std::io::Result<PathBuf> {
    use std::os::unix::ffi::OsStringExt;
    use std::os::unix::io::AsRawFd;
    // F_GETPATH 问的是 vnode 的路径 ✓ ⇒⇒ vnode 不记得符号链接 ✓ ⇒⇒ 答的是最终名字 ✓。
    let mut buffer = vec![0u8; libc::PATH_MAX as usize];
    let outcome = unsafe {
        libc::fcntl(
            file.as_raw_fd(),
            libc::F_GETPATH,
            buffer.as_mut_ptr() as *mut libc::c_void,
        )
    };
    if outcome == -1 {
        return Err(std::io::Error::last_os_error());
    }
    let end = buffer
        .iter()
        .position(|&byte| byte == 0)
        .ok_or_else(|| std::io::Error::other("F_GETPATH 缺少结尾"))?;
    Ok(PathBuf::from(std::ffi::OsString::from_vec(
        buffer[..end].to_vec(),
    )))
}

#[cfg(target_os = "linux")]
fn canonical_of_handle(file: &File) -> std::io::Result<PathBuf> {
    use std::os::unix::io::AsRawFd;
    // procfs 的那条链接就是内核里那次打开的最终名字 ✓ ⇒⇒ 与另两处同一语义 ✓。
    std::fs::read_link(format!("/proc/self/fd/{}", file.as_raw_fd()))
}

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
fn canonical_of_handle(_: &File) -> std::io::Result<PathBuf> {
    Err(std::io::Error::other("这个平台没有句柄取名的机制"))
}

/// **边界判定** ✓：实际打开对象的规范路径是否落在基准目录**之下** ✓。
///
/// **两侧都是规范形** ✓（基准经 canonicalize ✓、对象取自句柄 ✓）⇒⇒
/// 比较是**同形之间的比较** ✓ ⇒⇒ 不需要再解析链接或拼接 ✓。
///
/// **已定（2026-12-15）**：逐分量比较 ✓（不是字符串前缀 ✓：`\dir` 与 `\dir2`
/// 是两个目录 ✓）；名字相等**按各平台文件系统自己的语义** ✓——
/// Windows 大小写不敏感（ASCII 折叠 ✓，非 ASCII 的大小写差异**保守拒绝** ✓：
/// NTFS 的折叠是全 Unicode 的 ✓，ASCII 之外比不齐 ⇒⇒ 当作不相等 ✓）⇒⇒
/// Unix 精确比较 ✓。**统一的是语义，不是机制** ✓。
fn under_baseline(baseline: &Path, candidate: &Path) -> bool {
    let mut base = baseline.components().peekable();
    let mut current = candidate.components().peekable();
    loop {
        match (base.peek(), current.peek()) {
            // **分量相等就一起走** ✓ ⇒⇒ 前缀对齐是逐分量的 ✓。
            (Some(b), Some(c)) if names_equal(b.as_os_str(), c.as_os_str()) => {
                base.next();
                current.next();
            }
            // **基准用尽且还有余量** ✓ ⇒⇒ 才叫"之下" ✓；两侧同时用尽 ⇒⇒ 是基准自身 ⇒⇒ 不算 ✓。
            (None, Some(_)) => return true,
            _ => return false,
        }
    }
}

/// **分量相等跟谁比** ✓：机制按平台不同 ✓ ⇒⇒ 语义只有一个 ✓（§5 ✓）。
#[cfg(target_os = "windows")]
fn names_equal(first: &std::ffi::OsStr, second: &std::ffi::OsStr) -> bool {
    std::ffi::OsStr::eq_ignore_ascii_case(first, second)
}

#[cfg(not(target_os = "windows"))]
fn names_equal(first: &std::ffi::OsStr, second: &std::ffi::OsStr) -> bool {
    first == second
}

/// **受限读取的主体** ✓：**命令体的那一半** ✓ ⇒⇒ 能被单测盯住 ✓ ⇒⇒
/// 真机那一轮只补接线那一半 ✓。
///
/// 顺序是硬的 ✓：能力门 ⇒ 词法解析 ⇒ 拒链接 ⇒ 打开 ⇒ 句柄验界 ⇒ 同句柄限量读 ✓。
/// 读取用的就是验过界的那个句柄 ✓（§5 ✓：按字符串重开一次都不算数 ✓）。
pub(super) fn read(
    access: &FileAccess,
    key: &str,
    reference: &str,
    max_bytes: Option<u64>,
) -> Result<Vec<u8>, String> {
    if !IS_AVAILABLE {
        // **能力缺席** ✓ ⇒⇒ 不是降级实现 ✓ ⇒⇒ 前端按"资源不可用"处理并提示 ✓（M6-12 ✓）。
        return Err(RESOURCE_UNAVAILABLE.into());
    }
    // 基准目录从绑定派生 ✓：目录授权随文件授权生灭 ✓（换绑 ⇒ 新基准 ✓，§5 ✓）。
    let baseline = directory_of(&access.path(key, false)?);
    let parts = resolve_parts(reference)?;
    let target = resolve_target_below(&baseline, &parts)?;
    let file = File::open(&target).map_err(|error| io_error(&error))?;
    // **验的是打开的那个对象** ✓ ⇒⇒ 事实从句柄来 ✓ ⇒⇒ 与稍后的读取同一个对象 ✓。
    let canonical = canonical_of_handle(&file).map_err(|error| io_error(&error))?;
    if !under_baseline(&baseline, &canonical) {
        return Err(RESOURCE_OUT_OF_BOUNDS.into());
    }
    // **限额取两边的小者** ✓：调用方的剩余预算 ✓ 与本命令的上限 ✓ ⇒⇒
    // 超限 ⇒⇒ 截断后拒绝 ✓ ⇒⇒ 不把半个资源当整份交付 ✓（M6-7 ✓）。
    let cap = max_bytes
        .unwrap_or(RESOURCE_READ_LIMIT)
        .min(RESOURCE_READ_LIMIT);
    let mut bytes = Vec::new();
    file.take(cap + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| io_error(&error))?;
    if bytes.len() as u64 > cap {
        return Err(FILE_TOO_LARGE.into());
    }
    Ok(bytes)
}

/// **读取的第一次加工产物** ✓（设计《本地资源支持》§8.1 ✓）：`file.take` 本就逐字节读过 ⇒⇒
/// 摘要 / base64 / 头部嗅探在**同一遍数据**上顺手产出 ✓ ⇒⇒ 零额外磁盘遍历 ✓。
/// **事实，不是判定** ✓：MIME 白名单与签名一致性仍在引擎 `collectAssets` 一处 ⇒⇒
/// 认不出就交 `None` ✓（SVG 是文本 ⇒⇒ 恒 `None` ✓——净化是引擎的事 ✓）。
#[derive(Debug)]
pub(super) struct ResourceProduct {
    pub sha256: String,
    pub base64: String,
    pub detected_mime: Option<&'static str>,
    pub byte_length: u64,
}

/// 头部魔数嗅探（与引擎白名单同表 ✓：png / jpeg / gif / webp / avif）。
fn sniff_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]) {
        return Some("image/png");
    }
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        return Some("image/jpeg");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.len() >= 12
        && &bytes[4..8] == b"ftyp"
        && (&bytes[8..12] == b"avif" || &bytes[8..12] == b"avis")
    {
        return Some("image/avif");
    }
    None
}

/// **读取并同遍加工** ✓：主体是 [`read`] ✓ ⇒⇒ 预算截断 / 越界 / 链接拒绝的语义原样继承 ✓。
pub(super) fn read_product(
    access: &FileAccess,
    key: &str,
    reference: &str,
    max_bytes: Option<u64>,
) -> Result<ResourceProduct, String> {
    let bytes = read(access, key, reference, max_bytes)?;
    Ok(ResourceProduct {
        sha256: crate::hash::sha256_hex(&bytes),
        base64: base64::engine::general_purpose::STANDARD.encode(&bytes),
        detected_mime: sniff_mime(&bytes),
        byte_length: bytes.len() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn granted_document_with(dir: &Path) -> (FileAccess, String) {
        let document = dir.join("note.md");
        std::fs::write(&document, b"# note").unwrap();
        let access = FileAccess::default();
        let selected = access.grant(document, true).unwrap();
        (access, selected.key)
    }

    #[test]
    fn absolute_and_escaping_references_are_refused_before_any_read() {
        // **平台无关的那几条** ✓ ⇒⇒ 每个平台都拒 ✓ ⇒⇒ 语义只有一个：**越出基准的拒** ✓。
        for reference in [
            "/etc/passwd",
            "../outside.png",
            "sub/../../outside.png",
            "",
            "a\0b",
        ] {
            assert_eq!(
                resolve_parts(reference).unwrap_err(),
                RESOURCE_OUT_OF_BOUNDS,
                "这条引用应当在词法层就被拒：{reference}"
            );
        }
        // **Windows 语义的那几条** ✓ ⇒⇒ 盘符、盘符相对、UNC 都是**前缀** ✓
        // ⇒⇒ 只有 Windows 上它们才是绝对引用 ✓ ⇒⇒ 那几条期望只钉在 Windows 上 ✓。
        #[cfg(windows)]
        for reference in [
            "C:\\windows\\notepad.exe",
            "C:notepad.exe",
            "\\\\server\\share\\secret.txt",
            // **分隔符替换不构成逃逸** ✓：Windows 上两种分隔符都按分量边界解析 ✓。
            "sub\\..\\..\\outside.png",
        ] {
            assert_eq!(
                resolve_parts(reference).unwrap_err(),
                RESOURCE_OUT_OF_BOUNDS,
                "这条引用应当在词法层就被拒：{reference}"
            );
        }
    }

    /// **反斜杠在 Unix 上是普通字符** ✓ ⇒⇒ `C:\windows\notepad.exe` 是一个**文件名** ✓
    /// ⇒⇒ 它不越出基准 ✓ ⇒⇒ 因此不构成逃逸 ✓ ⇒⇒ 不拒 ✓。
    ///
    /// **为什么这条要钉住** ✓：上一版把 Windows 的期望写成了**平台无关**的 ✓
    /// ⇒⇒ 在 Unix 上它必然红 ✓ ⇒⇒ 而"实现错了"这个结论是**猜的** ✓
    /// ⇒⇒ 实际是**期望错了** ✓ ⇒⇒ 语义只有一个：**越出基准的拒** ✓
    /// ⇒⇒ "带反斜杠的名字在两边各自是什么"由各自的机制说 ✓（§5 ✓）
    /// ⇒⇒ **机制按平台不同，语义只有一条** ✓。
    #[cfg(unix)]
    #[test]
    fn a_backslash_is_an_ordinary_character_on_unix() {
        assert_eq!(
            resolve_parts("C:\\windows\\notepad.exe").unwrap(),
            vec![OsString::from("C:\\windows\\notepad.exe")]
        );
    }

    #[test]
    fn dotted_references_normalize_to_the_same_components() {
        assert_eq!(
            resolve_parts("./sub/../img.png").unwrap(),
            vec![OsString::from("img.png")]
        );
        assert_eq!(
            resolve_parts("assets/./deep/leaf.png").unwrap(),
            vec![
                OsString::from("assets"),
                OsString::from("deep"),
                OsString::from("leaf.png")
            ]
        );
        // 分量内的 `..` 只消掉一个分量 ✓：与文件系统的词法语义一致 ✓。
        assert_eq!(
            resolve_parts("a/b/../c.png").unwrap(),
            vec![OsString::from("a"), OsString::from("c.png")]
        );
    }

    #[test]
    fn a_resource_in_a_subdirectory_is_read_with_the_same_bytes() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("assets")).unwrap();
        std::fs::write(dir.path().join("assets").join("img.png"), b"png-bytes").unwrap();
        let (access, key) = granted_document_with(dir.path());
        // **读到的就是磁盘上那份字节** ✓ ⇒⇒ 基准以下的普通文件可读 ✓（M6-2 ✓）。
        assert_eq!(
            read(&access, &key, "assets/img.png", None).unwrap(),
            b"png-bytes"
        );
    }

    #[test]
    fn directories_and_missing_files_are_not_readable_as_resources() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("sub")).unwrap();
        let (access, key) = granted_document_with(dir.path());
        // **目录不是资源** ✓。
        assert_eq!(read(&access, &key, "sub", None).unwrap_err(), "not-a-file");
        // **不在了归到事实那一类** ✓ ⇒⇒ 前端按"资源不可用"处理 ✓。
        assert_eq!(
            read(&access, &key, "missing.png", None).unwrap_err(),
            "native-target-missing"
        );
    }

    #[test]
    fn the_budget_truncates_and_refuses_oversized_resources() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("big.png"), vec![0u8; 1024]).unwrap();
        let (access, key) = granted_document_with(dir.path());
        // **剩余预算是调用方的事实** ✓ ⇒⇒ 原生侧按它截断 ✓（M6-7 ✓）。
        assert_eq!(
            read(&access, &key, "big.png", Some(512)).unwrap_err(),
            FILE_TOO_LARGE
        );
        // **预算之内照常读** ✓。
        assert_eq!(
            read(&access, &key, "big.png", Some(1024)).unwrap().len(),
            1024
        );
        // **没有预算 ⇒ 用本命令的上限** ✓（两端共用契约里的那个数 ✓）。
        assert_eq!(read(&access, &key, "big.png", None).unwrap().len(), 1024);
    }

    /// **链接拒绝的语义** ✓：目录内指向目录内的链接也拒 ✓（§5 ✓）。
    ///
    /// Windows 上创建符号链接需要权限 ✓ ⇒⇒ 拿不到就**明说跳过** ✓
    /// ⇒⇒ 这台机器上的语义由真机验收补证 ✓，不是默默绿 ✓。
    #[test]
    fn links_below_the_baseline_are_refused_in_directory_too() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("real.png"), b"png-bytes").unwrap();
        let linked = dir.path().join("linked.png");
        #[cfg(target_os = "windows")]
        let created = std::os::windows::fs::symlink_file("real.png", &linked);
        #[cfg(unix)]
        let created = std::os::unix::fs::symlink("real.png", &linked);
        match created {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied => {
                eprintln!("跳过：这台机器不允许创建符号链接（{error}）");
                return;
            }
            Err(error) => panic!("创建符号链接夹具失败：{error}"),
        }
        let (access, key) = granted_document_with(dir.path());
        // **目标在授权目录内也一样拒** ✓ ⇒⇒ 链接是链接，位置不改变语义 ✓（§5 ✓）。
        assert_eq!(
            read(&access, &key, "linked.png", None).unwrap_err(),
            RESOURCE_LINK_REJECTED
        );
    }

    #[test]
    fn an_unknown_document_key_is_reported_not_parsed() {
        let dir = tempfile::tempdir().unwrap();
        let (access, _key) = granted_document_with(dir.path());
        assert_eq!(
            read(&access, "not-a-key", "img.png", None).unwrap_err(),
            "unknown-file-key"
        );
    }

    // under_baseline 的语义测试：等边界判定实现后必须全绿（见该函数的不变量）。
    #[test]
    fn the_baseline_itself_is_not_below_itself() {
        let baseline = Path::new("/tmp/base");
        assert!(!under_baseline(baseline, baseline));
    }

    #[test]
    fn sibling_directories_with_a_shared_prefix_are_not_below() {
        // `\dir` 与 `\dir2` 是两个目录 ✓：字符串前缀不算数 ✓。
        let baseline = Path::new("/tmp/base");
        assert!(!under_baseline(baseline, Path::new("/tmp/base2/img.png")));
    }

    #[test]
    fn a_direct_child_is_below() {
        let baseline = Path::new("/tmp/base");
        assert!(under_baseline(baseline, Path::new("/tmp/base/img.png")));
        assert!(under_baseline(
            baseline,
            Path::new("/tmp/base/sub/deep/img.png")
        ));
    }

    #[test]
    fn read_product_carries_the_same_pass_facts() {
        let dir = tempfile::tempdir().unwrap();
        let (access, key) = granted_document_with(dir.path());
        let png = base64::engine::general_purpose::STANDARD
            .decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1S8AAAAASUVORK5CYII=",
            )
            .unwrap();
        assert_eq!(png.len(), 68);
        std::fs::write(dir.path().join("pic.png"), &png).unwrap();
        let product = read_product(&access, &key, "pic.png", None).unwrap();
        // **真锚点** ✓：与 web 侧 fixtures 同一张 1×1 PNG ⇒⇒ 摘要与编码逐字核对 ✓（§8.1 两侧等价 ✓）。
        assert_eq!(
            product.sha256,
            "41a034392227cde143c89b41cd46ab10765faa37c001efa71614a43aacbdfb4f"
        );
        assert_eq!(
            product.base64,
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1S8AAAAASUVORK5CYII="
        );
        assert_eq!(product.detected_mime, Some("image/png"));
        assert_eq!(product.byte_length, 68);
        // **文本不猜** ✓：嗅探恒 None ✓（净化与判定在引擎 ✓，§8.1 事实与判定分工 ✓）。
        let note = read_product(&access, &key, "note.md", None).unwrap();
        assert_eq!(note.detected_mime, None);
    }

    #[test]
    fn sniff_mime_covers_the_engine_whitelist_and_stays_silent_otherwise() {
        assert_eq!(
            sniff_mime(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]),
            Some("image/png")
        );
        assert_eq!(sniff_mime(&[0xff, 0xd8, 0xff, 0xe0]), Some("image/jpeg"));
        assert_eq!(sniff_mime(b"GIF89a"), Some("image/gif"));
        assert_eq!(
            sniff_mime(b"RIFF\x00\x00\x00\x00WEBPVP8 "),
            Some("image/webp")
        );
        assert_eq!(sniff_mime(b"\x00\x00\x00\x0cftypavif"), Some("image/avif"));
        assert_eq!(sniff_mime(b"\x00\x00\x00\x0cftypavis"), Some("image/avif"));
        // **认不出就交 None** ✓（文本 / 截断的头 / 别的 ftyp 品牌都不猜 ✓——判定不在此处 ✓）。
        assert_eq!(sniff_mime(b"<svg"), None);
        assert_eq!(sniff_mime(b"RIFF"), None);
        assert_eq!(sniff_mime(b"\x00\x00\x00\x0cftypmp42"), None);
        assert_eq!(sniff_mime(b""), None);
    }

    #[test]
    fn read_product_inherits_the_budget_refusal() {
        let dir = tempfile::tempdir().unwrap();
        let (access, key) = granted_document_with(dir.path());
        std::fs::write(
            dir.path().join("pic.png"),
            [0x89u8, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a],
        )
        .unwrap();
        // **超限仍是拒** ✓：加工不放松读取的预算语义 ✓（M6-7 ✓）。
        assert_eq!(
            read_product(&access, &key, "pic.png", Some(4)).unwrap_err(),
            FILE_TOO_LARGE
        );
    }
}

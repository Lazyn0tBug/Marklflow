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
        for reference in [
            "C:\\windows\\notepad.exe",
            "C:notepad.exe",
            "\\\\server\\share\\secret.txt",
            "/etc/passwd",
            "../outside.png",
            "sub/../../outside.png",
            // **分隔符替换不构成逃逸** ✓：Windows 上两种分隔符都按分量边界解析 ✓。
            "sub\\..\\..\\outside.png",
            "",
            "a\0b",
        ] {
            assert_eq!(
                resolve_parts(reference).unwrap_err(),
                RESOURCE_OUT_OF_BOUNDS,
                "这条引用应当在词法层就被拒：{reference}"
            );
        }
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
}

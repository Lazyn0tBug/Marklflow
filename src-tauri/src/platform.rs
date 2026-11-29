//! 平台机制：**这一层只管 OS 怎么做** ✓ ⇒ ⇒ 功能语义在它上面 ✓。
//!
//! **规矩** ✓：
//! - 平台差异只在这个文件里 ✓ ⇒ ⇒ 业务文件里没有平台 `#[cfg]` ✓。
//! - **统一的是契约，不是机制** ✓：机制按平台不同 ✓，**同一组断言**在每个平台上都成立 ✓。
//! - 加一个新平台 = 改这一个文件 ✓（业务文件不动 ✓）。
//!
//! **契约清单**：
//! - [`fs_permissions`]：文件权限与目录落盘 ✓（Unix 有 mode ✓，Windows 靠目录的 ACL ✓）。
//! - 静默打印能力那条契约下一轮收 ✓（它带着 COM 胶水 ✓ ⇒ 要连着 `print_com` 一起搬 ✓）。
//!
//! **为什么现在收** ✓：此前平台差异散在业务文件里（`files.rs`、`pdf_print.rs`）⇒ ⇒
//! 业务文件读起来要懂平台 ⇒ ⇒ 而"平台机制"是**可以整体换掉**的东西 ✓ ⇒ ⇒
//! 把它收在一个文件里，功能语义那一层就干净了 ✓。

use std::fs::{File, OpenOptions};
use std::path::Path;

/// 文件权限与目录落盘。
///
/// **契约**（每个平台都成立，只是机制不同 ✓）：
///
/// - 写出去的文件**不扩大**访问权限 ✓ ⇒ ⇒ Unix 上沿用目标原有的 mode ✓，
///   Windows 上没有 mode 这个概念 ✓ ⇒ ⇒ 权限由目录的 ACL 决定 ✓。
/// - 暂存文件（装的是用户的文档正文 ✓）**只对属主可访问** ✓ ⇒ ⇒ Unix 上 0600 ✓，
///   Windows 上临时目录是每用户的 ✓ ⇒ ⇒ 天然满足 ✓。
/// - 替换目标的目录项**要落盘** ✓ ⇒ ⇒ Unix 上 fsync 目录 ✓，Windows 上 rename 本身即持久 ✓。
pub mod fs_permissions {
    use super::{File, OpenOptions, Path};

    /// 目标当前的权限位 ✓。
    ///
    /// **Windows 上没有 mode** ✓ ⇒ ⇒ 权限由目录的 ACL 决定 ✓ ⇒ ⇒ 这里答"没有" ✓。
    pub fn existing_mode(path: &Path) -> Option<u32> {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::metadata(path)
                .ok()
                .map(|meta| meta.permissions().mode())
        }
        #[cfg(not(unix))]
        {
            let _ = path;
            None
        }
    }

    /// 把权限位套到另一个文件上 ✓（写回时用 ✓：临时文件要变成目标的权限 ✓）。
    ///
    /// **Windows 上是空操作** ✓ ⇒ ⇒ 那边由目录的 ACL 决定 ✓。
    pub fn apply_mode(file: &File, mode: u32) {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = file.set_permissions(std::fs::Permissions::from_mode(mode));
        }
        #[cfg(not(unix))]
        {
            let _ = (file, mode);
        }
    }

    /// 让目录项落盘 ✓ ⇒ ⇒ rename 才算真的完成 ✓。
    ///
    /// **Windows 上是空操作** ✓ ⇒ ⇒ 那边 rename 本身就是持久的 ✓。
    pub fn sync_dir(dir: &Path) {
        #[cfg(unix)]
        {
            if let Ok(handle) = File::open(dir) {
                let _ = handle.sync_all();
            }
        }
        #[cfg(not(unix))]
        {
            let _ = dir;
        }
    }

    /// 暂存文件**只给本人** ✓ ⇒ ⇒ 权限**在创建时就定** ✓ ⇒ ⇒
    /// 先写后 chmod 有窗口 ✓ ⇒ ⇒ 那个窗口里文件已经是 0644 ✓ ⇒ ⇒ 别的用户读得到 ✓。
    ///
    /// **Windows 上是空操作** ✓ ⇒ ⇒ 临时目录是每用户的 ✓ ⇒ ⇒ 天然满足 ✓。
    pub fn restrict_to_owner(options: &mut OpenOptions) {
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        #[cfg(not(unix))]
        {
            let _ = options;
        }
    }
}

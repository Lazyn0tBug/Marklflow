//! **应用根** ✓ ⇒⇒ 日志与配置都按它找 ✓ ⇒⇒ 一个根 ✓ ⇒⇒ 不留第二个答案 ✓ ⇒⇒⇒④
//!
//! ## 发布构建 ⇒⇒ 应用自己所在的目录 ✓
//!
//! **为什么不用当前目录** ✓ ⇒⇒ **Windows 的 GUI 进程从开始菜单启动时 cwd 不是应用目录** ✓
//! ⇒⇒ 那是安装目录（常常不可写 ✓）或者 `System32` ✓ ⇒⇒ 配置找不到 ✓ 日志落不下去 ✓
//! ⇒⇒ **"打开日志目录"打开的是一个不存在的路径** ✓ ⇒⇒ 全程只记一句 `config_source=missing` ✓ ⇒⇒⇒④
//!
//! ## 开发构建 ⇒⇒ 当前目录 ✓
//!
//! **为什么开发期不一样** ✓ ⇒⇒ 开发服务器写的那份与原生那份**要在同一个目录** ✓
//! ⇒⇒ 日志基座 §4.0 那句"与原生那份同一个目录"仍然成立 ✓ ⇒⇒ 读法一致 ✓ ⇒⇒⇒④
//! ⇒⇒ 开发期当前目录恒为仓库根 ✓ ⇒⇒ 于是配置仍在 `<仓库>\conf\markflow.toml` ✓ ⇒⇒⇒④
//!
//! **判据是构建形状** ✓ ⇒⇒ 开发构建 ⇒⇒ 当前目录 ✓ ⇒⇒ 发布构建 ⇒⇒ 应用目录 ✓ ⇒⇒⇒④
//! ⇒⇒ **不是"哪个能写用哪个"** ✓ ⇒⇒ 那条路在发布目标上仍然是猜的 ✓ ⇒⇒⇒④

use std::path::PathBuf;

/// **发布构建的根** ✓ ⇒⇒ 应用自己所在的目录 ✓ ⇒⇒⇒④
///
/// **它取自那个可执行文件** ✓ ⇒⇒ 不是猜的 ✓ ⇒⇒ 启动方式不影响它 ✓ ⇒⇒⇒④
pub fn release_root() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    Some(exe.parent()?.to_path_buf())
}

/// **开发构建的根** ✓ ⇒⇒ 当前目录 ✓ ⇒⇒⇒④
pub fn development_root() -> Option<PathBuf> {
    std::env::current_dir().ok()
}

/// **应用根** ✓ ⇒⇒ 按构建形状选一个 ✓ ⇒⇒⇒④
pub fn app_root() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        development_root()
    } else {
        release_root()
    }
}

/// **根的来源叫什么** ✓ ⇒⇒ 记进日志 ✓ ⇒⇒ 读的人知道日志落在哪儿算的 ✓ ⇒⇒⇒④
pub fn app_root_source() -> &'static str {
    if cfg!(debug_assertions) {
        "current_directory"
    } else {
        "application_directory"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **发布构建的根就是那个可执行文件所在的目录** ✓ ⇒⇒⇒④
    ///
    /// **为什么这条要测** ✓ ⇒⇒ 它是"Windows 上从开始菜单启动"那条路的全部依据 ✓
    /// ⇒⇒ 猜错了 ⇒⇒ 配置与日志又找不到了 ✓ ⇒⇒⇒④
    #[test]
    fn the_release_root_is_the_directory_of_the_executable() {
        let root = release_root().expect("取得到那个可执行文件");
        let exe = std::env::current_exe().expect("取得到那个可执行文件");
        assert_eq!(root, exe.parent().expect("它有个目录").to_path_buf());
    }

    /// **开发构建的根是当前目录** ✓ ⇒⇒ 仓库根 ✓ ⇒⇒⇒④
    #[test]
    fn the_development_root_is_the_current_directory() {
        let root = development_root().expect("取得到当前目录");
        assert_eq!(root, std::env::current_dir().expect("取得到当前目录"));
    }

    /// **根的来源要说得清是哪一个** ✓ ⇒⇒ 日志里那一句不能含糊 ✓ ⇒⇒⇒④
    #[test]
    fn the_source_says_which_one_it_is() {
        let source = app_root_source();
        assert!(source == "current_directory" || source == "application_directory");
        // **与实际选的那个对上** ✓ ⇒⇒ 记进日志的那一句不是另一套说法 ✓ ⇒⇒⇒④
        if cfg!(debug_assertions) {
            assert_eq!(source, "current_directory");
        } else {
            assert_eq!(source, "application_directory");
        }
    }
}

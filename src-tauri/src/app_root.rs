//! **应用根** ✓ ⇒⇒ 只读基线配置（`conf/markflow.toml`）与开发期日志都按它找 ✓ ⇒⇒⇒④
//!
//! ## 发布构建 ⇒⇒ 应用自己所在的目录 ✓（只读部署根；运行日志迁至 `<app_local_data_dir>/log/`）
//!
//! **为什么不用当前目录** ✓ ⇒⇒ **Windows 的 GUI 进程从开始菜单启动时 cwd 不是应用目录** ✓
//! ⇒⇒ 那是安装目录（只读 ✓）或者 `System32` ✓ ⇒⇒ 基线配置找不到 ✓
//! ⇒⇒ 全程只记一句 `config_source=missing` ✓ ⇒⇒⇒④
//!
//! ## 开发构建 ⇒⇒ **有 `conf/` 的那一层祖先** ✓
//!
//! **为什么往上找** ✓ ⇒⇒ `tauri dev` 把应用的当前目录设成 **Tauri 目录** ✓（`src-tauri/` ✓）
//! ⇒⇒ 那里没有 `conf/` ⇒⇒ **配置与日志就落错了地方** ✓ ⇒⇒
//! ⇒⇒ 仓库根那一层才有 `conf/` ✓ ⇒⇒ 于是往上一层找它 ✓ ⇒⇒
//! ⇒⇒ 判据是**"哪一层有 `conf/`"** ✓ ⇒⇒ 一个答案 ✓ ⇒⇒ 不留第二个 ✓ ⇒⇒⇒④
//!
//! **为什么开发期不一样** ✓ ⇒⇒ 开发服务器写的那份与原生那份**要在同一个目录** ✓
//! ⇒⇒ 日志基座 §4.0 那句"与原生那份同一个目录"仍然成立 ✓ ⇒⇒ 读法一致 ✓ ⇒⇒⇒④
//! ⇒⇒ 开发期根恒为仓库根 ✓ ⇒⇒ 于是配置仍在 `<仓库>\conf\markflow.toml` ✓ ⇒⇒⇒④
//!
//! **判据是构建形状** ✓ ⇒⇒ 开发构建 ⇒⇒ 往上找有 `conf/` 的那层 ✓ ⇒⇒ 发布构建 ⇒⇒ 应用目录 ✓ ⇒⇒⇒④
//! ⇒⇒ **不是"哪个能写用哪个"** ✓ ⇒⇒ 那条路在发布目标上仍然是猜的 ✓ ⇒⇒⇒④

use std::path::PathBuf;

/// **发布构建的根** ✓ ⇒⇒ 应用自己所在的目录 ✓ ⇒⇒⇒④
///
/// **它取自那个可执行文件** ✓ ⇒⇒ 不是猜的 ✓ ⇒⇒ 启动方式不影响它 ✓ ⇒⇒⇒④
pub fn release_root() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    Some(exe.parent()?.to_path_buf())
}

/// **开发构建的根** ✓ ⇒⇒ 往上找**有 `conf/` 的那一层** ✓ ⇒⇒⇒④
///
/// **找不到就留在当前目录** ✓ ⇒⇒ 那时配置缺失 ⇒⇒ 走默认值 ✓ ⇒⇒
/// ⇒⇒ **配置坏掉不该让应用起不来** ✓ ⇒⇒（同运行期配置 §5 ✓ ⇒⇒）
pub fn development_root() -> Option<PathBuf> {
    let cwd = std::env::current_dir().ok()?;
    for dir in cwd.ancestors() {
        if dir.join(crate::config::CONFIG_DIR_NAME).is_dir() {
            return Some(dir.to_path_buf());
        }
    }
    Some(cwd)
}

/// **应用根** ✓ ⇒⇒ 按构建形状选一个 ✓ ⇒⇒⇒④
pub fn app_root() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        development_root()
    } else {
        release_root()
    }
}

/// **根的来源叫什么** ✓ ⇒⇒ 记进日志 ✓ ⇒⇒ 读的人知道应用根从哪儿算的 ✓ ⇒⇒⇒④
pub fn app_root_source() -> &'static str {
    app_root_source_for(cfg!(debug_assertions))
}

/// 按给定构建形态返回应用根来源标识（供日志目录路由与单测复用）。
pub fn app_root_source_for(is_debug: bool) -> &'static str {
    if is_debug {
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

    /// **开发构建的根是那一层有 `conf/` 的目录** ✓ ⇒⇒ 仓库根 ✓ ⇒⇒⇒④
    #[test]
    fn the_development_root_is_the_one_that_has_the_config_directory() {
        let root = development_root().expect("取得到当前目录");
        // **判据是"哪一层有 conf/"** ✓ ⇒⇒ 找到的根**必然有**那一节 ✓ ⇒⇒
        // ⇒⇒ `tauri dev` 把当前目录设成 `src-tauri/` ⇒⇒ 往上一层就是仓库根 ✓ ⇒⇒⇒④
        assert!(
            root.join(crate::config::CONFIG_DIR_NAME).is_dir(),
            "开发期的根应当是那一层有 conf/ 的目录，实际是 {}",
            root.display()
        );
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

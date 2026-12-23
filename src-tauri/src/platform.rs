//! 平台机制：**这一层只管 OS 怎么做** ✓ ⇒ ⇒ 功能语义在它上面 ✓。
//!
//! **规矩** ✓：
//! - 平台差异只在这个文件里 ✓ ⇒ ⇒ 业务文件里没有平台 `#[cfg]` ✓。
//! - **统一的是契约，不是机制** ✓：机制按平台不同 ✓，**同一组断言**在每个平台上都成立 ✓。
//! - 加一个新平台 = 改这一个文件 ✓（业务文件不动 ✓）。
//!
//! **契约清单**：
//! - [`fs_permissions`]：文件权限与目录落盘 ✓（Unix 有 mode ✓，Windows 靠目录的 ACL ✓）。
//! - [`silent_print`]：静默 PDF 输出这个能力 ✓（Windows 有 ✓，别的平台明确说没有 ✓）。
//! - [`open_directory`]：打开一个目录 ✓（让文件管理器替用户打开 ✓）。
//! - [`window_appearance`]：窗口外观的平台机制 ✓（Windows 11 同步 DWM 圆角与深浅色 ✓，其它平台空操作 ✓）。
//!
//! **为什么现在收** ✓：此前平台差异散在业务文件里（`files.rs`、`pdf_print.rs`）⇒ ⇒
//! 业务文件读起来要懂平台 ⇒ ⇒ 而"平台机制"是**可以整体换掉**的东西 ✓ ⇒ ⇒
//! 把它收在一个文件里，功能语义那一层就干净了 ✓。

use std::fs::{File, OpenOptions};
use std::path::Path;

/// 静默 PDF 输出这个能力 ✓。
///
/// **契约**（每个平台都成立 ✓，机制不同 ✓）：
/// - 这台机器**有没有**这个能力 ✓：Windows 有 ✓（WebView2 的 `PrintToPdf` ✓），
///   别的平台没有 ✓。
/// - 没有这个能力的平台**明确说没有** ✓ ⇒ ⇒ 不是"试试看失败" ✓ ⇒ ⇒
///   错的话只答这一句 ✓（**同一个说法只有一处** ✓ ⇒ ⇒ 两边不各说各话 ✓）。
/// - **有没有这个能力，不影响授权怎么算** ✓ ⇒ ⇒ 授权的生死由共享层决定 ✓
///   （`FileAccess::path_for_write` ✓）⇒ ⇒ 每个平台一样 ✓。
pub mod silent_print {
    use super::Path;

    /// 这台机器有没有静默 PDF 输出 ✓。
    pub const IS_AVAILABLE: bool = cfg!(target_os = "windows");

    /// **没有这个能力时统一说的话** ✓（一处 ✓ ⇒ ⇒ 不各说各话 ✓）。
    pub const UNAVAILABLE: &str = "静默 PDF 输出只支持 Windows（依赖 WebView2 的 PrintToPdf）";

    /// 原生打印的结果（平台中立 ✓：Windows 走 COM ✓，别的平台没有这个能力 ✓）。
    pub struct NativePrintResult {
        /// 机制说成功 ✓。
        pub ok: bool,
        /// 产出的字节数 ✓。
        pub bytes: u64,
        /// 打印耗时 ✓。
        pub elapsed_ms: u128,
    }

    /// 打印一份已就位的文档 ✓。
    ///
    /// **Windows**：宿主侧胶水 → COM 编排 ✓（`print_host.rs` ✓、`print_com.rs` ✓）。
    /// **别的平台**：答"没有这个能力" ✓（同一句话 ✓）。
    ///
    /// **那张纸由调用方给** ✓ ⇒ ⇒ 产物与预览同一张纸 ✓ ⇒ ⇒ 契约 `INV-PAPER-2` ✓ ⇒ ⇒ ⇒④
    pub fn print(
        window: &tauri::WebviewWindow,
        temp: &Path,
        paper: crate::paper::PaperSize,
    ) -> Result<NativePrintResult, String> {
        #[cfg(target_os = "windows")]
        {
            let outcome = crate::print_host::print_to_pdf(window, temp, paper)?;
            Ok(NativePrintResult {
                ok: outcome.ok,
                bytes: outcome.bytes,
                elapsed_ms: outcome.elapsed_ms,
            })
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (window, temp, paper);
            Err(UNAVAILABLE.to_owned())
        }
    }
}

/// **打开一个目录** ✓ ⇒⇒ 让文件管理器替用户打开它 ✓ ⇒⇒ 机制按平台不同 ✓。
///
/// **契约**（每个平台都成立 ✓，机制不同 ✓）：打开成功答一句 ✓，
/// 失败给一句人话 ✓ ⇒⇒ 不是"试试看失败" ✓ ⇒⇒ 同一句话只有一处 ✓。
pub mod open_directory {
    use super::Path;

    /// 打开目录 ✓ ⇒⇒ 失败给一句人话 ✓ ⇒⇒ ⇒④
    pub fn open(path: &Path) -> Result<(), String> {
        if !path.is_dir() {
            return Err("日志目录不在了".to_owned());
        }
        let mut command = std::process::Command::new(opener());
        #[cfg(target_os = "windows")]
        {
            // **explorer 把逗号当参数分隔** ✓ ⇒⇒ 不转义就开错地方 ✓ ⇒⇒ ⇒④
            command.arg(format!("{}", path.display()).replace(',', "^,"));
        }
        #[cfg(not(target_os = "windows"))]
        {
            command.arg(path);
        }
        command
            .spawn()
            .map(|_| ())
            .map_err(|error| format!("打不开日志目录：{error}"))
    }

    /// **各平台那个"打开"的东西** ✓ ⇒⇒ 机制按平台不同 ✓ ⇒⇒ 契约只有一句 ✓ ⇒⇒ ⇒④
    #[cfg(target_os = "macos")]
    fn opener() -> &'static str {
        "open"
    }
    #[cfg(target_os = "windows")]
    fn opener() -> &'static str {
        "explorer"
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    fn opener() -> &'static str {
        "xdg-open"
    }
}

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

/// 窗口外观的平台机制（Windows 11 DWM 圆角与深浅色模式）✓。
///
/// **契约**（每个平台都成立 ✓，机制不同 ✓）：
/// - Windows：通过 `DwmSetWindowAttribute` 同步 `DWMWA_USE_IMMERSIVE_DARK_MODE` 与
///   `DWMWA_WINDOW_CORNER_PREFERENCE`（常规态圆角、最大化态直角）；旧版 Windows 不支持时
///   只记调试日志，不阻断启动或命令 ✓。
/// - 非 Windows：空操作（macOS / Linux 依靠系统原生外框与 Tauri 主题/背景色接口）✓。
pub mod window_appearance {
    /// 同步 `tauri::Window` 的平台外观属性（深浅色标志 + 圆角偏好）✓。
    pub fn apply_to_window<R: tauri::Runtime>(
        window: &tauri::Window<R>,
        is_dark: bool,
        rounded_corners: bool,
    ) {
        #[cfg(target_os = "windows")]
        {
            let Ok(hwnd) = window.hwnd() else {
                return;
            };
            apply_hwnd_dwm(hwnd, is_dark, rounded_corners);
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (window, is_dark, rounded_corners);
        }
    }

    /// 同步 `tauri::WebviewWindow` 的平台外观属性（主窗口出生时调用）✓。
    pub fn apply_to_webview_window<R: tauri::Runtime>(
        window: &tauri::WebviewWindow<R>,
        is_dark: bool,
        rounded_corners: bool,
    ) {
        #[cfg(target_os = "windows")]
        {
            let Ok(hwnd) = window.hwnd() else {
                return;
            };
            apply_hwnd_dwm(hwnd, is_dark, rounded_corners);
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (window, is_dark, rounded_corners);
        }
    }

    /// 仅刷新 `tauri::Window` 的圆角偏好（用于最大化 / 还原等尺寸变更事件）✓。
    pub fn apply_corners_to_window<R: tauri::Runtime>(
        window: &tauri::Window<R>,
        rounded_corners: bool,
    ) {
        #[cfg(target_os = "windows")]
        {
            let Ok(hwnd) = window.hwnd() else {
                return;
            };
            apply_hwnd_corners(hwnd, rounded_corners);
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (window, rounded_corners);
        }
    }

    #[cfg(target_os = "windows")]
    fn apply_hwnd_dwm(
        hwnd: windows::Win32::Foundation::HWND,
        is_dark: bool,
        rounded_corners: bool,
    ) {
        use std::ffi::c_void;
        use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE};

        let dark_flag = i32::from(is_dark);
        // SAFETY: `hwnd` 来自 Tauri 活窗口；`dark_flag` 为栈上 4 字节 Win32 BOOL 值，
        // 指针与字节长度严格匹配 `DWMWA_USE_IMMERSIVE_DARK_MODE` 的 ABI 要求。
        let dark_result = unsafe {
            DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                std::ptr::from_ref(&dark_flag).cast::<c_void>(),
                u32::try_from(std::mem::size_of::<i32>()).unwrap_or(4),
            )
        };
        if let Err(error) = dark_result {
            tracing::debug!(target: "chrome", ?error, "DWM 深浅色属性未生效（旧版 Windows 上可忽略）");
        }
        apply_hwnd_corners(hwnd, rounded_corners);
    }

    #[cfg(target_os = "windows")]
    fn apply_hwnd_corners(hwnd: windows::Win32::Foundation::HWND, rounded_corners: bool) {
        use std::ffi::c_void;
        use windows::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND, DWMWCP_ROUND,
            DWM_WINDOW_CORNER_PREFERENCE,
        };

        let preference: DWM_WINDOW_CORNER_PREFERENCE = if rounded_corners {
            DWMWCP_ROUND
        } else {
            DWMWCP_DONOTROUND
        };
        // SAFETY: `hwnd` 来自 Tauri 活窗口；`preference` 为栈上 4 字节枚举值，
        // 指针与字节长度严格匹配 `DWMWA_WINDOW_CORNER_PREFERENCE` 的 ABI 要求。
        let corner_result = unsafe {
            DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                std::ptr::from_ref(&preference).cast::<c_void>(),
                u32::try_from(std::mem::size_of::<DWM_WINDOW_CORNER_PREFERENCE>()).unwrap_or(4),
            )
        };
        if let Err(error) = corner_result {
            tracing::debug!(target: "chrome", ?error, "DWM 圆角属性未生效（Windows 10 上可忽略）");
        }
    }
}

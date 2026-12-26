//! 中性命令契约：原生命令的枚举与稳定名称映射。
//!
//! **模型**：这里只放一件事 ✓——**原生侧有哪些命令 ✓ 每个命令对外叫什么 ✓**。
//! 枚举同时是三样东西 ✓：**受保护命令的入口参数 ✓**、**页面可回传的允许清单 ✓**、
//! **日志里命令名的唯一来源 ✓** ⇒ ⇒ 三者**不可能各说各话** ✓。
//!
//! **依赖方向** ✓：只依赖 serde ✓ ⇒ ⇒ **不依赖 files ✓ 不依赖 logging ✓ 不依赖 Tauri 运行实例 ✓**。
//! 于是**业务不再经由 logging 取得命令分类** ✓ ⇒ ⇒ 日志那边将来怎么拆都不影响这边 ✓。
//!
//! **不归它管** ✓：命令做什么 ✓、准入怎么判 ✓、日志怎么落盘 ✓ ⇒ ⇒ 那些在 files 与 logging 那边 ✓。

use serde::Deserialize;

/// web 侧可回传的命令枚举。
///
/// **它也是受保护命令的入口参数** ✓（见 `files::in_command_span` ✓）：
/// 于是"受保护的命令"与"页面可回传的命令"**不可能各说各话** ✓——
/// 新加一个受保护命令而忘了进这里 ✓，**编译不过** ✓。
/// 日志里的命令名由 `command_name` 统一给出 ✓，与这里的名字是同一个字符串 ✓。
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WebCommand {
    GetPlatformInfo,
    SelectNativeOpen,
    SelectNativeSave,
    ReadNativeText,
    WriteNativeBytes,
    /// **写回原文件** ✓：**与通用字节写入分开** ✓ ⇒ ⇒ 复核是这条命令自带的 ✓。
    ///
    /// **它在枚举里** ✓ ⇒ ⇒ 命令名有一处事实 ✓ ⇒ ⇒ 日志与页面回传的名字必然一致 ✓。
    WriteNativeSync,
    /// 问一句"这个目标现在是什么状态" ✓（§3.1 ✓、§6.1 ✓）。
    ///
    /// **它在枚举里** ✓ ⇒ ⇒ 命令名有一处事实 ✓ ⇒ ⇒ 日志与页面回传的名字必然一致 ✓。
    DetectNativeTarget,
    /// 问一句"这两个文件在同一个目录里吗" ✓（§6.2 ✓）。
    ///
    /// **它在枚举里** ✓ ⇒ ⇒ 命令名有一处事实 ✓ ⇒ ⇒ 日志与页面回传的名字必然一致 ✓。
    IsNativeSameDirectory,
    /// 问一句"那个目标还在吗" ✓（§3.1 ✓、§8.2 ✓）。
    ///
    /// **它在枚举里** ✓ ⇒ ⇒ 命令名有一处事实 ✓ ⇒ ⇒ 日志与页面回传的名字必然一致 ✓。
    IsNativeTargetPresent,
    ReleaseNativeFile,
    /// **页面侧的导出调用** ✓ ⇒⇒ 它**不是原生命令** ✓ ⇒⇒
    /// ⇒⇒ 它只是让页面那次调用在日志里**有名字** ✓ ⇒⇒
    /// ⇒⇒ 导出这条路整个在页面侧 ✓ ⇒⇒ 没有它 ⇒⇒ 日志里那次导出是"没有名字的调用" ✓ ⇒⇒ ⇒⇒
    ///
    /// **它在枚举里** ✓ ⇒⇒ 页面回传的允许清单就是这份 ✓ ⇒⇒
    /// ⇒⇒ 不在清单里的名字**整条载荷被拒收** ✓ ⇒⇒ ⇒⇒
    PageExport,
    /// **打开日志目录** ✓ ⇒⇒ 给本机入口用 ✓ ⇒⇒ 它只报应用自己的目录 ✓ ⇒⇒ ⇒④
    ///
    /// **它在枚举里** ✓ ⇒⇒ 命令名有一处事实 ✓ ⇒⇒ 日志与页面回传的名字必然一致 ✓。
    OpenLogDirectory,
    /// 产品形态的静默打印（D7 的入口）。
    ///
    /// **它必须在枚举里**：枚举是页面回传的允许清单，不在清单里的命令值
    /// 整条载荷都反序列化失败、被拒收丢弃（`record_web_event_for` 的解析那一步）——
    /// 页面侧的事件会连同命令名一起消失。
    PrintNativePdf,
    /// **按相对引用读授权目录里的资源** ✓（设计《本地资源支持》§5 ✓）。
    ///
    /// **它在枚举里** ✓ ⇒⇒ 命令名有一处事实 ✓ ⇒⇒ 日志与页面回传的名字必然一致 ✓。
    ReadNativeResource,
    /// **同步原生窗口外观与明暗主题** ✓（《原生执行器端口与双端演进契约》§2 ✓）。
    ///
    /// **它在枚举里** ✓ ⇒⇒ 命令名有一处事实 ✓ ⇒⇒ 日志与页面回传的名字必然一致 ✓。
    SyncWindowTheme,
    /// **原生流式组装并原子落盘 ZIP 归档清单** ✓（《原生执行器端口与双端演进契约》§3 ✓）。
    ///
    /// **它在枚举里** ✓ ⇒⇒ 命令名有一处事实 ✓ ⇒⇒ 日志与页面回传的名字必然一致 ✓。
    WriteNativeZipManifest,
    /// **受控本机图形渲染（PlantUML / Graphviz）** ✓（《原生执行器端口与双端演进契约》§4 ✓）。
    ///
    /// **它在枚举里** ✓ ⇒⇒ 命令名有一处事实 ✓ ⇒⇒ 日志与页面回传的名字必然一致 ✓。
    RenderNativeDiagram,
    /// **持久化本地文件关联**（路径与摘要由原生侧持有，跨重启保留）。
    PersistNativeBinding,
    /// **移除指定文档的持久化本地文件关联**（删除文档时清理）。
    RemoveNativeBinding,
    /// **恢复已持久化的本地文件关联**（仅向前端返回不透明句柄与引用）。
    RestoreNativeBindings,
    /// **加载桌面端原生工作区文档与迁移状态**（`<app_local_data_dir>/workspace/`）。
    LoadNativeWorkspace,
    /// **原子写入或更新单篇原生工作区文档**（带修订号防旧写覆盖）。
    SaveNativeDocument,
    /// **永久删除原生工作区文档并联动清理持久化文件绑定**。
    DeleteNativeDocument,
    /// **读取原生工作区损坏恢复槽列表**。
    ListNativeRecoveries,
    /// **清空原生工作区损坏恢复槽**。
    ClearNativeRecoveries,
    /// **幂等执行 WebView 存量数据一次性导入至原生工作区**。
    ImportNativeWorkspace,
    /// **写入原生工作区偏好或会话快照**（供下次启动首帧注入）。
    WriteNativeWorkspaceKv,
    /// **受控枚举本机已安装系统字体家族名**（只返回去重家族名，严禁暴露字体文件路径）。
    ListSystemFonts,
    /// **受控原生图片 AVIF 编码**（受来源守卫保护，在阻塞线程池中执行并施加输入大小与像素上限）。
    EncodeAvif,
}

/// 命令枚举的日志名。
///
/// **唯一一处拼写** ✓：命令 span 的名字、`source_decision` 与 `operation_result`
/// 里的 `command` 字段、页面回传的命令名，全部由这里给出 ✓。
/// 受保护命令的入口 `in_command_span` 收的就是这个枚举 ✓，
/// 所以命令名与允许清单**不可能各说各话** ✓。
pub(crate) fn command_name(command: WebCommand) -> &'static str {
    match command {
        WebCommand::GetPlatformInfo => "get_platform_info",
        WebCommand::SelectNativeOpen => "select_native_open",
        WebCommand::SelectNativeSave => "select_native_save",
        WebCommand::ReadNativeText => "read_native_text",
        WebCommand::WriteNativeBytes => "write_native_bytes",
        WebCommand::WriteNativeSync => "write_native_sync",
        WebCommand::DetectNativeTarget => "detect_native_target",
        WebCommand::IsNativeSameDirectory => "is_native_same_directory",
        WebCommand::IsNativeTargetPresent => "is_native_target_present",
        WebCommand::ReleaseNativeFile => "release_native_file",
        WebCommand::OpenLogDirectory => "open_log_directory",
        WebCommand::PrintNativePdf => "print_native_pdf",
        WebCommand::ReadNativeResource => "read_native_resource",
        WebCommand::SyncWindowTheme => "sync_window_theme",
        WebCommand::WriteNativeZipManifest => "write_native_zip_manifest",
        WebCommand::RenderNativeDiagram => "render_native_diagram",
        WebCommand::PersistNativeBinding => "persist_native_binding",
        WebCommand::RemoveNativeBinding => "remove_native_binding",
        WebCommand::RestoreNativeBindings => "restore_native_bindings",
        WebCommand::LoadNativeWorkspace => "load_native_workspace",
        WebCommand::SaveNativeDocument => "save_native_document",
        WebCommand::DeleteNativeDocument => "delete_native_document",
        WebCommand::ListNativeRecoveries => "list_native_recoveries",
        WebCommand::ClearNativeRecoveries => "clear_native_recoveries",
        WebCommand::ImportNativeWorkspace => "import_native_workspace",
        WebCommand::WriteNativeWorkspaceKv => "write_native_workspace_kv",
        WebCommand::ListSystemFonts => "list_system_fonts",
        WebCommand::EncodeAvif => "encode_avif",
        WebCommand::PageExport => "page_export",
    }
}

#[cfg(test)]
mod tests {
    use super::{command_name, WebCommand};

    #[test]
    fn the_log_name_of_a_command_is_the_name_the_page_sends() {
        // 页面回传的命令名（serde 的 snake_case ✓）与日志里的命令名（`command_name` ✓）
        // 必须是**同一个字符串** ✓：不然跨侧配对就配不上 ✓，
        // 而配对不上时两侧各说各话 ✓，没人看得出来 ✓。
        let cases: [(WebCommand, &str); 29] = [
            (WebCommand::GetPlatformInfo, "get_platform_info"),
            (WebCommand::SelectNativeOpen, "select_native_open"),
            (WebCommand::SelectNativeSave, "select_native_save"),
            (WebCommand::ReadNativeText, "read_native_text"),
            (WebCommand::WriteNativeBytes, "write_native_bytes"),
            (WebCommand::WriteNativeSync, "write_native_sync"),
            (WebCommand::DetectNativeTarget, "detect_native_target"),
            (
                WebCommand::IsNativeSameDirectory,
                "is_native_same_directory",
            ),
            (
                WebCommand::IsNativeTargetPresent,
                "is_native_target_present",
            ),
            (WebCommand::ReleaseNativeFile, "release_native_file"),
            (WebCommand::PageExport, "page_export"),
            (WebCommand::OpenLogDirectory, "open_log_directory"),
            (WebCommand::PrintNativePdf, "print_native_pdf"),
            (WebCommand::ReadNativeResource, "read_native_resource"),
            (WebCommand::SyncWindowTheme, "sync_window_theme"),
            (
                WebCommand::WriteNativeZipManifest,
                "write_native_zip_manifest",
            ),
            (WebCommand::RenderNativeDiagram, "render_native_diagram"),
            (WebCommand::PersistNativeBinding, "persist_native_binding"),
            (WebCommand::RemoveNativeBinding, "remove_native_binding"),
            (WebCommand::RestoreNativeBindings, "restore_native_bindings"),
            (WebCommand::LoadNativeWorkspace, "load_native_workspace"),
            (WebCommand::SaveNativeDocument, "save_native_document"),
            (WebCommand::DeleteNativeDocument, "delete_native_document"),
            (WebCommand::ListNativeRecoveries, "list_native_recoveries"),
            (WebCommand::ClearNativeRecoveries, "clear_native_recoveries"),
            (WebCommand::ImportNativeWorkspace, "import_native_workspace"),
            (
                WebCommand::WriteNativeWorkspaceKv,
                "write_native_workspace_kv",
            ),
            (WebCommand::ListSystemFonts, "list_system_fonts"),
            (WebCommand::EncodeAvif, "encode_avif"),
        ];
        for (command, name) in cases {
            assert_eq!(command_name(command), name, "日志名与页面发的名字不一致");
            // 页面发的那个名字必须能解析回同一个变体 ✓。
            let parsed: WebCommand = serde_json::from_str(&format!("\"{name}\"")).unwrap();
            assert_eq!(parsed, command, "页面发的名字解析回了别的命令");
        }
    }
}

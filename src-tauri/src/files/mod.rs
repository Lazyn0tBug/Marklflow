//! 文件通道：门面与命令接线。
//!
//! **模型**：这一层把**授权层**（`access`）与**字节层**（`io`）的结论变成前端拿到的形状 ✓；
//! 命令都在这里接线，**都先过同一个来源守卫** ✓ ⇒ ⇒ 没有命令裸奔 ✓。
//! **依赖方向**：命令层 → access / io ✓ ⇒ ⇒ 那两层不反过来依赖命令层 ✓。
//! **不归它管**：授权怎么记 ✓、字节怎么读写 ✓ ⇒ ⇒ 那些在 access 与 io 里 ✓。

use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri_plugin_dialog::DialogExt;

use crate::commands::{command_name, WebCommand};
use crate::logging;
use crate::source_guard;

mod access;
mod io;

use access::status_of;
pub use access::{FileAccess, SelectedFile, TargetStatus};
use io::{commit_bytes, read_content, FILE_TOO_LARGE};

/// 取调用方身份并按允许范围判定。拒绝时返回共享稳定拒绝码。
/// 十个受保护入口都在任何文件、对话框或授权撤销的副作用之前调用它。
/// 判定结果留痕：守卫决策是安全事件，任何构建都该可观测。
fn ensure_allowed(command: &str, identity: &source_guard::Identity) -> Result<(), String> {
    match source_guard::check_source(identity, source_guard::ALLOWED_CALLERS) {
        Ok(()) => {
            tracing::info!(
                event = "source_decision",
                decision = "allow",
                command = command,
                window = identity.window_label.as_ref(),
                webview = identity.webview_label.as_ref(),
            );
            Ok(())
        }
        Err(code) => {
            tracing::warn!(
                event = "source_decision",
                decision = "deny",
                command = command,
                reason_code = code,
                window = identity.window_label.as_ref(),
                webview = identity.webview_label.as_ref(),
            );
            Err(code.to_owned())
        }
    }
}

/// 在命令 span 内执行命令体。
///
/// span 名为 `command`，是根 span 的直接子；判定与结果都记在该 span 内，
/// 事件名取契约的最小原生事件集（`source_decision`、`operation_result`）。
///
/// 守卫只在这里判定一次：放行记 `source_decision=allow`；拒绝时命令体不会执行，
/// 故由本层补一条 `operation_result=denied`——每个命令 span 都有结果事件，
/// 拒绝的最终结果不会只存在于守卫的返回值里。
///
/// **命令名由枚举给出** ✓：参数是 `WebCommand` ✓，名字由 `commands::command_name` 统一出 ✓——
/// 于是"受保护的命令"与"页面可回传的命令"**不可能各说各话** ✓：
/// 新加一个受保护命令而忘了进枚举 ✓，**编译不过** ✓。
/// 命令体拿到的是同一个名字 ✓，所以日志里的命令名与页面回传的名字必然一致 ✓。
fn in_command_span<T>(
    command: WebCommand,
    webview: &tauri::Webview,
    call_id: Option<&str>,
    body: impl FnOnce(std::time::Instant, &'static str) -> Result<T, String>,
) -> Result<T, NativeFailure> {
    let identity = source_guard::Identity::from_labels(webview.window().label(), webview.label());
    with_command_identity(command, &identity, call_id, body)
}

// The production entry supplies the owned native identity; this seam also lets tests
// exercise the same guard and command body without constructing a WebView.
fn with_command_identity<T>(
    command: WebCommand,
    identity: &source_guard::Identity,
    call_id: Option<&str>,
    body: impl FnOnce(std::time::Instant, &'static str) -> Result<T, String>,
) -> Result<T, NativeFailure> {
    let name = command_name(command);
    let valid_id = call_id.filter(|id| logging::valid_call_id(id));
    let span = logging::command_span(
        name,
        identity.window_label.as_ref(),
        identity.webview_label.as_ref(),
        valid_id,
    );
    span.in_scope(|| {
        let started = std::time::Instant::now();
        if let Err(code) = ensure_allowed(name, identity) {
            tracing::warn!(
                event = "operation_result",
                result = "denied",
                command = name,
                reason_code = code.as_str(),
                elapsed_ms = started.elapsed().as_millis(),
            );
            return Err(NativeFailure::from_code(code));
        }
        // Correlation is diagnostic only. Missing or malformed IDs are omitted
        // from the span and never change authorization or the business result.
        body(started, name).map_err(|code| failure_with_limit(code, command))
    })
}

/// **这一类失败带上上限** ✓ ⇒ ⇒ 前端能说清"多少" ✓（§8.5 ✓）。
///
/// **只有"超过大小上限"这一类带** ✓ ⇒ ⇒ 其余不带 ✓ ⇒ ⇒ 前端不必猜 ✓。
fn failure_with_limit(code: String, command: WebCommand) -> NativeFailure {
    let limit_bytes = if code == FILE_TOO_LARGE {
        limit_for(command)
    } else {
        None
    };
    NativeFailure { code, limit_bytes }
}

/// **这条命令的上限** ✓：**谁拥有这个事实，谁给出这个参数** ✓（§8.5 ✓）。
///
/// **没有上限的命令是 None** ✓ ⇒ ⇒ 那类失败不带参数 ✓。
fn limit_for(command: WebCommand) -> Option<u64> {
    match command {
        WebCommand::ReadNativeText => Some(READ_LIMIT),
        WebCommand::WriteNativeBytes | WebCommand::WriteNativeSync => Some(WRITE_LIMIT as u64),
        _ => None,
    }
}

pub const READ_LIMIT: u64 = 50 * 1024 * 1024;
pub const WRITE_LIMIT: usize = 100 * 1024 * 1024;

/// 原生命令失败的**稳定机器码** ✓（§9）：前端按码分流 ✓，拒绝不再靠子串匹配 ✓。
/// 用户可见的文案由前端按码映射 ✓：原生侧不产出用户文案 ✓（跨平台的文案要一致 ✓）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeFailure {
    /// 稳定机器码。
    pub code: String,
    /// **可展示的上限** ✓：**只有"超过大小上限"这一类有** ✓ ⇒ ⇒ 其余是没有 ✓。
    ///
    /// **谁拥有这个事实，谁给出这个参数** ✓（§8.5 ✓）⇒ ⇒ 前端能说清"多少" ✓
    /// ⇒ ⇒ 文案里不用猜 ✓。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub limit_bytes: Option<u64>,
}

impl NativeFailure {
    fn from_code(code: String) -> Self {
        NativeFailure {
            code,
            limit_bytes: None,
        }
    }
}

/// 系统对话框自身的失败。**与取消不同** ✓：取消是"未选" ✓（`Ok(None)` ✓），
/// 对话框故障才有码 ✓（§9）。
fn dialog_error(_: impl std::fmt::Display) -> String {
    "native-dialog-failed".into()
}

#[tauri::command]
pub async fn select_native_open(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
) -> Result<Option<Vec<SelectedFile>>, NativeFailure> {
    in_command_span(
        WebCommand::SelectNativeOpen,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            let outcome = paths_of(app, access);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(files) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        count = files.as_ref().map_or(0, std::vec::Vec::len),
                        elapsed_ms = elapsed,
                    );
                    Ok(files)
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
}

/// 选择器与拖放共用同一份扩展名清单 ✓（§5.4：两条入口的行为一致 ✓）。
const OPENABLE_EXTENSIONS: [&str; 5] = ["md", "markdown", "txt", "html", "htm"];

/// 这个路径是不是可打开的文档（按扩展名 ✓；大小写不敏感 ✓）。
fn is_openable(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            OPENABLE_EXTENSIONS.contains(&extension.to_ascii_lowercase().as_str())
        })
}

/// 拖放进来的文件：与选择器**同一套授权与身份** ✓（§5.4）——
/// 于是"拖进来的是刚才打开的那个文件"这种去重照样成立 ✓。
/// 只带授权与身份，**不带路径** ✓。
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DroppedFiles {
    pub files: Vec<SelectedFile>,
}

/// 给拖进来的文件签发授权。
///
/// 不可打开的直接忽略 ✓：**不铸授权** ✓ ⇒ 不留一份要回收的授权 ✓。
/// 铸出来的是读 + 写 ✓：与选择器一样 ✓（§3.2）。
pub fn grant_dropped(paths: Vec<PathBuf>, access: &FileAccess) -> Vec<SelectedFile> {
    paths
        .into_iter()
        .filter(|path| is_openable(path))
        .filter_map(|path| access.grant(path, true).ok())
        .collect()
}

/// 打开文件对话框并为选中的文件签发**读 + 写**授权 ✓：写能力只在用户显式触发保存时使用 ✓，
/// 建立授权本身不写任何字节 ✓。写回原文件不必再选一次 ✓。
fn paths_of(
    app: tauri::AppHandle,
    access: tauri::State<'_, FileAccess>,
) -> Result<Option<Vec<SelectedFile>>, String> {
    let paths = app
        .dialog()
        .file()
        .add_filter("Documents", &OPENABLE_EXTENSIONS)
        .blocking_pick_files();
    paths
        .map(|items| {
            let mut selected = Vec::new();
            for item in items {
                match item
                    .into_path()
                    .map_err(dialog_error)
                    .and_then(|path| access.grant(path, true))
                {
                    Ok(file) => selected.push(file),
                    Err(failure) => {
                        // **收回先前签发的那些** ✓ ⇒ ⇒ 授权状态归授权层管 ✓ ⇒⇒
                        // ⇒ ⇒ 这里不伸手进那张表 ✓ ⇒⇒ 一次锁 ✓ ⇒⇒ 与原先一样短 ✓。
                        let keys: Vec<String> = selected.into_iter().map(|file| file.key).collect();
                        access.release_all(&keys)?;
                        return Err(failure);
                    }
                }
            }
            Ok(selected)
        })
        .transpose()
}
#[tauri::command]
pub async fn select_native_save(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
    name: String,
) -> Result<Option<SelectedFile>, NativeFailure> {
    in_command_span(
        WebCommand::SelectNativeSave,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            if name.is_empty() || name.contains(['/', '\\', '\0']) || name == "." || name == ".." {
                tracing::warn!(
                    event = "operation_result",
                    result = "error",
                    command = cmd,
                    reason_code = "invalid-file-name",
                    elapsed_ms = started.elapsed().as_millis(),
                );
                return Err("invalid-file-name".into());
            }
            let granted = app
                .dialog()
                .file()
                .set_file_name(name)
                .blocking_save_file()
                .map(|p| access.grant(p.into_path().map_err(dialog_error)?, true))
                .transpose();
            let elapsed = started.elapsed().as_millis();
            match granted {
                Ok(file) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        granted = file.is_some(),
                        elapsed_ms = elapsed,
                    );
                    Ok(file)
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
}
#[tauri::command]
pub async fn read_native_text(
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
    key: String,
) -> Result<String, NativeFailure> {
    in_command_span(
        WebCommand::ReadNativeText,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            // 授权解析失败也是命令结果：早退路径同样记 operation_result，不留空白。
            let outcome = access.path(&key, false).and_then(|path| {
                // **摘要算的就是应用拿到的这份字节** ✓ ⇒ ⇒ 记下的就是"应用手上那一版" ✓。
                let content = read_content(&path)?;
                access.record_digest(&key, &content.digest)?;
                Ok(content.text)
            });
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(text) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        bytes = text.len(),
                        elapsed_ms = elapsed,
                    );
                    Ok(text)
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
}
/// **写回原文件** ✓：**与通用字节写入分开** ✓（§3.2 ✓）。
///
/// **通用入口只写选择器刚给的新目标** ✓ ⇒ ⇒ 那里没有"应用手上那一版" ✓
/// ⇒ ⇒ 无从复核 ✓。**原文件写回必须走这里** ✓ ⇒ ⇒ 复核是这条命令自带的 ✓
/// ⇒ ⇒ 前端不能选择不复核 ✓。
///
/// **期望摘要由原生侧取** ✓ ⇒ ⇒ 前端不传 ✓ ⇒ ⇒ 应用侧没有第二份事实会漂 ✓（§3.4 ✓）。
///
/// **复核在提交前** ✓ ⇒ ⇒ 目标被外部改过 ⇒ ⇒ 报 `write-target-changed` ✓
/// ⇒ ⇒ **不写它** ✓ ⇒ ⇒ 草稿与文件两边都不动 ✓ ⇒ ⇒ 交给用户决定 ✓（§6.1 ✓）。
///
/// **两种写回，两个基准** ✓（§6.1 ✓）：`overwrite` 说"这次是覆盖" ✓
/// ⇒ ⇒ 基准换成**"用户看到的那一版"** ✓ ⇒ ⇒ 其余那一条**只说基线，不说要不要复核** ✓
/// ⇒ ⇒ **前端不能选择不复核** ✓ ⇒ ⇒ 两条路都复核 ✓。
#[tauri::command]
pub async fn write_native_sync(
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
    key: String,
    bytes: Vec<u8>,
    overwrite: bool,
    allow_missing: bool,
) -> Result<TargetStatus, NativeFailure> {
    in_command_span(
        WebCommand::WriteNativeSync,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            let outcome = access.write(&key, &bytes, overwrite, allow_missing);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(status) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        status = status.name(),
                        bytes = bytes.len(),
                        elapsed_ms = elapsed,
                    );
                    Ok(status)
                }
                // **这些不是失败，是分支** ✓ ⇒ ⇒ **归到状态里** ✓ ⇒ ⇒ 应用侧按状态选处理 ✓
                // ⇒ ⇒ **检测与处理分开** ✓ ⇒ ⇒ 不是每个状态在原生侧写一堆逻辑 ✓。
                Err(code) => {
                    if let Some(status) = status_of(&code) {
                        tracing::info!(
                            event = "operation_result",
                            result = "ok",
                            command = cmd,
                            status = status.name(),
                            elapsed_ms = elapsed,
                        );
                        Ok(status)
                    } else {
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
            }
        },
    )
}
#[tauri::command]
pub async fn write_native_bytes(
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
    key: String,
    bytes: Vec<u8>,
) -> Result<(), NativeFailure> {
    in_command_span(
        WebCommand::WriteNativeBytes,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            let outcome = access.path_for_write(&key).and_then(|path| {
                // **通用入口不复核** ✓ ⇒ ⇒ 它写的是选择器刚给的目标 ✓ ⇒ ⇒ 那里没有基线 ✓。
                // **原文件写回走 `write_native_sync`** ✓ ⇒ ⇒ 那条才复核 ✓（§3.2 ✓）。
                commit_bytes(&path, &bytes, None, false)?;
                // **写出去的那份就是应用手上那一版** ✓ ⇒ ⇒ 记下来 ✓ ⇒ ⇒ 之后答"是" ✓。
                access.record_digest(&key, &crate::hash::sha256_hex(&bytes))?;
                Ok(())
            });
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(()) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        bytes = bytes.len(),
                        elapsed_ms = elapsed,
                    );
                    Ok(())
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
}
/// **问一句：这个目标现在是什么状态** ✓（§3.1 ✓、§6.1 ✓）。
///
/// **它答的是那个集合里的一个** ✓ ⇒ ⇒ **不在了与写不进去也在里面** ✓ ⇒ ⇒
/// **应用侧按状态选处理** ✓ ⇒ ⇒ **检测与处理分开** ✓ ⇒ ⇒
/// **那两条分支因此走得到** ✓ ⇒ ⇒ **不再靠一个报错来说"不在了"** ✓。
///
/// **摘要值不出原生侧** ✓ ⇒ ⇒ 应用侧没有第二份事实会漂 ✓（§3.4 ✓）。
#[tauri::command]
pub async fn detect_native_target(
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
    key: String,
) -> Result<TargetStatus, NativeFailure> {
    in_command_span(
        WebCommand::DetectNativeTarget,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            let outcome = access.detect(&key);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(status) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        status = status.name(),
                        elapsed_ms = elapsed,
                    );
                    Ok(status)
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
}
/// **问一句：那个目标还在吗** ✓（§3.1 ✓、§8.2 ✓）。
///
/// **只回一句是或不是** ✓ ⇒ ⇒ **目标没了 ⇒ ⇒ 回"否"** ✓ ⇒ ⇒ **不是报错** ✓
/// ⇒ ⇒ 那是**关联还有效吗**的答案 ✓ ⇒ ⇒ **不是写失败的结果** ✓（§8.2 ✓）。
///
/// **为什么要单独一句** ✓：目标是哪个文件、还在不在、是什么状态，**只有拿着路径的那一侧答得了** ✓
/// ⇒ ⇒ **那不是应用侧能问的** ✓ ⇒ ⇒ **路径不出原生侧** ✓（§3.4 ✓）。
#[tauri::command]
pub async fn is_native_target_present(
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
    key: String,
) -> Result<bool, NativeFailure> {
    in_command_span(
        WebCommand::IsNativeTargetPresent,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            let outcome = access.target_present(&key);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(present) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        present,
                        elapsed_ms = elapsed,
                    );
                    Ok(present)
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
}
/// **问一句：这两个文件在同一个目录里吗** ✓（§6.2 ✓）。
///
/// **只回一句是或不是** ✓ ⇒ ⇒ 路径不出原生侧 ✓ ⇒ ⇒ 应用侧拿不到路径 ✓（§3.4 ✓）。
/// **为什么要有这一句** ✓：另存为到别的目录 ⇒ ⇒ 正文里的相对图片引用会按新位置解释 ✓
/// ⇒ ⇒ 应用层要据此提示用户 ✓ ⇒ ⇒ 而"在不在同一个目录"只有拿着路径的那一侧答得了 ✓（§1.3 ✓）。
#[tauri::command]
pub async fn is_native_same_directory(
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
    first_key: String,
    second_key: String,
) -> Result<bool, NativeFailure> {
    in_command_span(
        WebCommand::IsNativeSameDirectory,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            let outcome = access.same_directory(&first_key, &second_key);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(same) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        same,
                        elapsed_ms = elapsed,
                    );
                    Ok(same)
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
}
/// 产品形态打印的回执与留证读数。
///
/// **回执与证据是两回事** ✓：回执给调用方（页面）✓，证据进日志 ✓。
/// 字节数、是否提交、临时文件清掉了没有，都是原生侧的观测 ✓——
/// 页面自述证明不了"提交成功才 saved" ✓，原生侧能证明 ✓。
struct PrintReceipt {
    /// 回执：**目标提交成功才是 `saved`** ✓；否则 `not-committed` ✓。
    receipt: &'static str,
    /// 产出的字节数 ✓。
    bytes: u64,
    /// 目标是否已提交 ✓（rename 成功才是提交 ✓）。
    committed: bool,
    /// **临时文件清掉了没有** ✓：提交要么把它改名成目标 ✓，要么删掉它 ✓，
    /// 而删不掉是有可能的 ✓（文件被占着 ✓）——清理的结果也得留证 ✓。
    pdf_temp_removed: bool,
}

/// 打印失败的读数：人读的原因 ✓ + 清理的结果 ✓。
///
/// 原因给页面 ✓（人读 ✓），日志用稳定码 ✓；
/// 清理的结果两边都要 ✓——冻结清单要"超时 → 删除" ✓，
/// 而日志证明不了删没删 ✓。
struct PrintFailureReading {
    /// 人读的原因短语 ✓。
    ///
    /// 默认构建里没人读它 ✓：命令边界只给固定码 ✓（原因不是码 ✓），
    /// 读它的是探针 ✓ ⇒ 而探针的打印路径是 Windows 专属 ✓ ⇒
    /// 于是只有「Windows + 带探针特性」这一种形状里它活着 ✓ ⇒
    /// 与本仓"死代码随平台与特性各占一半"的约定一致 ✓。
    ///
    /// **保持 `allow` 不用 `expect`** ✓：这个 lint 触发与否**取决于构建形状** ✓，
    /// `expect` 会在另一种形状里变成"未兑现" ⇒ ⇒ 构建失败 ✓ ⇒ ⇒ 故只能 `allow` ✓。
    #[cfg_attr(
        not(all(target_os = "windows", feature = "pdf-probe")),
        allow(
            dead_code,
            reason = "只有「Windows + 带探针特性」这一种形状里它活着，其余三种各有一半是死的"
        )
    )]
    reason: String,
    /// 临时文件清掉了没有 ✓。
    pdf_temp_removed: bool,
}

impl From<String> for PrintFailureReading {
    fn from(reason: String) -> Self {
        // 授权没解析出来 ✓：打印压根没开始 ✓，没有临时文件 ✓，也就没有可清的东西 ✓。
        PrintFailureReading {
            reason,
            pdf_temp_removed: true,
        }
    }
}

/// 把一段 HTML 静默打印成 PDF，落到用户在原生保存对话框里选定的目标。
///
/// 目标由 `select_native_save` 的授权给出（key）——**路径只在原生侧可见** ✓（前端拿不到 ✓）。
/// 打印完即释放该授权 ✓（成功失败都释放 ✓）。
/// 回执：**目标提交成功才 saved** ✓；失败时原文件保持不变 ✓。
///
/// 这是 D7 的产品形态入口 ✓；**不接生产 UI** ✓（M9 才接 ✓）。
#[tauri::command]
pub async fn print_native_pdf(
    webview: tauri::Webview,
    call_id: Option<String>,
    app: tauri::AppHandle,
    access: tauri::State<'_, FileAccess>,
    html: String,
    key: String,
) -> Result<String, NativeFailure> {
    // **走来源守卫** ✓：这个命令写文件 ✓，守卫是本项目唯一的隔离层 ✓。
    in_command_span(
        WebCommand::PrintNativePdf,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            let outcome = print_native_pdf_impl(&app, &access, &html, &key);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(receipt) => {
                    if receipt.committed {
                        tracing::info!(
                            event = "operation_result",
                            result = "ok",
                            command = cmd,
                            bytes = receipt.bytes,
                            elapsed_ms = elapsed,
                            committed = receipt.committed,
                            pdf_temp_removed = receipt.pdf_temp_removed,
                        );
                    } else {
                        // 印出来了但没提交成功：原文件还在，**不是 saved** ✓。
                        // 稳定码给证据看 ✓（人读的原因在返回值里 ✓）。
                        tracing::warn!(
                            event = "operation_result",
                            result = "error",
                            command = cmd,
                            reason_code = "print-not-committed",
                            bytes = receipt.bytes,
                            elapsed_ms = elapsed,
                            committed = receipt.committed,
                            pdf_temp_removed = receipt.pdf_temp_removed,
                        );
                    }
                    Ok(receipt.receipt.to_owned())
                }
                Err(failure) => {
                    tracing::warn!(
                        event = "operation_result",
                        result = "error",
                        command = cmd,
                        reason_code = "print-failed",
                        elapsed_ms = elapsed,
                        committed = false,
                        // 清理的结果也留证 ✓：失败路径上的临时文件同样可能删不掉 ✓。
                        pdf_temp_removed = failure.pdf_temp_removed,
                    );
                    // 打印路径的失败原因是**诊断句**（"打印宿主创建失败"）✓，不是机器码 ✓：
                    // 命令边界只给稳定的码 ✓（§3.1：打印路径不在 M4a 的范围 ✓）。
                    // 诊断句留在原生侧 ✓：探针按它取证 ✓（它直接读 impl 的回执 ✓）。
                    Err("print-failed".to_owned())
                }
            }
        },
    )
}

/// 取授权里的目标路径。
///
/// **取不到也把授权用掉** ✓：这次尝试已经用过它了 ✓——
/// 否则只读授权会活下来 ✓，"成败都释放"那句话就不成立 ✓。
///
/// **拿只读授权当写授权用，授权同样被用掉** ✓：这不是"没碰它"，是"用错了" ✓——
/// 授权是给这次尝试的 ✓，不是给以后随便什么时候的 ✓。
/// 页面若误传了只读的 key ✓，那个读能力会一并失效 ✓（较狠 ✓，但是有意的 ✓）。
///
/// 只有打印入口这么做 ✓：读入口的授权要活到正常清理 ✓（探针连着读两次 ✓）。
///
/// **打印入口对授权做的事** ✓：**消费它** ✓（误用即作废 ✓ ⇒ ⇒ 在共享层 ✓）⇒ ⇒
/// 打印 ⇒ ⇒ **无论成败都释放** ✓。
///
/// **每个平台一样** ✓ ⇒ ⇒ 这一段不碰平台 ✓ ⇒ ⇒ 可以单测 ✓（整条打印路径不行 ✓
/// ——它要一个 AppHandle ✓）⇒ ⇒ 于是"授权怎么算"这件事**在每个平台上都被断言** ✓。
fn with_print_grant<T>(
    access: &FileAccess,
    key: &str,
    run: impl FnOnce(&Path) -> Result<T, PrintFailureReading>,
) -> Result<T, PrintFailureReading> {
    // 授权里的路径才是目标：前端只知道 key ✓。
    // **授权的消费在共享层** ✓（`FileAccess::path_for_write` ✓）⇒ ⇒
    // 打印路径不再自带一份规则 ✓ ⇒ ⇒ 三条写路径给出同一个结果 ✓ ⇒ ⇒
    // **每个平台一样** ✓（此前没有静默打印能力的平台整条早退 ⇒ ⇒ 授权不被消费 ⇒ ⇒
    // 于是"授权怎么算"这件事又按平台分了 ⇒ ⇒ 同一个错位 ✓ ⇒ ⇒ 现在没有了 ✓）。
    let target = access.path_for_write(key)?;
    let outcome = run(&target);
    // 无论成败都释放授权：目标已定，继续留着没有意义 ✓。
    access.revoke(key);
    outcome
}

/// 静默打印的实现。**生产构建的一部分** ✓（M9 接入 ✓）。
///
/// **与平台无关的部分都在这里** ✓ ⇒ ⇒ 每个平台的**授权后果一样** ✓ ⇒ ⇒
/// 平台只决定"能不能打印" ✓（`platform::silent_print` ✓）⇒ ⇒ 不决定"授权怎么算" ✓。
fn print_native_pdf_impl(
    app: &tauri::AppHandle,
    access: &FileAccess,
    html: &str,
    key: &str,
) -> Result<PrintReceipt, PrintFailureReading> {
    with_print_grant(access, key, |target| {
        if crate::platform::silent_print::IS_AVAILABLE {
            crate::pdf_print::print_html_to_pdf(app, html, target).map_err(|failure| {
                PrintFailureReading {
                    reason: failure.reason,
                    pdf_temp_removed: failure.pdf_temp_removed,
                }
            })
        } else {
            // **这台机器没有这个能力** ✓ ⇒ ⇒ 明确说没有 ✓（说法只有一处 ✓）⇒ ⇒
            // 目标没被动过 ✓（还没有临时文件 ✓ ⇒ ⇒ 所以没有可清的东西 ✓）。
            Err(PrintFailureReading {
                reason: crate::platform::silent_print::UNAVAILABLE.to_owned(),
                pdf_temp_removed: true,
            })
        }
    })
    .map(|outcome| PrintReceipt {
        receipt: if outcome.committed {
            "saved"
        } else {
            "not-committed"
        },
        bytes: outcome.bytes,
        committed: outcome.committed,
        pdf_temp_removed: outcome.pdf_temp_removed,
    })
}

#[tauri::command]
pub fn release_native_file(
    webview: tauri::Webview,
    call_id: Option<String>,
    access: tauri::State<'_, FileAccess>,
    key: String,
) -> Result<(), NativeFailure> {
    in_command_span(
        WebCommand::ReleaseNativeFile,
        &webview,
        call_id.as_deref(),
        |started, cmd| {
            let outcome = access.release(&key);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(()) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        elapsed_ms = elapsed,
                    );
                    Ok(())
                }
                Err(code) => {
                    tracing::warn!(
                        event = "operation_result",
                        result = "error",
                        command = cmd,
                        reason_code = code.as_str(),
                        elapsed_ms = elapsed,
                    );
                    Err(code)
                }
            }
        },
    )
}

/// **两端共用的那份契约** ✓（`docs/contracts/file-read.json` ✓）。
#[cfg(test)]
pub(super) fn shared_contract() -> serde_json::Value {
    let raw = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../docs/contracts/file-read.json"
    ))
    .expect("the shared file-read contract must be readable");
    serde_json::from_str(&raw).expect("the shared file-read contract must be valid json")
}

#[cfg(test)]
mod tests {
    use super::access::internal_error;
    use super::io::io_error;
    use super::*;
    use std::sync::Mutex;

    fn diagnostic_ids_do_not_change_file_writes_or_business_failures() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("ls1.md");
        let oversized_id = "x".repeat(65);
        for id in [
            Some("valid-call_1"),
            None,
            Some(""),
            Some("secret invalid id"),
            Some(oversized_id.as_str()),
        ] {
            std::fs::write(&target, b"before").unwrap();
            let mut writes = 0;
            let result = with_command_identity(
                WebCommand::WriteNativeBytes,
                &source_guard::MAIN_WINDOW,
                id,
                |_, _| {
                    writes += 1;
                    commit_bytes(&target, b"after", None, false)?;
                    Ok(5usize)
                },
            );
            assert_eq!(result.unwrap(), 5);
            assert_eq!(writes, 1);
            assert_eq!(std::fs::read(&target).unwrap(), b"after");

            let failure = with_command_identity::<()>(
                WebCommand::WriteNativeBytes,
                &source_guard::MAIN_WINDOW,
                id,
                |_, _| Err(FILE_TOO_LARGE.to_owned()),
            )
            .unwrap_err();
            assert_eq!(failure.code, FILE_TOO_LARGE);
            assert_eq!(failure.limit_bytes, Some(WRITE_LIMIT as u64));
        }
    }

    fn invalid_or_missing_ids_do_not_bypass_source_denial() {
        for identity in [
            source_guard::OUTPUT_HOST,
            source_guard::Identity::declared("main", "other"),
        ] {
            for id in [Some("valid-call"), None, Some("secret invalid id")] {
                let mut invoked = false;
                let result =
                    with_command_identity(WebCommand::ReadNativeText, &identity, id, |_, _| {
                        invoked = true;
                        Ok(())
                    });
                assert_eq!(result.unwrap_err().code, source_guard::SOURCE_DENIED);
                assert!(!invoked);
            }
        }
    }

    #[test]
    fn diagnostic_ids_preserve_business_results_source_guards_and_log_redaction() {
        #[derive(Clone)]
        struct Captured(std::sync::Arc<Mutex<Vec<u8>>>);
        impl std::io::Write for Captured {
            fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
                self.0.lock().unwrap().extend_from_slice(bytes);
                Ok(bytes.len())
            }
            fn flush(&mut self) -> std::io::Result<()> {
                Ok(())
            }
        }
        let captured = std::sync::Arc::new(Mutex::new(Vec::new()));
        let writer = captured.clone();
        let subscriber = tracing_subscriber::fmt()
            .json()
            .with_span_events(tracing_subscriber::fmt::format::FmtSpan::NEW)
            .with_writer(move || Captured(writer.clone()))
            .finish();
        // Exercise all calls sharing the command callsite under one subscriber.
        // Parallel no-subscriber cases must not become the log fixture's environment.
        tracing::subscriber::with_default(subscriber, || {
            diagnostic_ids_do_not_change_file_writes_or_business_failures();
            invalid_or_missing_ids_do_not_bypass_source_denial();
            for id in [Some("valid-call_1"), None, Some("secret invalid id")] {
                with_command_identity(
                    WebCommand::ReadNativeText,
                    &source_guard::MAIN_WINDOW,
                    id,
                    |_, _| {
                        tracing::info!(event = "operation_result", result = "ok");
                        Ok(())
                    },
                )
                .unwrap();
            }
        });
        let output = String::from_utf8(captured.lock().unwrap().clone()).unwrap();
        assert!(output.contains("valid-call_1"));
        assert!(!output.contains("secret"));
        let records: Vec<serde_json::Value> = output
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        let results: Vec<_> = records
            .iter()
            .filter(|record| {
                record["fields"]["event"] == "operation_result"
                    && record["fields"]["result"] == "ok"
            })
            .collect();
        assert_eq!(results.len(), 3);
        assert_eq!(results[0]["span"]["call_id"], "valid-call_1");
        assert_eq!(results[1]["span"]["call_id"], "");
        assert_eq!(results[2]["span"]["call_id"], "");
    }

    #[test]
    fn io_failures_are_told_apart_by_reason() {
        // 目标不存在与权限不足要能分开：UI 要区分"文件被移走"与"磁盘写不进去"（§9）。
        assert_eq!(
            io_error(&std::io::Error::from(std::io::ErrorKind::NotFound)),
            "native-target-missing"
        );
        assert_eq!(
            io_error(&std::io::Error::from(std::io::ErrorKind::PermissionDenied)),
            "native-permission-denied"
        );
        assert_eq!(
            io_error(&std::io::Error::from(std::io::ErrorKind::BrokenPipe)),
            "native-io-failed"
        );
        // 对话框故障与取消不同：取消是"未选"，没有码。
        assert_eq!(dialog_error("dialog exploded"), "native-dialog-failed");
        assert_eq!(internal_error("poisoned"), "native-internal-failed");
    }

    #[test]
    fn the_failure_shape_is_an_object_with_a_code() {
        // 前端按**对象**读失败 ✓（不再靠子串匹配 ✓）：形状固定为 {code} ✓。
        let value =
            serde_json::to_value(NativeFailure::from_code("native-io-failed".to_owned())).unwrap();
        assert_eq!(value, serde_json::json!({"code":"native-io-failed"}));
    }

    #[test]
    fn a_print_attempt_releases_the_grant_whether_it_succeeded_or_not() {
        // **打印入口对授权做的事** ✓：消费 ⇒ ⇒ 打印 ⇒ ⇒ 无论成败都释放 ✓。
        // **每个平台一样** ✓ ⇒ ⇒ 这一条在每个平台上都被断言 ✓（与平台无关 ✓）⇒ ⇒
        // 此前没有静默打印能力的平台整条早退 ⇒ ⇒ 授权不被消费 ⇒ ⇒ 那时这条不成立 ✓。
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("printed.md");
        std::fs::write(&path, b"x").unwrap();
        let access = FileAccess::default();
        let granted = access.grant(path.clone(), true).unwrap();
        let outcome: Result<(), PrintFailureReading> =
            with_print_grant(&access, &granted.key, |_target| {
                Err(PrintFailureReading {
                    reason: "这一次打印失败了".to_owned(),
                    pdf_temp_removed: true,
                })
            });
        assert!(outcome.is_err());
        // 无论成败都释放 ⇒ 授权不再可用 ✓。
        assert_eq!(
            access.path(&granted.key, false).unwrap_err(),
            "unknown-file-key".to_owned()
        );
    }

    #[test]
    fn a_print_attempt_with_a_read_only_grant_never_reaches_the_print() {
        // **误用即作废** ✓ ⇒ ⇒ 只读授权当写授权用 ⇒ ⇒ 这次尝试没有开始 ✓ ⇒ ⇒
        // 但授权**已经被用掉** ✓（与平台无关 ✓）⇒ ⇒ 与另外两条写路径一致 ✓。
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("read-only.md");
        std::fs::write(&path, b"x").unwrap();
        let access = FileAccess::default();
        let granted = access.grant(path.clone(), false).unwrap();
        let mut reached = false;
        let outcome: Result<(), PrintFailureReading> =
            with_print_grant(&access, &granted.key, |_target| {
                reached = true;
                Ok(())
            });
        assert_eq!(
            outcome.unwrap_err().reason,
            "file-capability-mismatch".to_owned()
        );
        assert!(!reached, "这次尝试没有开始");
        assert_eq!(
            access.path(&granted.key, false).unwrap_err(),
            "unknown-file-key".to_owned()
        );
    }

    #[test]
    fn dropped_files_get_the_same_grants_as_the_picker() {
        let dir = tempfile::tempdir().unwrap();
        let note = dir.path().join("note.md");
        std::fs::write(&note, b"x").unwrap();
        let picture = dir.path().join("picture.png");
        std::fs::write(&picture, b"x").unwrap();
        let access = FileAccess::default();
        let dropped = grant_dropped(vec![note.clone(), picture], &access);
        // 不可打开的直接忽略 ✓：不铸授权 ✓ ⇒ 不留要回收的授权 ✓。
        assert_eq!(dropped.len(), 1);
        assert_eq!(dropped[0].name, "note.md");
        // 与选择器同一套授权与身份 ✓：同一个文件 ⇒ 同一个身份 ✓（去重因此成立 ✓）。
        let picked = access.grant(note, true).unwrap();
        assert_eq!(dropped[0].reference, picked.reference);
    }

    #[test]
    fn only_the_documented_extensions_are_openable() {
        assert!(is_openable(Path::new("a.md")));
        assert!(is_openable(Path::new("a.MD")));
        assert!(is_openable(Path::new("a.markdown")));
        assert!(is_openable(Path::new("a.txt")));
        assert!(is_openable(Path::new("a.html")));
        assert!(is_openable(Path::new("a.htm")));
        assert!(!is_openable(Path::new("a.png")));
        assert!(!is_openable(Path::new("a")));
    }

    #[test]
    fn the_size_failure_carries_the_limit_of_its_command() {
        // **读与写各有各的上限** ✓ ⇒ ⇒ 谁拥有这个事实谁给出 ✓（§8.5 ✓）。
        assert_eq!(
            failure_with_limit(FILE_TOO_LARGE.into(), WebCommand::ReadNativeText).limit_bytes,
            Some(READ_LIMIT)
        );
        assert_eq!(
            failure_with_limit(FILE_TOO_LARGE.into(), WebCommand::WriteNativeBytes).limit_bytes,
            Some(WRITE_LIMIT as u64)
        );
        // **写回原文件那条也有上限** ✓ ⇒ ⇒ 它与通用写入同上限 ✓ ⇒ ⇒ 说得出是多少 ✓。
        assert_eq!(
            failure_with_limit(FILE_TOO_LARGE.into(), WebCommand::WriteNativeSync).limit_bytes,
            Some(WRITE_LIMIT as u64)
        );
        // **别的失败不带上限** ✓ ⇒ ⇒ 前端不必猜 ✓。
        assert_eq!(
            failure_with_limit("native-io-failed".into(), WebCommand::ReadNativeText).limit_bytes,
            None
        );
        // **没有上限的命令也不带** ✓。
        assert_eq!(limit_for(WebCommand::SelectNativeOpen), None);
        // **不带上限时载荷里没有这一项** ✓ ⇒ ⇒ 前端拿到的是可选字段 ✓。
        let value =
            serde_json::to_value(NativeFailure::from_code("native-io-failed".to_owned())).unwrap();
        assert!(value.get("limitBytes").is_none());
        // **带上限时载荷里就有** ✓ ⇒ ⇒ 前端能说清是多少 ✓。
        let value = serde_json::to_value(failure_with_limit(
            FILE_TOO_LARGE.into(),
            WebCommand::ReadNativeText,
        ))
        .unwrap();
        assert_eq!(
            value.get("limitBytes").and_then(serde_json::Value::as_u64),
            Some(READ_LIMIT)
        );
    }

    /// **两个上限与契约相等** ✓。
    ///
    /// **原生侧各有一份常量** ✓ ⇒ ⇒ 契约是那一份事实 ✓ ⇒ ⇒ 这里盯住它 ✓
    /// ⇒ ⇒ 改契约而忘了改这边 ⇒ ⇒ **红** ✓（§5.1 ✓：两端不会给出不同的可导入集合 ✓）。
    #[test]
    fn the_limits_match_the_shared_contract() {
        let contract = shared_contract();
        assert_eq!(
            contract["limits"]["importBytes"].as_u64(),
            Some(READ_LIMIT),
            "the import limit must match the shared contract"
        );
        assert_eq!(
            contract["limits"]["nativeWriteBytes"].as_u64(),
            Some(WRITE_LIMIT as u64),
            "the native write limit must match the shared contract"
        );
    }
}

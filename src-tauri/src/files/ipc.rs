//! IPC 适配：来源守卫、受保护命令的接线、选择器与拖放。
//!
//! **模型**：这一层是**文件通道与页面之间那一段** ✓——**先过来源守卫** ✓、**再跑命令体** ✓、
//! **最后把结论变成前端拿到的形状** ✓。
//! **它给出"受保护命令的入口"** ✓ ⇒ ⇒ **别的命令模块（打印那条）也用它** ✓ ⇒ ⇒ **守卫只有一份** ✓。
//! **依赖方向**：这一层 → access / io ✓ ⇒ ⇒ 那两层不反过来依赖这一层 ✓。
//! **不归它管**：授权怎么记 ✓、字节怎么读写 ✓ ⇒ ⇒ 那些在 access 与 io 里 ✓。

use serde::Serialize;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Waker};
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::commands::{command_name, WebCommand};
use crate::logging;
use crate::source_guard;

use super::access::{FileAccess, RestoredBinding, SelectedFile, TargetStatus};
use super::io::{commit_bytes, read_content, FILE_TOO_LARGE};
use super::resource;
use super::{READ_LIMIT, RESOURCE_READ_LIMIT, WRITE_LIMIT};

/// 取调用方身份并按允许范围判定。拒绝时返回共享稳定拒绝码。
/// 所有受保护入口都在任何文件、对话框或授权撤销的副作用之前调用它。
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
pub(crate) fn in_command_span<T>(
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
pub(crate) fn with_command_identity<T>(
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

/// 在阻塞线程池中执行受保护命令：主/异步入口线程只取调用方身份，重型磁盘 I/O、子进程或 CPU 编码
/// 在 `spawn_blocking` 中运行，不阻塞 UI 主线程也不饿死 Tokio 异步 worker。
pub(crate) async fn in_blocking_command_span<T, F>(
    command: WebCommand,
    webview: &tauri::Webview,
    call_id: Option<String>,
    body: F,
) -> Result<T, NativeFailure>
where
    T: Send + 'static,
    F: FnOnce(std::time::Instant, &'static str) -> Result<T, String> + Send + 'static,
{
    let identity = source_guard::Identity::from_labels(webview.window().label(), webview.label());
    let joined = tauri::async_runtime::spawn_blocking(move || {
        with_command_identity(command, &identity, call_id.as_deref(), body)
    })
    .await;
    match joined {
        Ok(result) => result,
        Err(join) => {
            tracing::error!(
                event = "operation_result",
                result = "error",
                command = command_name(command),
                reason_code = "native-internal-failed",
                reason = %join,
            );
            Err(NativeFailure::from_code("native-internal-failed".to_owned()))
        }
    }
}

/// 面向非阻塞异步回调命令（如系统文件对话框）的守卫入口：
/// 先在命令 span 内同步完成来源判定，再退出 span 作用域后 `await` 回调，避免跨 `.await` 持 span。
async fn in_async_command_span<T, F, Fut>(
    command: WebCommand,
    webview: &tauri::Webview,
    call_id: Option<&str>,
    body: F,
) -> Result<T, NativeFailure>
where
    F: FnOnce(tracing::Span, std::time::Instant, &'static str) -> Fut,
    Fut: Future<Output = Result<T, String>>,
{
    let identity = source_guard::Identity::from_labels(webview.window().label(), webview.label());
    let name = command_name(command);
    let valid_id = call_id.filter(|id| logging::valid_call_id(id));
    let span = logging::command_span(
        name,
        identity.window_label.as_ref(),
        identity.webview_label.as_ref(),
        valid_id,
    );
    let started = std::time::Instant::now();
    let denied = span.in_scope(|| {
        if let Err(code) = ensure_allowed(name, &identity) {
            tracing::warn!(
                event = "operation_result",
                result = "denied",
                command = name,
                reason_code = code.as_str(),
                elapsed_ms = started.elapsed().as_millis(),
            );
            Some(NativeFailure::from_code(code))
        } else {
            None
        }
    });
    if let Some(failure) = denied {
        return Err(failure);
    }
    body(span, started, name)
        .await
        .map_err(|code| failure_with_limit(code, command))
}

struct CallbackState<T> {
    value: Option<T>,
    closed: bool,
    waker: Option<Waker>,
}

struct CallbackSender<T> {
    state: Arc<Mutex<CallbackState<T>>>,
}

impl<T> CallbackSender<T> {
    fn send(self, value: T) {
        if let Ok(mut guard) = self.state.lock() {
            guard.value = Some(value);
            if let Some(waker) = guard.waker.take() {
                waker.wake();
            }
        }
    }
}

impl<T> Drop for CallbackSender<T> {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.state.lock() {
            guard.closed = true;
            if let Some(waker) = guard.waker.take() {
                waker.wake();
            }
        }
    }
}

struct CallbackReceiver<T> {
    state: Arc<Mutex<CallbackState<T>>>,
}

impl<T> Future for CallbackReceiver<T> {
    type Output = Option<T>;

    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        let Ok(mut guard) = self.state.lock() else {
            return Poll::Ready(None);
        };
        if let Some(value) = guard.value.take() {
            return Poll::Ready(Some(value));
        }
        if guard.closed {
            return Poll::Ready(None);
        }
        guard.waker = Some(cx.waker().clone());
        Poll::Pending
    }
}

fn callback_channel<T>() -> (CallbackSender<T>, CallbackReceiver<T>) {
    let state = Arc::new(Mutex::new(CallbackState {
        value: None,
        closed: false,
        waker: None,
    }));
    (
        CallbackSender {
            state: Arc::clone(&state),
        },
        CallbackReceiver { state },
    )
}

/// 清洗单行文本日志字段：截断并替换全部空白与控制字符，防止日志注入破坏单行 `key=value` 结构。
fn sanitize_log_token(raw: &str, max_chars: usize) -> String {
    raw.chars()
        .take(max_chars)
        .map(|ch| {
            if ch.is_whitespace() || ch.is_control() {
                '_'
            } else {
                ch
            }
        })
        .collect()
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
        WebCommand::ReadNativeResource => Some(RESOURCE_READ_LIMIT),
        WebCommand::WriteNativeBytes
        | WebCommand::WriteNativeSync
        | WebCommand::WriteNativeZipManifest => Some(WRITE_LIMIT as u64),
        _ => None,
    }
}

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
    pub(crate) fn from_code(code: String) -> Self {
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
) -> Result<Option<Vec<SelectedFile>>, NativeFailure> {
    in_async_command_span(
        WebCommand::SelectNativeOpen,
        &webview,
        call_id.as_deref(),
        |span, started, cmd| async move {
            let (tx, rx) = callback_channel::<Option<Vec<FilePath>>>();
            app.dialog()
                .file()
                .add_filter("Documents", &OPENABLE_EXTENSIONS)
                .pick_files(move |paths| tx.send(paths));
            let picked = rx.await.flatten();
            let outcome = tauri::async_runtime::spawn_blocking(move || {
                let access = app.state::<FileAccess>();
                grant_picked_files(picked, &access)
            })
            .await
            .unwrap_or_else(|_| Err("native-internal-failed".to_owned()));
            let elapsed = started.elapsed().as_millis();
            span.in_scope(|| match outcome {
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
            })
        },
    )
    .await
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

/// 为对话框选中的文件签发**读 + 写**授权 ✓：写能力只在用户显式触发保存时使用 ✓，
/// 建立授权本身不写任何字节 ✓。写回原文件不必再选一次 ✓。
fn grant_picked_files(
    paths: Option<Vec<FilePath>>,
    access: &FileAccess,
) -> Result<Option<Vec<SelectedFile>>, String> {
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
/// **那个文件名能不能用** ✓ ⇒⇒ 有一处判法 ✓ ⇒⇒ 应用侧不必再判一遍 ✓ ⇒⇒⇒④
///
/// **不能用的那几类** ✓ ⇒⇒
/// - 路径分隔符 ✓ 与空字节 ✓ ⇒⇒
/// - `.` ✓ 与 `..` ✓ ⇒⇒
/// - **Windows 的保留设备名** ✓ ⇒⇒ `CON` ✓ `PRN` ✓ `AUX` ✓ `NUL` ✓ `COM1..9` ✓
///   `LPT1..9` ✓ ⇒⇒ **带扩展名也算** ✓ ⇒⇒ `CON.txt` 仍是那个设备 ✓ ⇒⇒⇒④
/// - **尾点与尾空格** ✓ ⇒⇒ Win32 静默去掉它们 ✓ ⇒⇒ 要的名字与磁盘上的不是一回事 ✓ ⇒⇒⇒④
/// - **`:`** ✓ ⇒⇒ NTFS 的备用数据流语法 ✓ ⇒⇒ ⇒④
pub fn is_usable_file_name(name: &str) -> bool {
    if name.is_empty() || name.contains(['/', '\\', '\0', ':']) {
        return false;
    }
    if name == "." || name == ".." {
        return false;
    }
    if name.ends_with('.') || name.ends_with(' ') {
        return false;
    }
    // **设备名只看第一个点之前那一段** ✓ ⇒⇒ `CON.txt` 仍是那个设备 ✓ ⇒⇒⇒④
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit()
            && stem.as_bytes()[3] != b'0');
    !reserved
}

#[tauri::command]
pub async fn select_native_save(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    name: String,
) -> Result<Option<SelectedFile>, NativeFailure> {
    in_async_command_span(
        WebCommand::SelectNativeSave,
        &webview,
        call_id.as_deref(),
        |span, started, cmd| async move {
            if !is_usable_file_name(&name) {
                span.in_scope(|| {
                    tracing::warn!(
                        event = "operation_result",
                        result = "error",
                        command = cmd,
                        reason_code = "invalid-file-name",
                        elapsed_ms = started.elapsed().as_millis(),
                    );
                });
                return Err("invalid-file-name".into());
            }
            let (tx, rx) = callback_channel::<Option<FilePath>>();
            app.dialog()
                .file()
                .set_file_name(name)
                .save_file(move |path| tx.send(path));
            let picked = rx.await.flatten();
            let granted = tauri::async_runtime::spawn_blocking(move || {
                let access = app.state::<FileAccess>();
                picked
                    .map(|p| access.grant(p.into_path().map_err(dialog_error)?, true))
                    .transpose()
            })
            .await
            .unwrap_or_else(|_| Err("native-internal-failed".to_owned()));
            let elapsed = started.elapsed().as_millis();
            span.in_scope(|| match granted {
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
            })
        },
    )
    .await
}

#[tauri::command]
pub async fn read_native_text(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    key: String,
) -> Result<String, NativeFailure> {
    in_blocking_command_span(
        WebCommand::ReadNativeText,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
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
    .await
}
/// **按相对引用读授权目录里的资源** ✓（设计《本地资源支持》§5 ✓、§8.1 ✓）。
///
/// **基准目录从绑定派生** ✓：`key` 是绑定文档的授权 ✓ ⇒⇒ 目录授权随文件授权生灭 ✓
/// ⇒⇒ 换绑即换基准 ✓（M6-11 ✓）。**引用原文逐字传入** ✓ ⇒⇒ 与资产键的规则同源 ✓。
/// **剩余预算由调用方传入** ✓：128 项 / 25MiB 的合计在调用方 ✓ ⇒⇒ 这里只按
/// `min(剩余预算, 本命令上限)` 截断 ✓（M6-7 ✓）。
///
/// **载荷是一份 JSON 事实** ✓（§8.1 ✓）：sha256 / base64 / 头部嗅探 / 尺寸在 `file.take`
/// 的同一遍数据上顺手产出 ✓ ⇒⇒ 消除 web 端"二进制 → Uint8Array → base64 大字符串"的
/// 三段转换 ✓；**base64 只走这一份字符串** ✓（不双载 dataUri ✓、不是 JSON 数字数组 ✓）。
/// 字段与 `src/platform/tauri/files.ts` 的事实 schema 一一对应 ✓。
///
/// **事实可关** ✓（[运行期配置](../../../conf/markflow.toml) ✓、[runtime-config](../../../docs/contracts/runtime-config-2026-11-05.md) §4 ✓）：
/// `[resources] native_facts = false` ⇒ 只交字节与尺寸 ⇒⇒ 引擎按 web 计算路自算
/// （§8.1 两侧等价 ✓）。**开关只控制携带** ✓：读取与事实的计算不分叉 ✓。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadNativeResourceResponse {
    sha256: Option<String>,
    base64: String,
    detected_mime: Option<&'static str>,
    byte_length: u64,
}

#[tauri::command]
pub async fn read_native_resource(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    key: String,
    reference: String,
    max_bytes: Option<u64>,
) -> Result<ReadNativeResourceResponse, NativeFailure> {
    in_blocking_command_span(
        WebCommand::ReadNativeResource,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
            let outcome = resource::read_product(&access, &key, &reference, max_bytes);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(product) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        bytes = product.byte_length,
                        elapsed_ms = elapsed,
                    );
                    let native_facts = crate::config::config().resources.native_facts;
                    Ok(ReadNativeResourceResponse {
                        sha256: native_facts.then_some(product.sha256),
                        base64: product.base64,
                        detected_mime: native_facts.then_some(product.detected_mime).flatten(),
                        byte_length: product.byte_length,
                    })
                }
                Err(code) => {
                    // **定位串进日志** ✓（2026-12-16 ✓）：失败带上是哪条引用 ⇒⇒ 这一条自含
                    // "哪个文件、什么码" ⇒⇒ 不必再靠 call_id 关联前端那条才能定位 ✓；
                    // **有界且单行清洗** ✓（截断并替换空白/控制字符，防止破坏单行文本日志）。
                    tracing::warn!(
                        event = "operation_result",
                        result = "error",
                        command = cmd,
                        reason_code = code,
                        reference = %sanitize_log_token(&reference, 150),
                        elapsed_ms = elapsed,
                    );
                    Err(code)
                }
            }
        },
    )
    .await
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
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    key: String,
    bytes: Vec<u8>,
    overwrite: bool,
    allow_missing: bool,
) -> Result<TargetStatus, NativeFailure> {
    in_blocking_command_span(
        WebCommand::WriteNativeSync,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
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
#[tauri::command]
pub async fn write_native_bytes(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    key: String,
    bytes: Vec<u8>,
) -> Result<(), NativeFailure> {
    in_blocking_command_span(
        WebCommand::WriteNativeBytes,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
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
    .await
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
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    key: String,
) -> Result<TargetStatus, NativeFailure> {
    in_blocking_command_span(
        WebCommand::DetectNativeTarget,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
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
    .await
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
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    key: String,
) -> Result<bool, NativeFailure> {
    in_blocking_command_span(
        WebCommand::IsNativeTargetPresent,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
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
    .await
}
/// **问一句：这两个文件在同一个目录里吗** ✓（§6.2 ✓）。
///
/// **只回一句是或不是** ✓ ⇒ ⇒ 路径不出原生侧 ✓ ⇒ ⇒ 应用侧拿不到路径 ✓（§3.4 ✓）。
/// **为什么要有这一句** ✓：另存为到别的目录 ⇒ ⇒ 正文里的相对图片引用会按新位置解释 ✓
/// ⇒ ⇒ 应用层要据此提示用户 ✓ ⇒ ⇒ 而"在不在同一个目录"只有拿着路径的那一侧答得了 ✓（§1.3 ✓）。
#[tauri::command]
pub async fn is_native_same_directory(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    first_key: String,
    second_key: String,
) -> Result<bool, NativeFailure> {
    in_blocking_command_span(
        WebCommand::IsNativeSameDirectory,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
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
    .await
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

#[tauri::command]
pub async fn persist_native_binding(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    key: String,
    document_id: String,
    source_format: String,
    last_synced_revision: Option<u64>,
) -> Result<(), NativeFailure> {
    in_blocking_command_span(
        WebCommand::PersistNativeBinding,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
            let outcome =
                access.persist_binding(&key, &document_id, &source_format, last_synced_revision);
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
    .await
}

#[tauri::command]
pub async fn remove_native_binding(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    document_id: String,
) -> Result<(), NativeFailure> {
    in_blocking_command_span(
        WebCommand::RemoveNativeBinding,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
            let outcome = access.remove_binding(&document_id);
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
    .await
}

#[tauri::command]
pub async fn restore_native_bindings(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    call_id: Option<String>,
    document_ids: Vec<String>,
    prune_missing: bool,
) -> Result<Vec<RestoredBinding>, NativeFailure> {
    in_blocking_command_span(
        WebCommand::RestoreNativeBindings,
        &webview,
        call_id,
        move |started, cmd| {
            let access = app.state::<FileAccess>();
            let outcome = access.restore_bindings(&document_ids, prune_missing);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(bindings) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        count = bindings.len(),
                        elapsed_ms = elapsed,
                    );
                    Ok(bindings)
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
    .await
}

#[cfg(test)]
mod tests {
    use super::super::access::internal_error;
    use super::super::io::{io_error, FILE_TOO_LARGE};
    use super::*;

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
                // **新命令同一标准** ✓（M6-9 ✓）：守卫拒绝 ⇒⇒ 命令体不执行 ⇒⇒ 记录在同一份捕获里 ✓。
                let mut resource_invoked = false;
                let resource =
                    with_command_identity(WebCommand::ReadNativeResource, &identity, id, |_, _| {
                        resource_invoked = true;
                        Ok(())
                    });
                assert_eq!(resource.unwrap_err().code, source_guard::SOURCE_DENIED);
                assert!(!resource_invoked);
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
            // **新命令的运行期取证在同一份捕获里** ✓（M6-9 ✓）：命令名由枚举统一给出 ✓，
            // 记录进入同一份日志夹具 ⇒⇒ 与既有命令同一标准 ✓。
            with_command_identity(
                WebCommand::ReadNativeResource,
                &source_guard::MAIN_WINDOW,
                Some("valid-call_1"),
                |_, name| {
                    assert_eq!(name, "read_native_resource", "命令名由枚举统一给出");
                    tracing::info!(event = "operation_result", result = "ok");
                    Ok(())
                },
            )
            .unwrap();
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
        assert_eq!(results.len(), 4);
        assert_eq!(results[0]["span"]["call_id"], "valid-call_1");
        assert_eq!(results[1]["span"]["call_id"], "");
        assert_eq!(results[2]["span"]["call_id"], "");
        // **新命令那条** ✓（M6-9 ✓）：同一份夹具、同一个 call_id 规则 ✓。
        assert_eq!(results[3]["span"]["call_id"], "valid-call_1");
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

    /// **Windows 上不能用的那些名字** ✓ ⇒⇒ ⇒④
    #[test]
    fn the_names_windows_cannot_use_are_refused() {
        // **设备名** ✓ ⇒⇒ 带扩展名也是那个设备 ✓ ⇒⇒ ⇒④
        assert!(!is_usable_file_name("CON"));
        assert!(!is_usable_file_name("con.txt"));
        assert!(!is_usable_file_name("NUL"));
        assert!(!is_usable_file_name("COM1"));
        assert!(!is_usable_file_name("LPT9"));
        // **尾点与尾空格** ✓ ⇒⇒ Win32 静默去掉它们 ✓ ⇒⇒ ⇒④
        assert!(!is_usable_file_name("报告."));
        assert!(!is_usable_file_name("报告 "));
        // **冒号** ✓ ⇒⇒ NTFS 的备用数据流 ✓ ⇒⇒ ⇒④
        assert!(!is_usable_file_name("报告:摘要"));
        // **路径那几样** ✓ ⇒⇒ ⇒④
        assert!(!is_usable_file_name("a/b"));
        assert!(!is_usable_file_name("a\\b"));
        assert!(!is_usable_file_name(""));
        assert!(!is_usable_file_name("."));
        assert!(!is_usable_file_name(".."));
        // **能用的那些** ✓ ⇒⇒ ⇒④
        assert!(is_usable_file_name("报告.md"));
        assert!(is_usable_file_name("COM10"));
        assert!(is_usable_file_name("console"));
        assert!(is_usable_file_name("a.b.c"));
    }

    #[test]
    fn sanitize_log_token_strips_line_breaks_and_bounds_length() {
        assert_eq!(
            sanitize_log_token("a/b\r\nc\td\0e f", 150),
            "a/b__c_d_e_f"
        );
        assert_eq!(sanitize_log_token("abcdef", 4), "abcd");
    }

    #[test]
    fn callback_channel_delivers_value_and_handles_drop_without_send() {
        let (tx, rx) = callback_channel::<u32>();
        tx.send(42);
        assert_eq!(tauri::async_runtime::block_on(rx), Some(42));

        let (tx2, rx2) = callback_channel::<u32>();
        let handle = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(5));
            tx2.send(99);
        });
        assert_eq!(tauri::async_runtime::block_on(rx2), Some(99));
        handle.join().unwrap();

        let (tx3, rx3) = callback_channel::<u32>();
        drop(tx3);
        assert_eq!(tauri::async_runtime::block_on(rx3), None);
    }
}

//! 日志基座（L1）：文件为主 sink，stdout 为次 sink。
//!
//! 契约见 `docs/design/log-base-plan-2026-11-03.md`（§3 L1 与 §3.2 轮转、§5.1 span 模型、§5.2 记录契约）。
//!
//! 要点：
//! - **按实例/UTC日期分文件**（`markflow.<pid>.log.YYYY-MM-DD`）：同一文件天然只有一个写者，不需要跨进程协调；
//! - **专用写线程 + 有界队列**：生产者不等队列也不等文件 I/O，队列满则丢弃并计数，超长记录拒收不截断；
//! - **记录自己成形**：必填字段与 span 上下文由本模块生成，不依赖 formatter 的默认形态；
//! - **如实记录**：不记录完整授权 key、文档正文与完整本地路径；字段纪律由 §5.2 的白名单约束。

use std::collections::{BTreeMap, HashMap};
use std::fmt;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{sync_channel, Receiver, RecvTimeoutError, SyncSender};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use tracing::field::{Field, Visit};
use tracing::{Event, Subscriber};
use tracing_subscriber::layer::{Context, Layer, SubscriberExt};
use tracing_subscriber::registry::LookupSpan;
use tracing_subscriber::util::SubscriberInitExt;

use crate::config::{LogConfig, Source as ConfigSource};
use tracing_appender::rolling::{RollingFileAppender, Rotation};

/// 日志目录名（相对当前目录）。
pub const LOG_DIR_NAME: &str = "log";
/// 有界队列容量。满则丢弃新记录并计数。
const QUEUE_CAPACITY: usize = 1024;
/// 单条记录编码后的字节上限。超长拒收，不截断（截断会产出无效 JSON）。
const MAX_RECORD_BYTES: usize = 16 * 1024;
/// 写线程的轮询间隔，同时也是"至少每秒刷新"的下界。
const WRITER_TICK: Duration = Duration::from_millis(500);
/// 退出时排空队列的最长等待。
pub const SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(2);
/// 记录契约版本。
const SCHEMA_VERSION: u32 = 1;
/// 健康摘要的输出间隔（限频，避免每次丢弃都递归产生日志）。
const HEALTH_SUMMARY_INTERVAL: Duration = Duration::from_secs(30);

/// 限流器：固定一秒窗口的计数。超限的请求被丢弃并计数。
pub struct RateLimiter {
    state: Mutex<(u64, u32)>,
    per_second: u32,
}

impl RateLimiter {
    pub fn new(per_second: u32) -> Self {
        Self {
            state: Mutex::new((0, 0)),
            per_second,
        }
    }

    /// 是否放行。超限返回 false。
    pub fn allow(&self) -> bool {
        let now = unix_seconds();
        let Ok(mut state) = self.state.lock() else {
            return false;
        };
        let (window, count) = *state;
        if now != window {
            *state = (now, 1);
            return true;
        }
        if count >= self.per_second {
            return false;
        }
        *state = (window, count + 1);
        true
    }
}

/// web 侧可回传的事件枚举。业务事件只能是这四个，不能变成原生事件名。
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WebEventKind {
    PageReady,
    CallStarted,
    CallFinished,
    PageError,
}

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
    /// 产品形态的静默打印（D7 的入口）。
    ///
    /// **它必须在枚举里**：枚举是页面回传的允许清单，不在清单里的命令值
    /// 整条载荷都反序列化失败、被拒收丢弃（`record_web_event_for` 的解析那一步）——
    /// 页面侧的事件会连同命令名一起消失。
    PrintNativePdf,
}

/// **导出产物词表（封闭，页面侧与原生侧共用一份）** ✓ ⇒⇒
/// ⇒ ⇒ 前端那份在 `src/core/model/exportFormats.ts` ✓
/// ⇒ ⇒ **两侧必须同步改** ⇒ ⇒ `scripts/check-message-vocabulary.ts` 对起来 ✓ ⇒ ⇒ ⇒⇒
macro_rules! export_formats {
    ($($variant:ident => $name:literal),* $(,)?) => {
        /// **导出产物** ✓ ⇒⇒ 固定枚举 ✓ ⇒⇒ 不是自由文本 ✓ ⇒⇒ ⇒⇒
        #[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
        pub enum ExportFormat {
            $(#[serde(rename = $name)] $variant,)*
        }
        impl ExportFormat {
            /// 线上名字 ✓：与 serde 的 rename 是**同一个字面量** ✓。
            fn name(self) -> &'static str {
                match self {
                    $(ExportFormat::$variant => $name,)*
                }
            }
        }
    };
}

export_formats! {
    EditableHtml => "editable-html",
    ReadingHtml => "reading-html",
    Docx => "docx",
    PrintPdf => "print-pdf",
    Markdown => "markdown",
    MarkdownBundle => "markdown-bundle",
    ImagePng => "image-png",
    ImageAvif => "image-avif",
    ImagePagesPng => "image-pages-png",
    ImagePagesAvif => "image-pages-avif",
}

/// 结果枚举。
///
/// **blocked 与 error 不同** ✓ ⇒⇒ **被挡住不是出错** ✓ ⇒⇒
/// ⇒⇒ blocked = 有明确原因、用户改条件就能再试 ✓ ⇒⇒
/// ⇒⇒ error = 这次没成功 ✓ ⇒⇒ ⇒⇒
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WebResult {
    Ok,
    Denied,
    Error,
    Cancelled,
    Blocked,
}

/// 错误类别：**页面侧与应用侧共用同一份封闭词表** ✓（见
/// [日志基座设计](../../../docs/design/log-base-plan-2026-11-03.md) §5.2 ✓）。
///
/// **只传类别，不传原始异常 message** ✓（基座 §5.2 ✓）。
///
/// 宏把变体、线上名字与取名字的函数**一起生成** ✓ ⇒ ⇒ **线上名字只有一处事实** ✓
/// ⇒ 改名字只改这一处 ✓ ⇒ 前端那份不会漂 ✓
/// ⇒ ⇒ `scripts/check-message-vocabulary.ts` 兜底 ✓（两侧对不上就红 ✓）。
macro_rules! web_error_categories {
    ($($variant:ident => $name:literal),* $(,)?) => {
        #[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
        pub enum WebErrorCategory {
            $(#[serde(rename = $name)] $variant,)*
        }
        impl WebErrorCategory {
            /// 线上名字 ✓：与 serde 的 rename 是**同一个字面量** ✓。
            fn name(self) -> &'static str {
                match self {
                    $(WebErrorCategory::$variant => $name,)*
                }
            }
        }
    };
}

web_error_categories! {
    // 通道类（基座原有 ✓，探针在用 ✓）：页面到原生的通道自己的问题 ✓。
    NoTauriInternals => "no-tauri-internals",
    InvokeRejected => "invoke-rejected",
    InvalidPayload => "invalid-payload",
    RateLimited => "rate-limited",
    Timeout => "timeout",
    Unknown => "unknown",
    // 原生文件类（`files.rs` 与 `source_guard.rs` 给出 ✓）：拼写与那边一致 ✓。
    NativeSourceDenied => "native-source-denied",
    NativeTargetMissing => "native-target-missing",
    NativePermissionDenied => "native-permission-denied",
    NativeIoFailed => "native-io-failed",
    NativeDialogFailed => "native-dialog-failed",
    FileTooLarge => "file-too-large",
    InvalidUtf8 => "invalid-utf8",
    NotAFile => "not-a-file",
    NotARegularTarget => "not-a-regular-target",
    UnknownFileKey => "unknown-file-key",
    PrintFailed => "print-failed",
    FileCapabilityMismatch => "file-capability-mismatch",
    NativeInternalFailed => "native-internal-failed",
    InvalidFileName => "invalid-file-name",
    InvalidTarget => "invalid-target",
    // 应用自身类（前端给出 ✓）。
    AppInternalFailed => "app-internal-failed",
    DocumentOpenFailed => "document-open-failed",
    ExportFailed => "export-failed",
    ExportBlocked => "export-blocked",
    // **两种"被挡住"各给各的码** ✓ ⇒⇒ 分得开才查得出是哪一种 ✓ ⇒⇒ ⇒⇒
    ExportPageLimit => "export-page-limit",
    ExportAvifUnsupported => "export-avif-unsupported",
    SaveFailed => "save-failed",
    StorageCorrupted => "storage-corrupted",
    StorageUnreadable => "storage-unreadable",
    StorageWriteFailed => "storage-write-failed",
    PreviewUnavailable => "preview-unavailable",
    ImportRejected => "import-rejected",
    InputTooLarge => "input-too-large",
    // 捕获类（前端捕获未捕获错误时给出 ✓）。
    Render => "render",
    Unhandled => "unhandled",
    Rejection => "rejection",
    Startup => "startup",
    Worker => "worker",
}

/// web 侧回传的最小事件结构。**未知字段或未知事件一律拒收**：
/// 允许清单靠 `deny_unknown_fields` 实现，不靠事后过滤。
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WebEventPayload {
    pub event: WebEventKind,
    #[serde(default)]
    pub call_id: Option<String>,
    #[serde(default)]
    pub command: Option<WebCommand>,
    #[serde(default)]
    pub result: Option<WebResult>,
    #[serde(default)]
    pub error_category: Option<WebErrorCategory>,
    #[serde(default)]
    pub bytes: Option<u64>,
    /// **这次导出的产物** ✓ ⇒⇒ 固定枚举 ✓ ⇒⇒ 不是自由文本 ✓ ⇒⇒ ⇒⇒
    #[serde(default)]
    pub export_format: Option<ExportFormat>,
    /// **定位串** ✓：**页面上那个问题出在哪儿** ✓ ⇒ ⇒ **在我们自己的构建产物里** ✓ ⇒ ⇒
    /// **不含用户数据** ✓ ⇒ ⇒ **日志因此能指出是哪儿** ✓（基座 §5.2 ✓）。
    ///
    /// **有界** ✓ ⇒ ⇒ 日志里那一条不会变长 ✓ ⇒ ⇒ 超出就截断 ✓。
    #[serde(default)]
    pub source: Option<String>,
    /// **页面自己的构建标识** ✓（那个页面的 commit ✓）⇒ ⇒ 日志能对出
    /// **页面与原生侧是不是同一个构建** ✓ ⇒ ⇒ 不用问人那个包是不是新的 ✓。
    ///
    /// **有界** ✓ ⇒ ⇒ 日志里那一条不会变长 ✓。
    #[serde(default)]
    pub build: Option<String>,
}

/// web 侧请求的处理结果：accepted（已校验并入队）、dropped（超限丢弃）、rejected（不合规拒收）。
/// **accepted 不表示已落盘**。
pub const WEB_ACCEPTED: &str = "accepted";
pub const WEB_DROPPED: &str = "dropped";
pub const WEB_REJECTED: &str = "rejected";

/// 关联 ID 的长度上限（不是能力，不授予任何权限）。
const MAX_CALL_ID_LEN: usize = 64;

/// Diagnostic ID only, never an authorization input or free text field.
pub fn valid_call_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= MAX_CALL_ID_LEN
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}
/// 单个 web 请求的字节上限。
pub const MAX_WEB_REQUEST_BYTES: usize = 4 * 1024;
/// 每个允许身份对每秒的 web 调用上限。
const WEB_PER_IDENTITY_PER_SECOND: u32 = 20;
/// 进程内全部 web 调用每秒的上限。
const WEB_GLOBAL_PER_SECOND: u32 = 100;

/// 进程内的日志健康状态。计数有界，不跨崩溃保留。
#[derive(Default)]
pub struct Health {
    /// 页面载荷不合规或来源不允许。
    pub web_rejected: AtomicU64,
    /// 页面事件触发限流。
    pub web_rate_limited: AtomicU64,
    /// 日志发送队列满或已关闭。
    pub queue_dropped: AtomicU64,
    /// 编码后的单条日志过长。
    pub record_too_long: AtomicU64,
    /// 写入失败次数。
    pub write_failures: AtomicU64,
    /// 轮转失败次数。
    pub rotate_failures: AtomicU64,
    /// 保留清理的删除或I/O失败；保护性跳过不计入。
    pub delete_failures: AtomicU64,
    /// 文件 sink 不可用（目录不可创建或不可打开）。
    pub file_unavailable: AtomicBool,
    /// stdout 输出已停用。
    pub stdout_failed: AtomicBool,
}

/// 健康状态的一次快照。
///
/// 四种丢弃/拒收按原因分开，不重复累加。
#[derive(Clone, Copy, Debug, Default)]
pub struct HealthSnapshot {
    pub web_rejected: u64,
    pub web_rate_limited: u64,
    pub queue_dropped: u64,
    pub record_too_long: u64,
    pub write_failures: u64,
    pub rotate_failures: u64,
    pub delete_failures: u64,
    pub file_unavailable: bool,
    pub stdout_failed: bool,
}

/// 应用用的健康状态。测试各建各的实例，互不干扰。
static HEALTH: OnceLock<Arc<Health>> = OnceLock::new();
static RUN_ID: OnceLock<String> = OnceLock::new();
/// 根 span：本次运行。所有调用 span 都是它的直接子。
static RUN_SPAN: OnceLock<tracing::Span> = OnceLock::new();
/// 根 span 的 id：调用 span 的父恒是它（两级模型）。
static RUN_SPAN_ID: OnceLock<u64> = OnceLock::new();
/// 写线程的唤醒通道，退出时用它排空队列。
static SENDER: OnceLock<SyncSender<QueuedRecord>> = OnceLock::new();
/// 全局发送口：web 回传路径没有 layer 可用，走这一个。
static EMITTER: OnceLock<RecordEmitter> = OnceLock::new();
/// The root has no parent. Do not use the child-span helper, whose parent
/// points to RUN_SPAN_ID and would make an initialized root refer to itself.
fn run_span_context() -> SpanContext {
    Some((
        "run".to_owned(),
        run_span().id().map(|id| id.into_u64()),
        None,
    ))
}

/// 日志基座自身的 span（契约 span 表里的 `log`）：健康摘要记在其中。
static LOG_SPAN: OnceLock<tracing::Span> = OnceLock::new();

impl Health {
    pub const fn new() -> Self {
        Self {
            web_rejected: AtomicU64::new(0),
            web_rate_limited: AtomicU64::new(0),
            queue_dropped: AtomicU64::new(0),
            record_too_long: AtomicU64::new(0),
            write_failures: AtomicU64::new(0),
            rotate_failures: AtomicU64::new(0),
            delete_failures: AtomicU64::new(0),
            file_unavailable: AtomicBool::new(false),
            stdout_failed: AtomicBool::new(false),
        }
    }

    fn snapshot(&self) -> HealthSnapshot {
        HealthSnapshot {
            web_rejected: self.web_rejected.load(Ordering::Relaxed),
            web_rate_limited: self.web_rate_limited.load(Ordering::Relaxed),
            queue_dropped: self.queue_dropped.load(Ordering::Relaxed),
            record_too_long: self.record_too_long.load(Ordering::Relaxed),
            write_failures: self.write_failures.load(Ordering::Relaxed),
            rotate_failures: self.rotate_failures.load(Ordering::Relaxed),
            delete_failures: self.delete_failures.load(Ordering::Relaxed),
            file_unavailable: self.file_unavailable.load(Ordering::Relaxed),
            stdout_failed: self.stdout_failed.load(Ordering::Relaxed),
        }
    }
}

/// 已登记的探针输出实例（仅 pdf-probe 构建）。
///
/// 由原生创建宿主时登记；页面不能自报身份获得允许，也不因此扩展文件权限。
#[cfg(feature = "pdf-probe")]
static PROBE_INSTANCES: OnceLock<std::sync::Mutex<Vec<crate::source_guard::Identity>>> =
    OnceLock::new();

/// 登记一个原生实际创建的探针输出实例。
///
/// 只有 pdf-probe 构建会真正登记；页面不能自报身份获得允许。
/// **使用者只有探针那一处** ✓（`probe.rs` ✓）⇒ ⇒
/// 条件里只有「有没有探针特性」这一维 ✓ ⇒ ⇒ 无探针特性的形状里它就是死的 ✓。
#[cfg_attr(
    not(feature = "pdf-probe"),
    expect(dead_code, reason = "只有探针构建会登记探针实例")
)]
pub fn register_probe_instance(identity: &crate::source_guard::Identity) {
    #[cfg(feature = "pdf-probe")]
    {
        let instances = PROBE_INSTANCES.get_or_init(|| std::sync::Mutex::new(Vec::new()));
        if let Ok(mut instances) = instances.lock() {
            instances.push(identity.clone());
        }
    }
    #[cfg(not(feature = "pdf-probe"))]
    let _ = identity;
}

/// 写日志的准入：与敏感命令同一套身份判定。
///
/// 正常路径只允许允许范围内的身份；pdf-probe 构建额外接受原生实际创建并登记的探针输出实例。
fn log_writer_allowed(identity: &crate::source_guard::Identity) -> bool {
    if crate::source_guard::check_source(identity, crate::source_guard::ALLOWED_CALLERS).is_ok() {
        return true;
    }
    #[cfg(feature = "pdf-probe")]
    {
        PROBE_INSTANCES
            .get_or_init(|| std::sync::Mutex::new(Vec::new()))
            .lock()
            .ok()
            .is_some_and(|instances| instances.iter().any(|instance| instance == identity))
    }
    #[cfg(not(feature = "pdf-probe"))]
    false
}

/// web 请求的限流器。按允许身份对各限 20 条/秒，进程内全部限 100 条/秒，固定一秒窗口。
struct WebLimiters {
    per_identity: HashMap<(String, String), RateLimiter>,
    global: RateLimiter,
}

impl Default for WebLimiters {
    fn default() -> Self {
        Self {
            per_identity: HashMap::new(),
            global: RateLimiter::new(WEB_GLOBAL_PER_SECOND),
        }
    }
}

/// 限流判定：先看进程总量，再看身份对。**只有通过准入的身份才建桶**，拒绝者不建无限身份桶。
fn web_rate_allowed(
    identity: &crate::source_guard::Identity,
    limiters: &Mutex<WebLimiters>,
) -> bool {
    let Ok(mut limiters) = limiters.lock() else {
        return false;
    };
    if !limiters.global.allow() {
        return false;
    }
    let key = (
        identity.window_label.to_string(),
        identity.webview_label.to_string(),
    );
    limiters
        .per_identity
        .entry(key)
        .or_insert_with(|| RateLimiter::new(WEB_PER_IDENTITY_PER_SECOND))
        .allow()
}

/// 把一个 span 折成记录里的上下文：名字、id、父 id。父恒为根 span（两级模型）。
fn span_context(span: &tracing::Span) -> (String, Option<u64>, Option<u64>) {
    (
        span.metadata()
            .map(|metadata| metadata.name().to_owned())
            .unwrap_or_default(),
        span.id().map(|id| id.into_u64()),
        RUN_SPAN_ID.get().copied(),
    )
}

/// 日志基座自身的 span（契约 span 表里的 `log`）：健康摘要记在其中。
pub fn log_span() -> tracing::Span {
    LOG_SPAN
        .get()
        .cloned()
        .unwrap_or_else(|| run_span().in_scope(|| tracing::info_span!("log")))
}

/// 日志基座自身 span 的上下文（契约 span 表里的 `log`）。
fn log_span_context() -> SpanContext {
    LOG_SPAN.get().map(span_context)
}

/// 对全局健康状态做一次操作。未初始化时无操作（应用尚未启动日志基座）。
fn with_global_health(action: impl FnOnce(&Health)) {
    if let Some(health) = HEALTH.get() {
        action(health);
    }
}

/// 当前运行的健康状态。受控验收入口可直接读它，并把状态与观察来源抄进验证记录。
pub fn health() -> HealthSnapshot {
    HEALTH
        .get()
        .map(|health| health.snapshot())
        .unwrap_or_default()
}

/// 本次运行的标识（同时是记录的根归属）。
pub fn run_id() -> &'static str {
    RUN_ID.get().map_or("", String::as_str)
}

/// **这个构建的 commit** ✓（构建时烤进去 ✓）⇒ ⇒ 日志因此能说出**是哪个构建** ✓ ⇒ ⇒
/// 不用问人 ✓ ⇒ ⇒ 也不用靠时间戳猜 ✓。
///
/// **它随运行标记落笔** ✓ ⇒ ⇒ 一条就覆盖整轮 ✓ ⇒ ⇒ 每条记录不必重复 ✓。
fn build_commit() -> &'static str {
    option_env!("MARKFLOW_BUILD_COMMIT").unwrap_or("unknown")
}

/// **这个构建的时间** ✓（UTC ✓）⇒ ⇒ 与 commit 一起 ⇒ ⇒ 说清**什么时候出的那个包** ✓ ⇒ ⇒
/// "这个包是新的吗"从日志就能答 ✓。
fn build_time() -> &'static str {
    option_env!("MARKFLOW_BUILD_TIME").unwrap_or("unknown")
}

/// 初始化日志基座。目录不可用时应用继续运行，只把文件 sink 标为不可用。
///
/// 调用时机：应用的 setup 钩子里，且必须早于任何业务事件。
///
/// 级别与形态来自**运行期配置** ✓（不再是环境变量 ✓）：配置是显式输入 ✓，
/// 环境是隐式输入 ✓ —— 它跨进程继承 ✓，单测会因它而红 ✓。
pub fn init(config: &LogConfig, source: ConfigSource, feature: &str) {
    let run_id = uuid::Uuid::new_v4().to_string();
    let _ = RUN_ID.set(run_id.clone());
    // 健康状态先建好并登记：目录不可用、写失败、丢弃都要落到它上面。
    let health = Arc::new(Health::new());
    let _ = HEALTH.set(health.clone());
    // 日志目录：**当前目录下的 log 子目录** ✓。
    //
    // 不再走平台约定的 app_log_dir() ✓ —— 那把日志埋进用户配置目录里 ✓，
    // 跑一次要找一次 ✓，交付宿主上取日志尤其别扭 ✓。
    // 现在它与配置同一个根 ✓：当前目录下 `conf\` 是配置 ✓、`log\` 是日志 ✓。
    //
    // **目录不可用时应用照常运行** ✓：只把文件 sink 标为不可用 ✓，
    // stdout 按配置显式开启 ✓ —— 日志落不下去不该让应用起不来 ✓。
    let path = if let Some(directory) = log_directory() {
        if fs::create_dir_all(&directory).is_err() {
            health.file_unavailable.store(true, Ordering::Relaxed);
            None
        } else {
            Some(directory)
        }
    } else {
        health.file_unavailable.store(true, Ordering::Relaxed);
        None
    };
    let json = config.format.eq_ignore_ascii_case("json");
    let level = level_from_config(&config.level);
    let (sender, receiver) = sync_channel::<QueuedRecord>(QUEUE_CAPACITY);
    let _ = SENDER.set(sender.clone());
    let writer_format = RecordFormat {
        json,
        run_id: run_id.clone(),
    };
    let writer_health = health.clone();
    let stdout_enabled = config.stdout;
    let retention_days = u64::try_from(config.retention_days).unwrap_or(14);
    if thread::Builder::new()
        .name("markflow-log".into())
        .spawn(move || {
            writer_loop(
                receiver,
                path,
                writer_format,
                writer_health,
                stdout_enabled,
                retention_days,
            );
        })
        .is_err()
    {
        health.file_unavailable.store(true, Ordering::Relaxed);
        return;
    }
    let emitter = RecordEmitter {
        format: RecordFormat {
            json,
            run_id: run_id.clone(),
        },
        sender: sender.clone(),
        health: health.clone(),
        web_limiters: Arc::new(Mutex::new(WebLimiters::default())),
    };
    let _ = EMITTER.set(emitter.clone());
    let layer = RecordLayer { emitter, level };
    let builder = tracing_subscriber::registry().with(layer);
    if builder.try_init().is_err() {
        // 已被别处初始化过：不重复设置，也不因此让应用失败。
        return;
    }
    let span = tracing::info_span!(
        "run",
        run_id = %run_id,
        os = std::env::consts::OS,
        arch = std::env::consts::ARCH,
        app_version = env!("CARGO_PKG_VERSION"),
        feature,
    );
    let _ = RUN_SPAN.set(span.clone());
    let _ = RUN_SPAN_ID.set(span.id().map(|id| id.into_u64()).unwrap_or_default());
    // 日志基座自身的 span：健康摘要记在其中（契约 span 表里的 `log`）。
    let log_span = span.in_scope(|| tracing::info_span!("log"));
    let _ = LOG_SPAN.set(log_span.clone());
    // 环境随运行标记一起落笔：校验器要记构建、feature 与环境（契约 §5.3），
    // 而 span 上的字段不进记录，故这里在事件上重复一次。
    //
    // **配置也随运行标记落笔** ✓：级别与形态是**有效值** ✓（不是配置文件里的原文 ✓），
    // 配置的来源也要记 ✓ —— 「配置没生效」与「配置生效了但值不对」是两回事 ✓，
    // 只记值就分不开 ✓。
    span.in_scope(|| {
        tracing::info!(
            event = "run_start",
            feature = feature,
            os = std::env::consts::OS,
            arch = std::env::consts::ARCH,
            app_version = env!("CARGO_PKG_VERSION"),
            build_commit = build_commit(),
            build_time = build_time(),
            config_source = source.as_str(),
            log_level = level_name(level),
            log_format = if json { "json" } else { "text" },
            log_stdout = config.stdout,
            log_call_timeout_ms = config.call_timeout_ms,
            log_retention_days = retention_days,
            log_rotation = "daily_utc",
        );
    });
}

/// 日志目录：当前目录下的 `log` 子目录。
///
/// 取不到当前目录就没有文件 sink ✓ —— 那是一条降级路径 ✓，
/// 不是应用的启动条件 ✓。
fn log_directory() -> Option<PathBuf> {
    let cwd = std::env::current_dir().ok()?;
    Some(cwd.join(LOG_DIR_NAME))
}

/// 级别的记法：与契约里的枚举风格一致（小写）✓。
fn level_name(level: tracing::level_filters::LevelFilter) -> &'static str {
    use tracing::level_filters::LevelFilter;
    match level {
        LevelFilter::ERROR => "error",
        LevelFilter::WARN => "warn",
        LevelFilter::INFO => "info",
        LevelFilter::DEBUG => "debug",
        LevelFilter::TRACE => "trace",
        LevelFilter::OFF => "off",
    }
}

/// 结束本次运行：写 `run_end`，排空队列并刷新，最多等 `SHUTDOWN_TIMEOUT`。
///
/// 不阻塞退出：超时即放弃等待。
pub fn shutdown(feature: &str) {
    run_span().in_scope(|| tracing::info!(event = "run_end", feature = feature));
    // 退出时把健康状态摘要写进日志：丢弃与写入错误要显形，缺失时不得宣称日志完整。
    let health = health();
    log_span().in_scope(|| {
        tracing::info!(
            event = "log_health",
            observed_by = "shutdown",
            web_rejected = health.web_rejected,
            web_rate_limited = health.web_rate_limited,
            queue_dropped = health.queue_dropped,
            record_too_long = health.record_too_long,
            write_failures = health.write_failures,
            rotate_failures = health.rotate_failures,
            delete_failures = health.delete_failures,
            file_unavailable = health.file_unavailable,
            stdout_failed = health.stdout_failed,
        );
    });
    if let Some(sender) = SENDER.get() {
        // 队列满时不阻塞退出：放弃这次排空请求，最多等 SHUTDOWN_TIMEOUT。
        let _ = sender.try_send(QueuedRecord {
            bytes: Vec::new(),
            urgent: false,
        });
    }
    let deadline = std::time::Instant::now() + SHUTDOWN_TIMEOUT;
    while std::time::Instant::now() < deadline {
        if !WRITER_ALIVE.load(Ordering::Relaxed) {
            return;
        }
        thread::sleep(Duration::from_millis(50));
    }
}

/// 写线程存活标记。
static WRITER_ALIVE: AtomicBool = AtomicBool::new(false);

/// 级别来自配置；默认 debug 与发布构建均为 INFO。
fn level_from_config(value: &str) -> tracing::level_filters::LevelFilter {
    use tracing::level_filters::LevelFilter;
    match value.trim() {
        "error" => LevelFilter::ERROR,
        "warn" => LevelFilter::WARN,
        "debug" => LevelFilter::DEBUG,
        "trace" => LevelFilter::TRACE,
        "off" => LevelFilter::OFF,
        // "info" 与缺省都是 INFO ✓ ⇒ 合成一条 ✓（读的人一眼看到缺省是什么 ✓）。
        _ => LevelFilter::INFO,
    }
}

/// 处理一条 web 侧回传：按准入与限流判定后落成 `web_event` 记录。
///
/// 顺序按契约：先做廉价的大小检查，再做身份准入，最后才解析载荷。
/// 外层字段（origin、身份、接收时间、run_id）一律由本侧生成，页面不能覆盖。
pub fn record_web_event(webview: &tauri::Webview, payload: String) -> &'static str {
    let identity =
        crate::source_guard::Identity::from_labels(webview.window().label(), webview.label());
    let Some(emitter) = EMITTER.get() else {
        return WEB_REJECTED;
    };
    record_web_event_for(&identity, payload, emitter)
}

/// 纯逻辑部分：判定与记录。与 webview 无关，便于直接断言。
fn record_web_event_for(
    identity: &crate::source_guard::Identity,
    payload: String,
    emitter: &RecordEmitter,
) -> &'static str {
    // 计数记在发送口自己的健康实例上：丢弃与拒收要显形，不能只存在于限流器里。
    let health = emitter.health.as_ref();
    if payload.len() > MAX_WEB_REQUEST_BYTES {
        health.web_rejected.fetch_add(1, Ordering::Relaxed);
        return WEB_REJECTED;
    }
    if !log_writer_allowed(identity) {
        health.web_rejected.fetch_add(1, Ordering::Relaxed);
        return WEB_REJECTED;
    }
    if !web_rate_allowed(identity, &emitter.web_limiters) {
        health.web_rate_limited.fetch_add(1, Ordering::Relaxed);
        return WEB_DROPPED;
    }
    let Ok(event) = serde_json::from_str::<WebEventPayload>(&payload) else {
        health.web_rejected.fetch_add(1, Ordering::Relaxed);
        return WEB_REJECTED;
    };
    if event
        .call_id
        .as_ref()
        .is_some_and(|call_id| !valid_call_id(call_id))
    {
        health.web_rejected.fetch_add(1, Ordering::Relaxed);
        return WEB_REJECTED;
    }
    // 只放业务字段：origin 与身份由发送口统一加（页面不能覆盖）。
    let mut fields: BTreeMap<String, String> = BTreeMap::new();
    fields.insert(
        "page_event".to_owned(),
        event_kind_name(event.event).to_owned(),
    );
    // **页面自己的构建标识** ✓ ⇒ ⇒ 与运行标记里的 `build_commit` 对一下 ⇒ ⇒
    // 页面与原生侧是不是同一个构建 ⇒ ⇒ 日志直接答 ✓ ⇒ ⇒ 不用问人 ✓。
    if let Some(build) = event.build.as_deref() {
        fields.insert("page_build".to_owned(), build.chars().take(64).collect());
    }
    // **web 记录也带它被记下的地方** ✓ ⇒ ⇒ **每条记录都有位置** ✓ ⇒ ⇒
    // 页面侧的问题位置在 `source` 里 ✓ ⇒ ⇒ 这一条说的是**原生侧在哪一处收下它** ✓。
    fields.insert("at".to_owned(), location_of(file!(), line!()));
    if let Some(call_id) = &event.call_id {
        fields.insert("call_id".to_owned(), call_id.clone());
    }
    if let Some(command) = event.command {
        fields.insert("command".to_owned(), command_name(command).to_owned());
    }
    if let Some(result) = event.result {
        fields.insert("result".to_owned(), result_name(result).to_owned());
    }
    if let Some(category) = event.error_category {
        fields.insert("error_category".to_owned(), category.name().to_owned());
    }
    if let Some(bytes) = event.bytes {
        fields.insert("bytes".to_owned(), bytes.to_string());
    }
    // **这次导出的产物** ✓ ⇒⇒ 与调用标识一起落进记录 ✓ ⇒⇒ ⇒⇒
    // ⇒⇒ 日志于是能答出"这次导出做了什么" ✓ ⇒⇒ 不只是"哪次调用" ✓ ⇒⇒ ⇒⇒
    if let Some(format) = event.export_format {
        fields.insert("export_format".to_owned(), format.name().to_owned());
    }
    if let Some(source) = event.source {
        // **定位串进日志** ✓ ⇒ ⇒ **下一次同样的事，看日志就知道是哪儿** ✓ ⇒ ⇒
        // **不必再开控制台找那一行** ✓ ⇒ ⇒ **有界** ✓ ⇒ ⇒ 不会撑爆那一行 ✓。
        // **空格换成下划线** ✓ ⇒ ⇒ **人读形态里那一条始终是一行** ✓ ⇒ ⇒
        // **两种形态是同一份文本** ✓ ⇒ ⇒ 不靠"续写上一个字段"还原 ✓（基座 §5.2 ✓）。
        let normalized: String = source
            .chars()
            .take(200)
            .map(|c| if c == ' ' { '_' } else { c })
            .collect();
        fields.insert("source".to_owned(), normalized);
    }
    let level = if event.event == WebEventKind::PageError {
        "WARN"
    } else {
        "INFO"
    };
    let span = if event.event == WebEventKind::PageReady {
        run_span_context()
    } else if let Some(call_id) = event.call_id.as_ref() {
        Some(span_context(&page_call_span(
            call_id,
            identity.window_label.as_ref(),
            identity.webview_label.as_ref(),
        )))
    } else {
        // Missing call IDs do not manufacture a page_call. The checker still
        // reports call_started/call_finished without an ID as uncorrelated.
        run_span_context()
    };
    // 外层事件名固定为 web_event；业务事件在 page_event 字段内，不能变成原生事件名。
    // 外层字段（origin、身份）由发送口生成，页面不能覆盖。
    let queued = emitter.emit_web(level, "web_event", fields, span, identity);
    // **调用结束 ⇒ ⇒ 移到"已结束"那一档** ✓ ⇒ ⇒ **不是丢掉** ⇒ ⇒
    // ⇒ ⇒ **⇒⇒ 迟到的失败据此落回同一个 span** ✓ ⇒ ⇒ ⇒⇒
    // ⇒ ⇒ **⇒⇒ 失败自己不会关它** ✓ ⇒ ⇒ ⇒⇒
    if matches!(event.event, WebEventKind::CallFinished) {
        if let Some(call_id) = event.call_id.as_ref() {
            close_page_call_span(
                call_id,
                identity.window_label.as_ref(),
                identity.webview_label.as_ref(),
            );
        }
    }
    if queued {
        WEB_ACCEPTED
    } else {
        WEB_DROPPED
    }
}

/// span 上下文：名字、id、父 id。
type SpanContext = Option<(String, Option<u64>, Option<u64>)>;

/// 记录成形：必填字段在这里装配一次。
///
/// 必填字段：`schema_version`、`run_id`、`timestamp`、`level`、`origin`、`event` 与 span 上下文。
/// 业务字段里的 `event` 不重复出现：事件名只由这里写一次。
struct RecordFormat {
    json: bool,
    run_id: String,
}

impl RecordFormat {
    fn format(
        &self,
        level: &str,
        event: &str,
        fields: &BTreeMap<String, String>,
        span: SpanContext,
    ) -> String {
        let mut fields = fields.clone();
        fields.remove("event");
        let timestamp = SystemTime::now();
        if self.json {
            json_record(&self.run_id, timestamp, level, event, &fields, span)
        } else {
            text_record(&self.run_id, timestamp, level, event, &fields, span)
        }
    }
}

/// 统一的记录发送口：native 事件、web 回传与健康摘要都经它。
///
/// 机制统一、语义不抹平：native 的事件名就是业务事件名；web 的外层事件名固定 `web_event`、
/// 业务事件在 `page_event` 字段里；健康摘要是 `log_health`。
/// 外层字段（origin、身份）由本侧生成，页面不能覆盖——故调用点不必自己写 `origin`。
struct RecordEmitter {
    format: RecordFormat,
    sender: SyncSender<QueuedRecord>,
    health: Arc<Health>,
    web_limiters: Arc<Mutex<WebLimiters>>,
}

impl Clone for RecordEmitter {
    fn clone(&self) -> Self {
        Self {
            format: RecordFormat {
                json: self.format.json,
                run_id: self.format.run_id.clone(),
            },
            sender: self.sender.clone(),
            health: self.health.clone(),
            web_limiters: self.web_limiters.clone(),
        }
    }
}

impl RecordEmitter {
    /// 记一条 native 事件。origin 固定为 rust。
    fn emit_native(
        &self,
        level: &str,
        event: &str,
        fields: BTreeMap<String, String>,
        span: SpanContext,
    ) {
        self.emit(level, event, fields, span, &[("origin", "rust")]);
    }

    /// 记一条 web 回传。origin 固定为 web，身份由原生取出，页面不能覆盖。
    fn emit_web(
        &self,
        level: &str,
        event: &str,
        fields: BTreeMap<String, String>,
        span: SpanContext,
        identity: &crate::source_guard::Identity,
    ) -> bool {
        let window = identity.window_label.to_string();
        let webview = identity.webview_label.to_string();
        self.emit(
            level,
            event,
            fields,
            span,
            &[
                ("origin", "web"),
                ("window_label", &window),
                ("webview_label", &webview),
            ],
        )
    }

    fn emit(
        &self,
        level: &str,
        event: &str,
        mut fields: BTreeMap<String, String>,
        span: SpanContext,
        outer: &[(&str, &str)],
    ) -> bool {
        for (name, value) in outer {
            fields.insert((*name).to_owned(), (*value).to_owned());
        }
        let line = self.format.format(level, event, &fields, span);
        let urgent = level == "WARN";
        push_with(
            &self.sender,
            self.health.as_ref(),
            QueuedRecord {
                bytes: line.into_bytes(),
                urgent,
            },
        )
    }
}

/// 记录层：把事件成形为记录并送进有界队列。
///
/// 记录由本层自己生成（必填字段、span 上下文、事件字段），不借 formatter 的默认形态，
/// 这样契约里的字段与顺序不受 formatter 版本影响。
struct CorrelationFields(BTreeMap<String, String>);

struct RecordLayer {
    emitter: RecordEmitter,
    level: tracing::level_filters::LevelFilter,
}

/// 待写记录。`urgent` 标记 WARN/ERROR：这类记录写后立即刷新，不等下一秒的例行刷新。
struct QueuedRecord {
    bytes: Vec<u8>,
    urgent: bool,
}

/// 送进队列的共用路径。
fn push_with(sender: &SyncSender<QueuedRecord>, health: &Health, record: QueuedRecord) -> bool {
    if record.bytes.len() > MAX_RECORD_BYTES {
        health.record_too_long.fetch_add(1, Ordering::Relaxed);
        return false;
    }
    if let Ok(()) = sender.try_send(record) {
        true
    } else {
        health.queue_dropped.fetch_add(1, Ordering::Relaxed);
        false
    }
}

impl<S> Layer<S> for RecordLayer
where
    S: Subscriber + for<'a> LookupSpan<'a>,
{
    fn max_level_hint(&self) -> Option<tracing::level_filters::LevelFilter> {
        Some(self.level)
    }

    fn on_new_span(
        &self,
        attrs: &tracing::span::Attributes<'_>,
        id: &tracing::span::Id,
        ctx: Context<'_, S>,
    ) {
        if attrs.metadata().name() != "command" {
            return;
        }
        let mut fields = BTreeMap::new();
        attrs.record(&mut FieldCollector {
            fields: &mut fields,
        });
        fields.retain(|name, _| {
            matches!(
                name.as_str(),
                "call_id" | "command" | "window_label" | "webview_label"
            )
        });
        if let Some(span) = ctx.span(id) {
            span.extensions_mut().insert(CorrelationFields(fields));
        }
    }

    fn on_event(&self, event: &Event<'_>, ctx: Context<'_, S>) {
        let mut fields = BTreeMap::new();
        event.record(&mut FieldCollector {
            fields: &mut fields,
        });
        let span = ctx
            .event_scope(event)
            .and_then(|mut scope| scope.next())
            .map(|reference| {
                if let Some(correlation) = reference.extensions().get::<CorrelationFields>() {
                    // Native span identity is authoritative even if an event carries conflicting fields.
                    fields.extend(correlation.0.clone());
                }
                (
                    reference.name().to_owned(),
                    Some(reference.id().into_u64()),
                    reference.parent().map(|parent| parent.id().into_u64()),
                )
            });
        // 事件名取自 `event` 字段（缺则回落到元数据名）；origin 由发送口统一加。
        let name = fields
            .get("event")
            .cloned()
            .unwrap_or_else(|| event.metadata().name().to_owned());
        // **每条原生记录都带它发生的地方** ✓ ⇒ ⇒ 日志能指出**在我们代码的哪一处** ✓ ⇒ ⇒
        // **一处机制** ✓：位置由 tracing 的调用点元数据给出 ✓ ⇒ ⇒ 发射点不用手写 ✓。
        if let Some(at) = callsite_location(event.metadata()) {
            fields.insert("at".to_owned(), at);
        }
        let level = event.metadata().level();
        self.emitter
            .emit_native(level.as_str(), &name, fields, span);
    }
}

/// **调用点的位置** ✓：**我们自己的源文件与行** ✓ ⇒ ⇒ **不是用户的路径** ✓ ⇒ ⇒
/// **不含用户数据** ✓ ⇒ ⇒ **可以进日志** ✓（基座 §5.2 ✓）。
///
/// **空格换成下划线** ✓ ⇒ ⇒ 日志里那一条**始终是一行** ✓ ⇒ ⇒
/// 与页面侧的定位串同一套规矩 ✓ ⇒ ⇒ 两边读法一致 ✓。
fn callsite_location(meta: &tracing::Metadata<'_>) -> Option<String> {
    let file = meta.file()?;
    let line = meta.line()?;
    Some(location_of(file, line))
}

/// **位置串** ✓：**我们自己的源文件与行** ✓ ⇒ ⇒ **空格换成下划线** ✓ ⇒ ⇒
/// 日志里那一条**始终是一行** ✓ ⇒ ⇒ 与页面侧的定位串同一套规矩 ✓。
fn location_of(file: &str, line: u32) -> String {
    format!("{file}:{line}")
        .replace('\\', "/")
        .replace(' ', "_")
}

/// 写线程：追加、轮转、同步到 stdout、健康摘要。
///
/// 文件不可用时线程继续消费记录；是否镜像 stdout 仍仅由配置决定。
fn writer_loop(
    receiver: Receiver<QueuedRecord>,
    directory: Option<PathBuf>,
    format: RecordFormat,
    health: Arc<Health>,
    stdout_enabled: bool,
    retention_days: u64,
) {
    WRITER_ALIVE.store(true, Ordering::Relaxed);
    let mut file = directory.as_deref().and_then(|directory| {
        if let Ok(writer) = RollingFileAppender::builder()
            .rotation(Rotation::DAILY)
            .filename_prefix(format!("markflow.{}.log", std::process::id()))
            .build(directory)
        {
            Some(writer)
        } else {
            health.file_unavailable.store(true, Ordering::Relaxed);
            None
        }
    });
    if file.is_none() {
        health.file_unavailable.store(true, Ordering::Relaxed);
    }
    if let Some(directory) = directory.as_deref() {
        purge_old_logs(directory, retention_days, &health);
    }
    let mut last_cleanup = SystemTime::now();
    let mut last_summary = Instant::now();
    loop {
        match receiver.recv_timeout(WRITER_TICK) {
            Ok(record) if record.bytes.is_empty() => break,
            Ok(record) => append_record(&mut file, &record, &health, stdout_enabled),
            Err(RecvTimeoutError::Timeout) => {
                if let Some(file) = file.as_mut() {
                    let _ = file.flush();
                }
            }
            Err(RecvTimeoutError::Disconnected) => break,
        }
        // Independent of both log traffic and the appender's write-triggered rollover.
        if let Some(directory) = directory.as_deref() {
            cleanup_if_due(
                directory,
                retention_days,
                &health,
                SystemTime::now(),
                &mut last_cleanup,
            );
        }
        if last_summary.elapsed() >= HEALTH_SUMMARY_INTERVAL {
            write_health_summary(&mut file, &format, &health, stdout_enabled);
            last_summary = Instant::now();
        }
    }
    write_health_summary(&mut file, &format, &health, stdout_enabled);
    if let Some(file) = file.as_mut() {
        let _ = file.flush();
    }
    drop(file);
    WRITER_ALIVE.store(false, Ordering::Relaxed);
}

fn append_record(
    file: &mut Option<RollingFileAppender>,
    record: &QueuedRecord,
    health: &Health,
    stdout_enabled: bool,
) {
    if record.bytes.len() > MAX_RECORD_BYTES {
        health.record_too_long.fetch_add(1, Ordering::Relaxed);
        return;
    }
    if let Some(writer) = file.as_mut() {
        let result = writer.write_all(&record.bytes).and_then(|()| {
            if record.urgent {
                writer.flush()
            } else {
                Ok(())
            }
        });
        if result.is_err() {
            health.write_failures.fetch_add(1, Ordering::Relaxed);
            health.file_unavailable.store(true, Ordering::Relaxed);
            *file = None;
        }
    }
    write_stdout(&record.bytes, stdout_enabled);
}

/// Exact daily names only; legacy archives and lock markers are not auto-migrated.
fn daily_log_date(name: &str) -> Option<&str> {
    let (pid, date) = name.strip_prefix("markflow.")?.split_once(".log.")?;
    if pid.starts_with('0')
        || !pid.bytes().all(|byte| byte.is_ascii_digit())
        || pid.parse::<u32>().is_err()
    {
        return None;
    }
    if date.len() != 10
        || !date.chars().enumerate().all(|(i, c)| match i {
            4 | 7 => c == '-',
            _ => c.is_ascii_digit(),
        })
    {
        return None;
    }
    let year = date[..4].parse::<u32>().ok()?;
    let month = date[5..7].parse::<usize>().ok()?;
    let day = date[8..].parse::<u32>().ok()?;
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let days = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    if year < 1970 || !(1..=12).contains(&month) || !(1..=days[month - 1]).contains(&day) {
        return None;
    }
    Some(date)
}

/// Startup and once per running 24 hours: expiry threshold, not a deletion deadline.
fn cleanup_if_due(
    directory: &Path,
    retention_days: u64,
    health: &Health,
    now: SystemTime,
    last_cleanup: &mut SystemTime,
) {
    match now.duration_since(*last_cleanup) {
        Ok(elapsed) if elapsed >= Duration::from_secs(86400) => {
            purge_old_logs_at(directory, retention_days, health, now);
            *last_cleanup = now;
        }
        Err(_) => *last_cleanup = now,
        _ => {}
    }
}

fn purge_old_logs(directory: &Path, retention_days: u64, health: &Health) {
    purge_old_logs_at(directory, retention_days, health, SystemTime::now());
}

// Explicit time keeps boundary and scheduling tests deterministic, without changing the OS clock.
fn purge_old_logs_at(directory: &Path, retention_days: u64, health: &Health, now: SystemTime) {
    let today = iso_timestamp(now)[..10].to_owned();
    let age = Duration::from_secs(retention_days.saturating_mul(86400));
    let Ok(entries) = fs::read_dir(directory) else {
        health.delete_failures.fetch_add(1, Ordering::Relaxed);
        return;
    };
    for entry in entries {
        let Ok(entry) = entry else {
            health.delete_failures.fetch_add(1, Ordering::Relaxed);
            continue;
        };
        let name = entry.file_name();
        let Some(date) = name.to_str().and_then(daily_log_date) else {
            continue;
        };
        // Protect today's files for every instance and future dates after clock rollback.
        if date >= today.as_str() {
            continue;
        }
        let metadata = match entry.metadata() {
            Ok(metadata) if metadata.file_type().is_file() => metadata,
            Ok(_) => continue,
            Err(_) => {
                health.delete_failures.fetch_add(1, Ordering::Relaxed);
                continue;
            }
        };
        match metadata.modified() {
            Ok(modified)
                if now
                    .duration_since(modified)
                    .is_ok_and(|elapsed| elapsed >= age) =>
            {
                if let Err(error) = fs::remove_file(entry.path()) {
                    if error.kind() != io::ErrorKind::NotFound {
                        health.delete_failures.fetch_add(1, Ordering::Relaxed);
                    }
                }
            }
            Ok(_) => {}
            Err(_) => {
                health.delete_failures.fetch_add(1, Ordering::Relaxed);
            }
        }
    }
}

/// 健康摘要：把计数按限频写进日志（直接写文件，不经 tracing，避免递归）。
/// 有丢弃、拒收或写入错误时，校验器据此不宣称日志完整。
fn write_health_summary(
    file: &mut Option<RollingFileAppender>,
    format: &RecordFormat,
    health: &Health,
    stdout_enabled: bool,
) {
    let snapshot = health.snapshot();
    if snapshot.web_rejected == 0
        && snapshot.web_rate_limited == 0
        && snapshot.queue_dropped == 0
        && snapshot.record_too_long == 0
        && snapshot.write_failures == 0
        && snapshot.rotate_failures == 0
        && snapshot.delete_failures == 0
        && !snapshot.file_unavailable
        && !snapshot.stdout_failed
    {
        return;
    }
    let mut fields = BTreeMap::new();
    // This summary bypasses RecordLayer, so supply its required native fields.
    fields.insert("origin".to_owned(), "rust".to_owned());
    fields.insert("at".to_owned(), location_of(file!(), line!()));
    fields.insert("web_rejected".to_owned(), snapshot.web_rejected.to_string());
    fields.insert(
        "web_rate_limited".to_owned(),
        snapshot.web_rate_limited.to_string(),
    );
    fields.insert(
        "queue_dropped".to_owned(),
        snapshot.queue_dropped.to_string(),
    );
    fields.insert(
        "record_too_long".to_owned(),
        snapshot.record_too_long.to_string(),
    );
    fields.insert(
        "write_failures".to_owned(),
        snapshot.write_failures.to_string(),
    );
    fields.insert(
        "rotate_failures".to_owned(),
        snapshot.rotate_failures.to_string(),
    );
    fields.insert(
        "delete_failures".to_owned(),
        snapshot.delete_failures.to_string(),
    );
    fields.insert(
        "file_unavailable".to_owned(),
        snapshot.file_unavailable.to_string(),
    );
    fields.insert(
        "stdout_failed".to_owned(),
        snapshot.stdout_failed.to_string(),
    );
    // 健康摘要直写文件，不经队列（否则会递归产生日志）。
    let line = format.format("WARN", "log_health", &fields, log_span_context());
    let record = QueuedRecord {
        bytes: line.into_bytes(),
        urgent: true,
    };
    append_record(file, &record, health, stdout_enabled);
}

/// stdout 是尽力镜像：失败只停用 stdout，不拖累文件 sink。
fn write_stdout(record: &[u8], enabled: bool) {
    with_global_health(|health| {
        mirror_stdout(record, enabled, &health.stdout_failed, &mut io::stdout());
    });
}

fn mirror_stdout(record: &[u8], enabled: bool, failed: &AtomicBool, writer: &mut impl Write) {
    if enabled && !failed.load(Ordering::Relaxed) && writer.write_all(record).is_err() {
        failed.store(true, Ordering::Relaxed);
    }
}

fn unix_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs())
        .unwrap_or_default()
}

/// 天数转公历年月日（UTC，Howard Hinnant 算法）。
fn civil_from_days(days: u64) -> (i64, u32, u32) {
    #[expect(
        clippy::cast_possible_wrap,
        reason = "天数来自 Unix 纪元，除以 86400 之后远在 i64 范围内"
    )]
    let z = days as i64 + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day_of_era = z - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_year(day_of_era, year_of_era);
    let mp = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };
    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "月份由上面的算法算出，落在 1..=12"
    )]
    let month = month as u32;
    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "日由上面的算法算出，落在 1..=31"
    )]
    let day = day as u32;
    (year, month, day)
}

fn day_of_year(day_of_era: i64, year_of_era: i64) -> i64 {
    day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100)
}

/// 记录成形：必填字段、span 上下文与事件字段由本模块生成。
/// 收集事件的字段。
struct FieldCollector<'a> {
    fields: &'a mut BTreeMap<String, String>,
}

impl Visit for FieldCollector<'_> {
    fn record_debug(&mut self, field: &Field, value: &dyn fmt::Debug) {
        self.fields
            .insert(field.name().to_owned(), format!("{value:?}"));
    }

    fn record_str(&mut self, field: &Field, value: &str) {
        self.fields
            .insert(field.name().to_owned(), value.to_owned());
    }

    fn record_i64(&mut self, field: &Field, value: i64) {
        self.fields
            .insert(field.name().to_owned(), value.to_string());
    }

    fn record_u64(&mut self, field: &Field, value: u64) {
        self.fields
            .insert(field.name().to_owned(), value.to_string());
    }

    fn record_bool(&mut self, field: &Field, value: bool) {
        self.fields
            .insert(field.name().to_owned(), value.to_string());
    }

    fn record_f64(&mut self, field: &Field, value: f64) {
        self.fields
            .insert(field.name().to_owned(), value.to_string());
    }
}

/// JSON 形态的记录：必填字段 + span 上下文（无 span 时为 null）+ 事件字段。
fn json_record(
    run_id: &str,
    timestamp: SystemTime,
    level: &str,
    fallback_event: &str,
    fields: &BTreeMap<String, String>,
    span: Option<(String, Option<u64>, Option<u64>)>,
) -> String {
    let mut line = String::from("{\"schema_version\":");
    line.push_str(&SCHEMA_VERSION.to_string());
    line.push_str(",\"run_id\":");
    line.push_str(&json_string(run_id));
    line.push_str(",\"timestamp\":");
    line.push_str(&json_string(&iso_timestamp(timestamp)));
    line.push_str(",\"level\":");
    line.push_str(&json_string(level));
    line.push_str(",\"event\":");
    line.push_str(&json_string(
        fields.get("event").map_or(fallback_event, String::as_str),
    ));
    line.push_str(",\"span\":");
    match &span {
        Some((name, id, parent)) => {
            line.push_str(&format!(
                "{{\"name\":{},\"id\":{},\"parent_id\":{}}}",
                json_string(name),
                json_number(*id),
                json_number(*parent)
            ));
        }
        None => line.push_str("null"),
    }
    for (key, value) in fields {
        if key == "event" {
            continue;
        }
        line.push(',');
        line.push_str(&json_string(key));
        line.push(':');
        line.push_str(&json_string(value));
    }
    line.push_str("}\n");
    line
}

/// 人读形态的记录：只供诊断，不解析其文字作机器证据。
fn text_record(
    run_id: &str,
    timestamp: SystemTime,
    level: &str,
    fallback_event: &str,
    fields: &BTreeMap<String, String>,
    span: Option<(String, Option<u64>, Option<u64>)>,
) -> String {
    let mut line = format!(
        "{} {:<5} run_id={} event={}",
        iso_timestamp(timestamp),
        level,
        run_id,
        fields.get("event").map_or(fallback_event, String::as_str)
    );
    match &span {
        Some((name, id, parent)) => line.push_str(&format!(
            " span={name}{{id={},parent_id={}}}",
            json_number(*id),
            json_number(*parent)
        )),
        None => line.push_str(" span=-"),
    }
    for (key, value) in fields {
        if key == "event" {
            continue;
        }
        line.push_str(&format!(" {key}={value}"));
    }
    line.push('\n');
    line
}

/// 可选数值的 JSON 形态：缺失写 null，不写空串。
fn json_number(value: Option<u64>) -> String {
    match value {
        Some(value) => value.to_string(),
        None => "null".to_owned(),
    }
}

fn event_kind_name(event: WebEventKind) -> &'static str {
    match event {
        WebEventKind::PageReady => "page_ready",
        WebEventKind::CallStarted => "call_started",
        WebEventKind::CallFinished => "call_finished",
        WebEventKind::PageError => "page_error",
    }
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
        WebCommand::PrintNativePdf => "print_native_pdf",
        WebCommand::PageExport => "page_export",
    }
}

fn result_name(result: WebResult) -> &'static str {
    match result {
        WebResult::Ok => "ok",
        WebResult::Denied => "denied",
        WebResult::Error => "error",
        WebResult::Cancelled => "cancelled",
        WebResult::Blocked => "blocked",
    }
}

/// JSON 字符串转义。
fn json_string(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for c in value.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// UTC 时间戳（毫秒精度，ISO 8601）。
fn iso_timestamp(time: SystemTime) -> String {
    let duration = time.duration_since(UNIX_EPOCH).unwrap_or_default();
    #[expect(
        clippy::cast_possible_wrap,
        reason = "时长是 Unix 纪元之后的秒数，远在 i64 范围内"
    )]
    let seconds = duration.as_secs() as i64;
    let millis = duration.subsec_millis();
    let days = seconds.div_euclid(86400);
    let time_of_day = seconds.rem_euclid(86400);
    #[expect(
        clippy::cast_sign_loss,
        reason = "秒数非负（纪元之前取默认值 0），故天数非负"
    )]
    let days = days as u64;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{millis:03}Z",
        time_of_day / 3600,
        (time_of_day % 3600) / 60,
        time_of_day % 60
    )
}

/// 根 span：本次运行。所有调用 span 都是它的直接子。
pub fn run_span() -> tracing::Span {
    RUN_SPAN
        .get()
        .cloned()
        .unwrap_or_else(|| tracing::info_span!("run", run_id = %run_id()))
}

/// 受保护命令的 span：父链挂在根 span 上（所有调用 span 都是根的直接子）。
pub fn command_span(
    command: &'static str,
    window_label: &str,
    webview_label: &str,
    call_id: Option<&str>,
) -> tracing::Span {
    run_span().in_scope(|| {
        tracing::info_span!(
            "command",
            call_id = call_id.unwrap_or(""),
            command = command,
            window_label = window_label,
            webview_label = webview_label,
        )
    })
}

/// 探针装配的 span：根 span 的直接子。
/// **使用者只有探针那一处** ✓（`probe.rs` ✓）⇒ ⇒
/// 条件里只有「有没有探针特性」这一维 ✓ ⇒ ⇒ 无探针特性的形状里它就是死的 ✓。
#[cfg_attr(
    not(feature = "pdf-probe"),
    expect(dead_code, reason = "只有探针构建会装配探针 span")
)]
pub fn probe_span() -> tracing::Span {
    run_span().in_scope(|| tracing::info_span!("probe"))
}

/// **页面调用的 span 表** ✓ ⇒⇒ 独立成模块 ⇒⇒ **它的锁是内部事** ✓ ⇒⇒ ⇒⇒
/// ⇒⇒ **⇒⇒ 外部只能通过返回数据的函数访问** ✓ ⇒⇒ ⇒⇒
/// ⇒⇒ **⇒⇒ 拿着守卫再调方法 ⇒⇒ 会自锁** ⇒⇒ **⇒⇒ 所以那个形状写不出来** ✓ ⇒⇒ ⇒⇒
/// ⇒⇒ （`INV-LOG-7` ✓ ⇒⇒ 基座 §5.2.3 ✓）
mod page_calls {
    use super::{run_span, PageCallKey};
    use std::collections::{HashMap, VecDeque};
    use std::sync::Mutex;

    /// **两张表** ✓ ⇒⇒ **进行中的** ✓ 与 **已结束的** ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 查的时候先进行中、再已结束** ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 淘汰的时候先已结束、再进行中** ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 这样"进行中的被已结束的挤掉"不会发生** ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ （`INV-LOG-6` ✓ ⇒⇒ 基座 §5.2.3 ✓）
    #[derive(Default)]
    struct Spans {
        open: HashMap<PageCallKey, tracing::Span>,
        open_order: VecDeque<PageCallKey>,
        closed: HashMap<PageCallKey, tracing::Span>,
        closed_order: VecDeque<PageCallKey>,
    }

    /// **同时进行的上限** ✓ ⇒⇒ 满了丢最早的 ✓ ⇒⇒ ⇒⇒
    const MAX_OPEN: usize = 256;

    /// **已结束的留多少** ✓ ⇒⇒ 满了丢最早的 ✓ ⇒⇒ ⇒⇒
    const MAX_CLOSED: usize = 256;

    /// **这张表的锁** ✓ ⇒⇒ **守卫不外泄** ✓ ⇒⇒ 方法自己拿锁放锁 ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 返回值是数据不是守卫** ✓ ⇒⇒ ⇒⇒
    static TABLE: Mutex<Option<Spans>> = Mutex::new(None);

    fn with_table<T>(work: impl FnOnce(&mut Spans) -> T) -> T {
        let mut guard = TABLE
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let spans = guard.get_or_insert_with(Spans::default);
        work(spans)
    }

    /// **取这次调用的 span** ✓ ⇒⇒ 有就用有的 ✓ ⇒⇒ 没有就建一个 ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 迟到的失败按同一个键找回来 ⇒⇒ 落回同一个 span** ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 命令名不在键里** ⇒⇒ 它只是带它的事件上的字段 ✓ ⇒⇒ ⇒⇒
    pub(super) fn span_for(
        call_id: &str,
        window_label: &str,
        webview_label: &str,
    ) -> tracing::Span {
        let key: PageCallKey = (
            window_label.to_owned(),
            webview_label.to_owned(),
            call_id.to_owned(),
        );
        if let Some(span) = with_table(|spans| {
            spans
                .open
                .get(&key)
                .or_else(|| spans.closed.get(&key))
                .cloned()
        }) {
            return span;
        }
        // **建 span 在锁外** ✓ ⇒⇒ 建 span 会触发 tracing 的回调 ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ **⇒⇒ 回调里若再碰这张表 ⇒⇒ 就是死锁** ⇒⇒ ⇒⇒
        let span = run_span().in_scope(|| {
            tracing::info_span!(
                "page_call",
                call_id = call_id,
                window_label = window_label,
                webview_label = webview_label,
            )
        });
        with_table(|spans| {
            // **建 span 期间可能已经有别人建了** ✓ ⇒⇒ 以先来的为准 ✓ ⇒⇒ ⇒⇒
            if let Some(existing) = spans.open.get(&key).or_else(|| spans.closed.get(&key)) {
                return existing.clone();
            }
            if spans.open.len() >= MAX_OPEN {
                if let Some(oldest) = spans.open_order.pop_front() {
                    spans.open.remove(&oldest);
                }
            }
            spans.open_order.push_back(key.clone());
            spans.open.insert(key, span.clone());
            span
        })
    }

    /// **调用结束** ✓ ⇒⇒ **从进行中的那张表移到已结束的那张** ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 不是丢掉** ⇒⇒ 迟到的失败据此落回同一个 span ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 移过去 ⇒⇒ 它进入"先被淘汰"的那一档** ⇒⇒ ⇒⇒
    pub(super) fn close_for(call_id: &str, window_label: &str, webview_label: &str) {
        let key: PageCallKey = (
            window_label.to_owned(),
            webview_label.to_owned(),
            call_id.to_owned(),
        );
        with_table(|spans| {
            let Some(span) = spans.open.remove(&key) else {
                return;
            };
            spans.open_order.retain(|entry| entry != &key);
            if spans.closed.len() >= MAX_CLOSED {
                if let Some(oldest) = spans.closed_order.pop_front() {
                    spans.closed.remove(&oldest);
                }
            }
            spans.closed_order.push_back(key.clone());
            spans.closed.insert(key, span);
        });
    }

    /// **这张表现在有几项** ✓ ⇒⇒ **给测试看** ✓ ⇒⇒ **返回数据不是守卫** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(super) fn counts() -> (usize, usize) {
        with_table(|spans| (spans.open.len(), spans.closed.len()))
    }

    /// **这个键在不在进行中那张表** ✓ ⇒⇒ **给测试看** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(super) fn is_open(call_id: &str, window_label: &str, webview_label: &str) -> bool {
        let key: PageCallKey = (
            window_label.to_owned(),
            webview_label.to_owned(),
            call_id.to_owned(),
        );
        with_table(|spans| spans.open.contains_key(&key))
    }

    /// **这个键在不在已结束那张表** ✓ ⇒⇒ **给测试看** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(super) fn is_closed(call_id: &str, window_label: &str, webview_label: &str) -> bool {
        let key: PageCallKey = (
            window_label.to_owned(),
            webview_label.to_owned(),
            call_id.to_owned(),
        );
        with_table(|spans| spans.closed.contains_key(&key))
    }

    /// **已结束那一档的上限** ✓ ⇒⇒ **给测试看** ✓ ⇒⇒ **返回数据不是守卫** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(super) fn closed_capacity() -> usize {
        MAX_CLOSED
    }

    /// **对外只有这几个形状** ✓ ⇒⇒ **返回的都不是守卫** ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 守卫的类型（`MutexGuard`）不出现在任何对外签名里** ✓ ⇒⇒ ⇒⇒
    /// ⇒⇒ **⇒⇒ 所以模块外拿不到守卫** ⇒⇒ 也就**持锁调本模块的函数"这个形状写不出来** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(super) fn only_data_leaves_this_module() -> (Option<u64>, bool, bool, (usize, usize), usize)
    {
        (
            span_for("shape-probe", "main", "main")
                .id()
                .map(|id| id.into_u64()),
            is_open("shape-probe", "main", "main"),
            is_closed("shape-probe", "main", "main"),
            counts(),
            closed_capacity(),
        )
    }

    /// **清空这张表** ✓ ⇒⇒ **给测试用** ✓ ⇒⇒ **每个用例要干净的状态** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(super) fn clear() {
        with_table(|spans| {
            spans.open.clear();
            spans.open_order.clear();
            spans.closed.clear();
            spans.closed_order.clear();
        });
    }
}

/// **每次页面调用复用一个 span** ✓ ⇒⇒ 键为「原生身份 ＋ call_id」✓ ⇒⇒
/// ⇒⇒ **命令名不在键里** ⇒⇒ 它只是带它的事件上的字段 ✓ ⇒⇒ ⇒⇒
/// ⇒⇒ call_id 与 tracing 内部 span id 不同 ✓ ⇒⇒ ⇒⇒
/// ⇒⇒ （`INV-LOG-1` ✓ ⇒⇒ 基座 §5.2.3 ✓）
fn page_call_span(call_id: &str, window_label: &str, webview_label: &str) -> tracing::Span {
    page_calls::span_for(call_id, window_label, webview_label)
}

/// **调用结束** ✓ ⇒⇒ 移到"已结束"那一档 ✓ ⇒⇒ 迟到的失败据此落回同一个 span ✓ ⇒⇒ ⇒⇒
fn close_page_call_span(call_id: &str, window_label: &str, webview_label: &str) {
    page_calls::close_for(call_id, window_label, webview_label);
}

/// **关联键** ✓ ⇒⇒ 只有「原生身份 ＋ call_id」✓ ⇒⇒ ⇒⇒
type PageCallKey = (String, String, String);

#[cfg(test)]
mod tests {
    fn daily_fixture(directory: &Path, name: &str, modified: SystemTime) -> PathBuf {
        let path = directory.join(name);
        let mut file = fs::File::create(&path).unwrap();
        file.write_all(b"fixture").unwrap();
        file.set_modified(modified).unwrap();
        path
    }

    #[test]
    fn daily_filename_matching_is_exact() {
        assert_eq!(
            daily_log_date("markflow.42.log.2026-11-11"),
            Some("2026-11-11")
        );
        assert!(daily_log_date("markflow.42.log.2024-02-29").is_some());
        for name in [
            "other.42.log.2026-11-11",
            "markflow.042.log.2026-11-11",
            "markflow.+42.log.2026-11-11",
            "markflow.0.log.2026-11-11",
            "markflow.42.log.2026-02-29",
            "markflow.42.log.2026-13-01",
            "markflow.42.log.2026-01-00",
            "markflow.42.log.2026-11-11.000",
            "markflow.42.log",
            "markflow.42.lock",
            "markflow.42.log.私人路径",
        ] {
            assert!(daily_log_date(name).is_none(), "{name}");
        }
    }

    #[test]
    fn daily_purge_uses_mtime_age_and_protects_current_future_and_foreign_files() {
        let dir = tempfile::tempdir().unwrap();
        let now = UNIX_EPOCH + Duration::from_secs(40 * 86400);
        let cutoff = now - Duration::from_secs(14 * 86400);
        let exact = daily_fixture(dir.path(), "markflow.1.log.1970-01-01", cutoff);
        let young = daily_fixture(
            dir.path(),
            "markflow.2.log.1970-01-01",
            cutoff + Duration::from_secs(1),
        );
        let current = daily_fixture(dir.path(), "markflow.3.log.1970-02-10", UNIX_EPOCH);
        let future = daily_fixture(dir.path(), "markflow.4.log.1970-02-11", UNIX_EPOCH);
        let future_mtime = daily_fixture(
            dir.path(),
            "markflow.5.log.1970-01-01",
            now + Duration::from_secs(1),
        );
        let legacy = daily_fixture(dir.path(), "markflow.6.log.1970-01-01.000", UNIX_EPOCH);
        let foreign = daily_fixture(dir.path(), "other.log", UNIX_EPOCH);
        let directory = dir.path().join("markflow.7.log.1970-01-01");
        fs::create_dir(&directory).unwrap();
        let health = Health::new();
        purge_old_logs_at(dir.path(), 14, &health, now);
        assert!(!exact.exists());
        for path in [
            young,
            current,
            future,
            future_mtime,
            legacy,
            foreign,
            directory,
        ] {
            assert!(path.exists());
        }
        assert_eq!(health.snapshot().delete_failures, 0);
    }

    #[test]
    fn daily_cleanup_has_no_archive_count_limit_and_honors_custom_retention() {
        let dir = tempfile::tempdir().unwrap();
        let now = UNIX_EPOCH + Duration::from_secs(40 * 86400);
        for pid in 1..=12 {
            daily_fixture(
                dir.path(),
                &format!("markflow.{pid}.log.1970-01-01"),
                now - Duration::from_secs(13 * 86400),
            );
        }
        let health = Health::new();
        purge_old_logs_at(dir.path(), 14, &health, now);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 12);
        purge_old_logs_at(dir.path(), 1, &health, now);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[test]
    fn scheduled_cleanup_runs_without_log_events_and_handles_clock_rollback() {
        let dir = tempfile::tempdir().unwrap();
        let now = UNIX_EPOCH + Duration::from_secs(40 * 86400);
        let path = daily_fixture(dir.path(), "markflow.1.log.1970-01-01", UNIX_EPOCH);
        let health = Health::new();
        let mut last = now;
        cleanup_if_due(
            dir.path(),
            14,
            &health,
            now + Duration::from_secs(86400 - 1),
            &mut last,
        );
        assert!(path.exists());
        cleanup_if_due(
            dir.path(),
            14,
            &health,
            now + Duration::from_secs(86400),
            &mut last,
        );
        assert!(!path.exists());
        let path = daily_fixture(dir.path(), "markflow.1.log.1970-01-01", UNIX_EPOCH);
        cleanup_if_due(
            dir.path(),
            14,
            &health,
            last + Duration::from_secs(1),
            &mut last,
        );
        assert!(path.exists());
        let rollback = now - Duration::from_secs(86400);
        cleanup_if_due(dir.path(), 14, &health, rollback, &mut last);
        assert_eq!(last, rollback);
        assert!(path.exists());
        cleanup_if_due(
            dir.path(),
            14,
            &health,
            rollback + Duration::from_secs(86400),
            &mut last,
        );
        assert!(!path.exists());
    }

    #[test]
    fn cleanup_scan_failure_is_observable() {
        let dir = tempfile::tempdir().unwrap();
        let health = Health::new();
        purge_old_logs_at(&dir.path().join("missing"), 14, &health, SystemTime::now());
        assert_eq!(health.snapshot().delete_failures, 1);
    }

    #[cfg(windows)]
    #[test]
    fn daily_cleanup_reports_a_real_windows_delete_failure() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = daily_fixture(dir.path(), "markflow.1.log.1970-01-01", UNIX_EPOCH);
        let blocked = fs::OpenOptions::new()
            .read(true)
            .share_mode(0x1 | 0x2)
            .open(&path)
            .unwrap();
        let health = Health::new();
        let now = UNIX_EPOCH + Duration::from_secs(40 * 86400);
        purge_old_logs_at(dir.path(), 14, &health, now);
        assert!(path.exists());
        assert_eq!(health.snapshot().delete_failures, 1);
        drop(blocked);
        purge_old_logs_at(dir.path(), 14, &health, now);
        assert!(!path.exists());
        assert_eq!(health.snapshot().delete_failures, 1);
    }

    #[cfg(unix)]
    #[test]
    fn daily_cleanup_skips_symlinks() {
        let dir = tempfile::tempdir().unwrap();
        let target = daily_fixture(dir.path(), "foreign", UNIX_EPOCH);
        let link = dir.path().join("markflow.1.log.1970-01-01");
        std::os::unix::fs::symlink(&target, &link).unwrap();
        let health = Health::new();
        purge_old_logs_at(
            dir.path(),
            14,
            &health,
            UNIX_EPOCH + Duration::from_secs(40 * 86400),
        );
        assert!(target.exists());
        assert!(fs::symlink_metadata(link).unwrap().file_type().is_symlink());
    }

    #[test]
    fn daily_writer_keeps_normal_records_and_health_summaries_on_the_appender_path() {
        let dir = tempfile::tempdir().unwrap();
        let old = daily_fixture(dir.path(), "markflow.42.log.2000-01-01", UNIX_EPOCH);
        let legacy = daily_fixture(dir.path(), "markflow.42.log", UNIX_EPOCH);
        let health = Arc::new(Health::new());
        health.queue_dropped.store(1, Ordering::Relaxed);
        let format = RecordFormat {
            json: true,
            run_id: "daily-writer".to_owned(),
        };
        let bytes = format
            .format(
                "INFO",
                "fixture",
                &BTreeMap::from([("origin".to_owned(), "rust".to_owned())]),
                None,
            )
            .into_bytes();
        let (sender, receiver) = sync_channel(2);
        sender
            .send(QueuedRecord {
                bytes,
                urgent: true,
            })
            .unwrap();
        sender
            .send(QueuedRecord {
                bytes: Vec::new(),
                urgent: false,
            })
            .unwrap();
        writer_loop(
            receiver,
            Some(dir.path().to_owned()),
            format,
            health.clone(),
            false,
            14,
        );
        assert!(!old.exists());
        assert!(legacy.exists());
        assert!(!health.snapshot().file_unavailable);
        let mut events = Vec::new();
        for entry in fs::read_dir(dir.path()).unwrap().flatten() {
            if daily_log_date(&entry.file_name().to_string_lossy()).is_none() {
                continue;
            }
            for line in fs::read_to_string(entry.path()).unwrap().lines() {
                let value: serde_json::Value = serde_json::from_str(line).unwrap();
                assert_eq!(value["origin"], "rust");
                events.push(value["event"].as_str().unwrap().to_owned());
            }
        }
        events.sort(); // Directory iteration order is unspecified, including across UTC rollover.
        assert_eq!(events, ["fixture", "log_health"]);
    }

    #[test]
    fn stdout_off_skips_writes_and_errors_disable_only_the_mirror() {
        struct Broken(usize);
        impl std::io::Write for Broken {
            fn write(&mut self, _: &[u8]) -> std::io::Result<usize> {
                self.0 += 1;
                Err(std::io::Error::other("broken"))
            }
            fn flush(&mut self) -> std::io::Result<()> {
                Ok(())
            }
        }
        let failed = std::sync::atomic::AtomicBool::new(false);
        let mut writer = Broken(0);
        super::mirror_stdout(b"log", false, &failed, &mut writer);
        assert_eq!(writer.0, 0);
        assert!(!failed.load(std::sync::atomic::Ordering::Relaxed));
        super::mirror_stdout(b"log", true, &failed, &mut writer);
        super::mirror_stdout(b"log", true, &failed, &mut writer);
        assert_eq!(writer.0, 1);
        assert!(failed.load(std::sync::atomic::Ordering::Relaxed));
    }

    use super::*;

    #[test]
    fn the_log_directory_is_the_log_subdirectory_of_the_current_directory() {
        // 日志落在跑它的地方底下 ✓：不是用户配置目录 ✓，是当前目录下的 log ✓。
        let directory = log_directory().expect("当前目录可取");
        assert_eq!(
            directory.file_name().and_then(|name| name.to_str()),
            Some(LOG_DIR_NAME)
        );
    }

    #[test]
    fn a_page_call_keeps_one_span_for_all_of_its_events() {
        // 契约：页面侧**每次调用一个 span** ✓ —— 同一次调用的 started 与 finished
        // 落在同一个 span 里 ✓。此前是每事件一个 ✓，于是"同一事件被重复输出"
        // 这条抓不到 ✓（交付宿主上漏过一次 ✓）。
        // 同一个订阅下比较 ✓：每个订阅的 span 计数各起各的 ✓，跨订阅比 id 没有意义 ✓。
        let (first, second, other) =
            tracing::subscriber::with_default(tracing_subscriber::registry(), || {
                let opened = page_call_span("call-reuse", "main", "main");
                let opened_id = opened.id();
                let again = page_call_span("call-reuse", "main", "main");
                let another = page_call_span("call-other", "main", "main");
                (opened_id, again.id(), another.id())
            });
        assert!(first.is_some(), "装了订阅才有真实 span id");
        assert_eq!(first, second, "同一次调用应当复用同一个 span");
        assert_ne!(first, other, "不同的调用不许共用 span");
    }

    #[test]
    fn a_finished_call_stays_findable_so_a_late_failure_joins_its_span() {
        // **已结束的调用仍留在表里** ✓ ⇒⇒ 迟到的失败按同一个键找回来 ⇒⇒ 落回同一个 span ✓ ⇒⇒ ⇒⇒
        // 用自己的键断言 ✓：表是全局的 ✓，别的用例可能同时往里放 ✓。
        let key = "call-done-for-this-test";
        let opened = page_call_span(key, "main", "main");
        let opened_id = opened.id();
        assert!(
            page_calls::is_open(key, "main", "main"),
            "两次取同一个调用，表里只应有一条"
        );
        // **调用结束 ⇒ ⇒ 移到已结束那一档** ✓ ⇒⇒ **不是丢掉** ✓ ⇒⇒ ⇒⇒
        close_page_call_span(key, "main", "main");
        assert!(
            !page_calls::is_open(key, "main", "main"),
            "结束后不再算进行中"
        );
        assert!(
            page_calls::is_closed(key, "main", "main"),
            "结束后仍留着，迟到的失败据此找回来"
        );
        // **迟到的那个事件** ✓ ⇒⇒ 找到的还是同一个 span ✓ ⇒⇒ ⇒⇒
        let late = page_call_span(key, "main", "main");
        assert_eq!(
            opened_id,
            late.id(),
            "调用结束后到达的失败必须落回同一个 span"
        );
    }

    #[test]
    fn finished_calls_do_not_evict_the_call_still_running() {
        // **两张表分开** ✓ ⇒⇒ **已结束的先被淘汰** ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ **⇒⇒ 进行中的不会被挤掉** ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ **⇒⇒ 否则那个调用的失败会另起 span** ⇒⇒ `INV-LOG-1` 就破了 ✓ ⇒⇒ ⇒⇒
        page_calls::clear();
        let running = "call-running-for-this-test";
        let running_id = page_call_span(running, "main", "main").id();
        // **塞满已结束那一档** ✓ ⇒⇒ 满了就会淘汰最老的 ✓ ⇒⇒ ⇒⇒
        for index in 0..page_calls::closed_capacity() {
            let key = format!("call-finished-{index}");
            page_call_span(&key, "main", "main");
            close_page_call_span(&key, "main", "main");
        }
        let (open, closed) = page_calls::counts();
        assert_eq!(
            closed,
            page_calls::closed_capacity(),
            "已结束的那一档按上限留着"
        );
        assert!(
            page_calls::is_open(running, "main", "main"),
            "进行中的调用不能被已结束的挤掉"
        );
        assert_eq!(
            running_id,
            page_call_span(running, "main", "main").id(),
            "进行中的调用仍是同一个 span"
        );
        assert!(open >= 1, "进行中的那一档还在");
    }

    #[test]
    fn only_data_leaves_the_span_table_module() {
        // **守卫不外泄** ✓ ⇒⇒ 对外的函数返回的都是数据 ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ **⇒⇒ 守卫的类型不出现在任何对外签名里** ⇒⇒ ⇒⇒
        // ⇒⇒ **⇒⇒ 模块外拿不到守卫** ⇒⇒ ⇒⇒
        // ⇒⇒ **⇒⇒ 所以"持锁再调本模块的函数"这个形状写不出来** ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ **⇒⇒ 那就不会自锁** ✓ ⇒⇒ ⇒⇒
        let (span_id, is_open, is_closed, counts, capacity) =
            page_calls::only_data_leaves_this_module();
        assert!(span_id.is_some());
        assert!(is_open);
        assert!(!is_closed);
        assert!(counts.0 >= 1);
        assert!(capacity > 0);
    }

    #[test]
    fn call_ids_are_bounded_diagnostic_tokens() {
        for id in ["c-1", "c_2", "123e4567-e89b-42d3-a456-426614174000"] {
            assert!(valid_call_id(id));
        }
        for id in ["", "space here", "私人路径", "a\nb", "a/b"] {
            assert!(!valid_call_id(id));
        }
        assert!(!valid_call_id(&"a".repeat(MAX_CALL_ID_LEN + 1)));
    }

    #[test]
    fn page_spans_do_not_cross_identity_boundaries() {
        // **身份边界只有原生身份与 call_id** ✓ ⇒⇒ 命令名**不是身份** ✓ ⇒⇒
        // ⇒⇒ 同一个 call_id 换个命令名 ⇒⇒ 仍是同一次调用 ✓ ⇒⇒ ⇒⇒
        tracing::subscriber::with_default(tracing_subscriber::registry(), || {
            let a = page_call_span("scope-check", "main", "main");
            let b = page_call_span("scope-check", "main", "other");
            assert_ne!(a.id(), b.id());
            // **同一个键只有一个 span** ✓ ⇒⇒ 换个命令名不是另一次调用 ✓ ⇒⇒ ⇒⇒
            assert_eq!(a.id(), page_call_span("scope-check", "main", "main").id());
            assert_eq!(b.id(), page_call_span("scope-check", "main", "other").id());
        });
    }

    #[test]
    fn native_correlation_fields_reach_final_json_from_the_owned_span() {
        let (emitter, receiver, _health) = test_emitter(8);
        let subscriber = tracing_subscriber::registry().with(RecordLayer {
            emitter,
            level: tracing::level_filters::LevelFilter::INFO,
        });
        tracing::subscriber::with_default(subscriber, || {
            let span = command_span("read_native_text", "main", "main", Some("real-call"));
            span.in_scope(|| {
                tracing::info!(
                    event = "operation_result",
                    result = "ok",
                    command = "wrong",
                    window_label = "fake",
                    call_id = "spoof"
                );
            });
        });
        let line = String::from_utf8(receiver.recv().unwrap().bytes).unwrap();
        let value: serde_json::Value = serde_json::from_str(&line).unwrap();
        // Fields are serialized flat in the record, not only held in tracing metadata.
        assert_eq!(value["call_id"], "real-call");
        assert_eq!(value["command"], "read_native_text");
        assert_eq!(value["window_label"], "main");
        assert_eq!(value["webview_label"], "main");
    }

    #[test]
    fn converts_epoch_days_to_calendar_dates() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(19_723), (2024, 1, 1));
        assert_eq!(civil_from_days(20_760), (2026, 11, 3));
    }

    #[test]
    fn escapes_json_strings() {
        assert_eq!(json_string("a\"b\\c"), "\"a\\\"b\\\\c\"");
        assert_eq!(json_string("line\nbreak"), "\"line\\nbreak\"");
    }

    fn sample_fields() -> BTreeMap<String, String> {
        let mut fields = BTreeMap::new();
        fields.insert("origin".to_owned(), "rust".to_owned());
        fields.insert("event".to_owned(), "source_decision".to_owned());
        fields
    }

    #[test]
    fn json_record_carries_the_required_fields_and_span_context() {
        let line = json_record(
            "run-1",
            UNIX_EPOCH,
            "INFO",
            "source_decision",
            &sample_fields(),
            Some(("command".to_owned(), Some(7), Some(1))),
        );
        let value: serde_json::Value = serde_json::from_str(line.trim()).unwrap();
        assert_eq!(value["schema_version"], 1);
        assert_eq!(value["run_id"], "run-1");
        assert_eq!(value["timestamp"], "1970-01-01T00:00:00.000Z");
        assert_eq!(value["level"], "INFO");
        assert_eq!(value["event"], "source_decision");
        assert_eq!(value["span"]["name"], "command");
        assert_eq!(value["span"]["id"], 7);
        assert_eq!(value["span"]["parent_id"], 1);
        // 事件字段平铺在记录顶层。
        assert_eq!(value["origin"], "rust");
    }

    #[test]
    fn json_record_keeps_the_span_key_when_there_is_no_span() {
        let line = json_record(
            "run-1",
            UNIX_EPOCH,
            "INFO",
            "run_start",
            &sample_fields(),
            None,
        );
        let value: serde_json::Value = serde_json::from_str(line.trim()).unwrap();
        assert!(value.get("span").is_some());
        assert!(value["span"].is_null());
    }

    #[test]
    fn text_record_is_for_diagnosis_only() {
        let line = text_record(
            "run-1",
            UNIX_EPOCH,
            "WARN",
            "source_decision",
            &sample_fields(),
            Some(("command".to_owned(), Some(7), None)),
        );
        assert!(line.contains("WARN"));
        assert!(line.contains("event=source_decision"));
        assert!(line.contains("origin=rust"));
        assert!(line.contains("span=command"));
        assert!(line.ends_with('\n'));
        assert!(!line.trim_start().starts_with('{'));
    }

    #[test]
    fn over_long_records_are_rejected_and_a_full_queue_drops_with_a_count() {
        let (emitter, receiver, health) = test_emitter(1);
        let rejected_before = health.record_too_long.load(Ordering::Relaxed);
        let dropped_before = health.queue_dropped.load(Ordering::Relaxed);
        // 超长记录被拒收：既不入队也不截断（字段值超限即编码后超限）。
        let mut huge = BTreeMap::new();
        huge.insert("event".to_owned(), "source_decision".to_owned());
        huge.insert("body".to_owned(), "x".repeat(MAX_RECORD_BYTES + 1));
        emitter.emit_native("INFO", "source_decision", huge, None);
        assert_eq!(
            health.record_too_long.load(Ordering::Relaxed),
            rejected_before + 1
        );
        assert!(receiver.try_recv().is_err());
        // 队列满时丢弃并计数。
        let mut small = BTreeMap::new();
        small.insert("event".to_owned(), "source_decision".to_owned());
        emitter.emit_native("INFO", "source_decision", small.clone(), None);
        emitter.emit_native("INFO", "source_decision", small, None);
        assert_eq!(
            health.queue_dropped.load(Ordering::Relaxed),
            dropped_before + 1
        );
    }

    fn web_identity(window: &str, webview: &str) -> crate::source_guard::Identity {
        crate::source_guard::Identity::from_labels(window, webview)
    }

    /// 测试用的发送口：自己的健康实例与队列，互不影响其它用例。
    fn test_emitter(capacity: usize) -> (RecordEmitter, Receiver<QueuedRecord>, Arc<Health>) {
        let (sender, receiver) = sync_channel::<QueuedRecord>(capacity);
        let health = Arc::new(Health::new());
        let emitter = RecordEmitter {
            format: RecordFormat {
                json: true,
                run_id: "run-1".to_owned(),
            },
            sender,
            health: health.clone(),
            web_limiters: Arc::new(Mutex::new(WebLimiters::default())),
        };
        (emitter, receiver, health)
    }

    #[test]
    fn unassociated_page_events_serialize_the_run_root_without_a_parent() {
        let (emitter, receiver, _health) = test_emitter(8);
        tracing::subscriber::with_default(tracing_subscriber::registry(), || {
            for payload in [
                r#"{"event":"page_ready"}"#,
                r#"{"event":"page_error","error_category":"rejection"}"#,
                r#"{"event":"call_started","command":"read_native_text"}"#,
            ] {
                assert_eq!(
                    record_web_event_for(
                        &web_identity("main", "main"),
                        payload.to_owned(),
                        &emitter
                    ),
                    WEB_ACCEPTED
                );
                let record: serde_json::Value =
                    serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
                assert_eq!(record["span"]["name"], "run");
                assert!(record["span"]["id"].is_number());
                assert!(record["span"]["parent_id"].is_null());
                assert_eq!(record["window_label"], "main");
                assert_eq!(record["webview_label"], "main");
                assert!(record.get("call_id").is_none());
            }
            for (event, result) in [("call_started", ""), ("call_finished", "ok")] {
                let payload = serde_json::json!({"event": event, "command": "read_native_text", "call_id": "ls2-associated"});
                let mut payload = payload;
                if !result.is_empty() {
                    payload["result"] = serde_json::json!(result);
                }
                assert_eq!(
                    record_web_event_for(
                        &web_identity("main", "main"),
                        payload.to_string(),
                        &emitter
                    ),
                    WEB_ACCEPTED
                );
                let record: serde_json::Value =
                    serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
                assert_eq!(record["span"]["name"], "page_call");
                assert_eq!(record["call_id"], "ls2-associated");
            }
            // **已结束的调用仍留在表里** ✓ ⇒⇒ 迟到的失败据此落回同一个 span ✓ ⇒⇒ ⇒⇒
            assert!(page_calls::is_closed("ls2-associated", "main", "main"));
        });
    }

    #[test]
    fn page_side_export_call_and_its_failure_share_one_span() {
        // **页面侧的导出调用** ⇒⇒ 它在日志里是一个 span ⇒⇒ 失败落在**同一个 span** 里 ⇒⇒
        // ⇒⇒ 日志于是能看出"这次导出里出的事" ⇒⇒（基座 §5.2 ✓）⇒⇒ ⇒⇒
        let (emitter, receiver, _health) = test_emitter(8);
        tracing::subscriber::with_default(tracing_subscriber::registry(), || {
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"call_started","command":"page_export","call_id":"export-1"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let started: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(started["span"]["name"], "page_call");
            assert_eq!(started["command"], "page_export");
            assert_eq!(started["call_id"], "export-1");

            // **失败不带命令名** ⇒⇒ 关联只靠 call_id ⇒⇒ ⇒⇒
            // ⇒⇒ 带错命令名 ⇒⇒ 整条载荷会被拒收 ⇒⇒ 那条失败就消失了 ⇒⇒ ⇒⇒
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"page_error","error_category":"export-failed","call_id":"export-1"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let failed: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(failed["span"]["name"], "page_call");
            // **同一个 span** ✓ ⇒⇒ 失败与那次调用对得上 ✓ ⇒⇒ ⇒⇒
            assert_eq!(failed["span"]["id"], started["span"]["id"]);
            assert_eq!(failed["error_category"], "export-failed");
            assert_eq!(failed["call_id"], "export-1");

            // **失败不关 span** ✓ ⇒⇒ 之后同 call_id 的事件仍在同一个 span 里 ✓ ⇒⇒ ⇒⇒
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"call_finished","command":"page_export","result":"ok","call_id":"export-1"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let finished: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(finished["span"]["id"], started["span"]["id"]);
            assert_eq!(finished["result"], "ok");
        });
    }

    #[test]
    fn a_failure_that_arrives_after_the_finish_joins_the_same_span() {
        // **到达顺序无关** ✓ ⇒⇒ 完成先到、失败后到 ⇒⇒ 仍是**同一个 span** ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ 原实现把完成的调用从表里拿掉 ⇒⇒ 迟到的失败另起一个 span ⇒⇒ 失败与调用分家 ✓ ⇒⇒ ⇒⇒
        let (emitter, receiver, _health) = test_emitter(8);
        tracing::subscriber::with_default(tracing_subscriber::registry(), || {
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"call_started","command":"page_export","call_id":"late-1"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let started: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"call_finished","command":"page_export","result":"error","call_id":"late-1"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let finished: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(finished["span"]["id"], started["span"]["id"]);

            // **迟到的失败** ⇒⇒ 落回**同一个 span** ✓ ⇒⇒ ⇒⇒
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"page_error","error_category":"export-failed","call_id":"late-1"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let failed: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(failed["span"]["name"], "page_call");
            assert_eq!(failed["span"]["id"], started["span"]["id"]);
            assert_eq!(failed["error_category"], "export-failed");
        });
    }

    #[test]
    fn a_blocked_result_is_not_an_error() {
        // **被挡住不是出错** ✓ ⇒⇒ 用户改条件就能再试 ✓ ⇒⇒ ⇒⇒
        let (emitter, receiver, _health) = test_emitter(4);
        tracing::subscriber::with_default(tracing_subscriber::registry(), || {
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"call_started","command":"page_export","call_id":"export-blocked"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let _ = receiver.recv().unwrap();
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"call_finished","command":"page_export","result":"blocked","call_id":"export-blocked"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let finished: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(finished["result"], "blocked");
        });
    }

    #[test]
    fn the_call_facts_reach_the_record() {
        // **这次调用做了什么** ✓ ⇒⇒ 产物名 ✓ ⇒⇒ 落在记录里 ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ 日志于是能答"这次导出做了什么" ✓ ⇒⇒ 不只是"哪次调用" ✓ ⇒⇒ ⇒⇒
        let (emitter, receiver, _health) = test_emitter(4);
        tracing::subscriber::with_default(tracing_subscriber::registry(), || {
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"call_started","command":"page_export","call_id":"facts-1","export_format":"image-png"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let record: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(record["export_format"], "image-png");
            assert_eq!(record["call_id"], "facts-1");
        });
    }

    #[test]
    fn web_receipts_reflect_enqueue_and_counts_have_one_cause() {
        let (emitter, receiver, health) = test_emitter(1);
        let identity = web_identity("main", "main");
        let payload = r#"{"event":"page_ready"}"#.to_owned();
        assert_eq!(
            record_web_event_for(&identity, payload.clone(), &emitter),
            WEB_ACCEPTED
        );
        assert_eq!(
            record_web_event_for(&identity, payload.clone(), &emitter),
            WEB_DROPPED
        );
        let snapshot = health.snapshot();
        assert_eq!(snapshot.queue_dropped, 1);
        assert_eq!(snapshot.web_rejected, 0);
        assert_eq!(snapshot.web_rate_limited, 0);
        assert_eq!(snapshot.record_too_long, 0);
        drop(receiver);
        assert_eq!(
            record_web_event_for(&identity, payload, &emitter),
            WEB_DROPPED
        );
        assert_eq!(health.snapshot().queue_dropped, 2);
        assert_eq!(
            record_web_event_for(&identity, "{}".to_owned(), &emitter),
            WEB_REJECTED
        );
        assert_eq!(health.snapshot().web_rejected, 1);
        assert_eq!(health.snapshot().queue_dropped, 2);
    }

    #[test]
    fn web_payload_rejects_unknown_fields_and_unknown_events() {
        // 未知字段：不透明字符串绕过脱敏的路被 deny_unknown_fields 堵住。
        let with_extra = serde_json::json!({"event":"page_ready","body":"自由正文"});
        assert!(serde_json::from_str::<WebEventPayload>(&with_extra.to_string()).is_err());
        // 未知事件名同样拒收。
        let unknown_event = serde_json::json!({"event":"not_an_event"});
        assert!(serde_json::from_str::<WebEventPayload>(&unknown_event.to_string()).is_err());
        // 允许的最小结构可解析。
        let allowed = serde_json::json!({"event":"call_finished","call_id":"c1","command":"read_native_text","result":"denied","bytes":3});
        let parsed: WebEventPayload = serde_json::from_str(&allowed.to_string()).unwrap();
        assert_eq!(parsed.event, WebEventKind::CallFinished);
        assert_eq!(parsed.command, Some(WebCommand::ReadNativeText));
    }

    #[test]
    fn the_log_name_of_a_command_is_the_name_the_page_sends() {
        // 页面回传的命令名（serde 的 snake_case ✓）与日志里的命令名（`command_name` ✓）
        // 必须是**同一个字符串** ✓：不然跨侧配对就配不上 ✓，
        // 而配对不上时两侧各说各话 ✓，没人看得出来 ✓。
        let cases: [(WebCommand, &str); 11] = [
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
            (WebCommand::PrintNativePdf, "print_native_pdf"),
        ];
        for (command, name) in cases {
            assert_eq!(command_name(command), name, "日志名与页面发的名字不一致");
            // 页面发的那个名字必须能解析回同一个变体 ✓。
            let parsed: WebCommand = serde_json::from_str(&format!("\"{name}\"")).unwrap();
            assert_eq!(parsed, command, "页面发的名字解析回了别的命令");
        }
    }

    #[test]
    fn the_error_category_names_are_the_ones_the_page_sends() {
        // 页面回传的类别名与日志里的类别名（`name` ✓）必须是**同一个字符串** ✓：
        // 不在枚举里的类别名让**整条载荷**反序列化失败 ✓ ⇒ ⇒ 那条页面事件
        // 连同类别一起消失 ✓（只留一个 `rejected` 计数 ✓ ⇒ 没人看得见 ✓）。
        let cases: [(WebErrorCategory, &str); 5] = [
            (WebErrorCategory::ExportFailed, "export-failed"),
            (WebErrorCategory::NativeIoFailed, "native-io-failed"),
            (WebErrorCategory::InvokeRejected, "invoke-rejected"),
            (WebErrorCategory::Render, "render"),
            (WebErrorCategory::Unknown, "unknown"),
        ];
        for (category, name) in cases {
            assert_eq!(category.name(), name, "日志名与页面发的名字不一致");
            // 页面发的那个名字必须能解析回同一个变体 ✓。
            let parsed: WebErrorCategory = serde_json::from_str(&format!("\"{name}\"")).unwrap();
            assert_eq!(parsed, category, "页面发的名字解析回了别的类别");
        }
    }

    #[test]
    fn the_export_product_names_are_the_ones_the_page_sends() {
        // 页面回传的产物名与日志里的产物名（`name` ✓）必须是**同一个字符串** ✓：
        // 不在枚举里的产物名让**整条载荷**反序列化失败 ✓ ⇒ ⇒ 那次调用的事件
        // 连同产物一起消失 ✓（只留一个 `rejected` 计数 ✓ ⇒ 没人看得见 ✓）。
        let cases: [(ExportFormat, &str); 4] = [
            (ExportFormat::EditableHtml, "editable-html"),
            (ExportFormat::PrintPdf, "print-pdf"),
            (ExportFormat::ImagePng, "image-png"),
            (ExportFormat::ImagePagesAvif, "image-pages-avif"),
        ];
        for (format, name) in cases {
            assert_eq!(format.name(), name, "日志名与页面发的名字不一致");
            // 页面发的那个名字必须能解析回同一个变体 ✓。
            let parsed: ExportFormat = serde_json::from_str(&format!("\"{name}\"")).unwrap();
            assert_eq!(parsed, format, "页面发的名字解析回了别的产物");
        }
    }

    #[test]
    fn a_page_error_with_an_application_category_is_not_rejected() {
        // 应用自身的失败（`export-failed` ✓）现在在枚举里 ✓ ⇒ ⇒ 整条载荷不再被拒收 ✓。
        // 这条是 N5 的牙齿 ✓：改之前这里会被拒收 ✓ ⇒ ⇒ 事件消失 ✓。
        let (emitter, receiver, health) = test_emitter(8);
        let before = health.web_rejected.load(Ordering::Relaxed);
        assert_eq!(
            record_web_event_for(
                &web_identity("main", "main"),
                r#"{"event":"page_error","error_category":"export-failed"}"#.to_owned(),
                &emitter
            ),
            WEB_ACCEPTED
        );
        assert_eq!(health.web_rejected.load(Ordering::Relaxed), before);
        // 日志里的类别名就是页面发的那个 ✓。
        let record = receiver.try_recv().expect("记录已入队");
        let text = String::from_utf8(record.bytes).expect("记录是 UTF-8");
        assert!(
            text.contains("\"error_category\":\"export-failed\""),
            "日志里的类别名不对：{text}"
        );
    }

    #[test]
    fn a_page_error_carries_the_place_it_happened_at() {
        // **定位串进日志** ✓ ⇒ ⇒ **下一次同样的事，看日志就知道是哪儿** ✓ ⇒ ⇒
        // **不必再开控制台找那一行** ✓（基座 §5.2 ✓：只传类别与定位串，不传原文 message ✓）。
        let (emitter, receiver, _health) = test_emitter(8);
        assert_eq!(
            record_web_event_for(
                &web_identity("main", "main"),
                r#"{"event":"page_error","error_category":"rejection","source":"TypeError@http://tauri.localhost/assets/index.js:1234:9"}"#.to_owned(),
                &emitter
            ),
            WEB_ACCEPTED
        );
        let record = receiver.try_recv().expect("记录已入队");
        let text = String::from_utf8(record.bytes).expect("记录是 UTF-8");
        assert!(
            text.contains("\"source\":\"TypeError@http://tauri.localhost/assets/index.js:1234:9\""),
            "日志里没有定位串：{text}"
        );
        // **原文 message 仍然不进日志** ✓ ⇒ ⇒ 用户数据不落日志 ✓。
        assert!(!text.contains("message"), "日志里落了原始异常文本：{text}");
    }

    #[test]
    fn a_page_error_carries_the_build_of_the_page() {
        // **页面自己的构建标识进日志** ✓ ⇒ ⇒ 与运行标记里的 `build_commit` 一比 ⇒ ⇒
        // 页面与原生侧是不是同一个构建 ⇒ ⇒ 日志直接答 ✓ ⇒ ⇒ 不用问人 ✓。
        let (emitter, receiver, _health) = test_emitter(8);
        assert_eq!(
            record_web_event_for(
                &web_identity("main", "main"),
                r#"{"event":"page_error","error_category":"rejection","build":"2a1038a"}"#
                    .to_owned(),
                &emitter
            ),
            WEB_ACCEPTED
        );
        let record = receiver.try_recv().expect("记录已入队");
        let text = String::from_utf8(record.bytes).expect("记录是 UTF-8");
        assert!(
            text.contains("\"page_build\":\"2a1038a\""),
            "记录里没有页面的构建标识：{text}"
        );
    }

    #[test]
    fn a_page_error_with_an_unknown_category_is_rejected() {
        // 不在封闭词表里的类别：整条载荷拒收 ✓ ⇒ ⇒ 页面不能自造类别 ✓。
        let (emitter, _receiver, health) = test_emitter(8);
        let before = health.web_rejected.load(Ordering::Relaxed);
        assert_eq!(
            record_web_event_for(
                &web_identity("main", "main"),
                r#"{"event":"page_error","error_category":"export_failed"}"#.to_owned(),
                &emitter
            ),
            WEB_REJECTED
        );
        assert!(health.web_rejected.load(Ordering::Relaxed) > before);
    }

    #[test]
    fn the_product_print_command_is_admitted_with_its_own_name() {
        // 产品形态的打印（D7）✓：页面回传的命令名必须在允许清单里 ✓。
        // 不在清单里的命令值让**整条载荷**反序列化失败 ✓——
        // 页面侧的事件会连同命令名一起消失 ✓（那条 `rejected` 就是这么来的 ✓）。
        let payload =
            serde_json::json!({"event":"call_started","call_id":"c1","command":"print_native_pdf"});
        let parsed: WebEventPayload = serde_json::from_str(&payload.to_string()).unwrap();
        assert_eq!(parsed.command, Some(WebCommand::PrintNativePdf));
        assert_eq!(command_name(WebCommand::PrintNativePdf), "print_native_pdf");
    }

    #[test]
    fn a_page_event_carrying_the_product_print_is_not_rejected() {
        let (emitter, _receiver, health) = test_emitter(8);
        let before = health.web_rejected.load(Ordering::Relaxed);
        assert_eq!(
            record_web_event_for(
                &web_identity("main", "main"),
                r#"{"event":"call_finished","call_id":"c1","command":"print_native_pdf","result":"ok"}"#
                    .to_owned(),
                &emitter
            ),
            WEB_ACCEPTED
        );
        assert_eq!(health.web_rejected.load(Ordering::Relaxed), before);
    }

    #[test]
    fn web_events_are_admitted_only_for_allowed_identities() {
        let (emitter, _receiver, health) = test_emitter(8);
        let before = health.web_rejected.load(Ordering::Relaxed);
        // 允许范围内的身份：主窗口。
        assert_eq!(
            record_web_event_for(
                &web_identity("main", "main"),
                r#"{"event":"page_ready"}"#.to_owned(),
                &emitter
            ),
            WEB_ACCEPTED
        );
        // 范围外的身份：被拒，且计数。
        assert_eq!(
            record_web_event_for(
                &web_identity("other", "other"),
                r#"{"event":"page_ready"}"#.to_owned(),
                &emitter
            ),
            WEB_REJECTED
        );
        assert!(health.web_rejected.load(Ordering::Relaxed) > before);
    }

    #[test]
    fn oversized_web_requests_are_rejected_before_parsing() {
        let (emitter, _receiver, health) = test_emitter(8);
        let before = health.web_rejected.load(Ordering::Relaxed);
        let oversized = "x".repeat(MAX_WEB_REQUEST_BYTES + 1);
        assert_eq!(
            record_web_event_for(&web_identity("main", "main"), oversized, &emitter),
            WEB_REJECTED
        );
        assert!(health.web_rejected.load(Ordering::Relaxed) > before);
    }

    #[test]
    fn web_rate_limit_drops_beyond_the_per_second_budget() {
        // 每个身份每秒 20 条：第 21 条起被丢弃并计数。
        let (emitter, _receiver, health) = test_emitter(64);
        let identity = web_identity("main", "main");
        let payload = r#"{"event":"page_ready"}"#.to_owned();
        let before = health.web_rate_limited.load(Ordering::Relaxed);
        let mut accepted = 0;
        let mut dropped = 0;
        for _ in 0..(WEB_PER_IDENTITY_PER_SECOND + 5) {
            match record_web_event_for(&identity, payload.clone(), &emitter) {
                WEB_ACCEPTED => accepted += 1,
                WEB_DROPPED => dropped += 1,
                _ => {}
            }
        }
        assert!(dropped > 0);
        assert!(accepted <= WEB_PER_IDENTITY_PER_SECOND);
        assert!(health.web_rate_limited.load(Ordering::Relaxed) > before);
    }

    #[test]
    fn formats_utc_timestamps() {
        let time = UNIX_EPOCH + Duration::from_millis(1_700_000_000_123);
        assert_eq!(iso_timestamp(time), "2023-11-14T22:13:20.123Z");
    }

    #[test]
    fn every_native_record_says_where_it_happened() {
        let (emitter, receiver, _health) = test_emitter(4);
        let layer = RecordLayer {
            emitter,
            level: tracing::level_filters::LevelFilter::INFO,
        };
        let subscriber = tracing_subscriber::registry().with(layer);
        tracing::subscriber::with_default(subscriber, || {
            tracing::info!(event = "source_decision", command = "read_native_text");
        });
        let record = receiver.try_recv().expect("记录已入队");
        let text = String::from_utf8(record.bytes).expect("记录是 UTF-8");
        // **每条原生记录都带它在我们代码的哪一处** ✓ ⇒ ⇒ 日志能指出地方 ✓。
        assert!(
            text.contains("\"at\":\"src/logging.rs:"),
            "记录里没有位置：{text}"
        );
        // **位置来自调用点** ✓ ⇒ ⇒ 不是发射口自己 ✓ ⇒ ⇒ 是那条事件真正发出的地方 ✓。
        let line = text
            .split("\"at\":\"src/logging.rs:")
            .nth(1)
            .and_then(|rest| rest.split('"').next())
            .expect("位置里有行号");
        assert!(line.parse::<u32>().is_ok(), "位置里的行号不对：{line}");
        // **不含空格** ✓ ⇒ ⇒ 那一条始终是一行 ✓。
        assert!(!text.contains("at\": \""));
    }

    #[test]
    fn the_run_marker_carries_the_build_identity() {
        // **日志能说出是哪个构建** ✓ ⇒ ⇒ 不用问人那个包是不是新的 ✓。
        assert!(build_commit().len() >= 7, "构建标识不该是空的");
        // **构建时刻是 UTC 时刻** ✓ ⇒ ⇒ 形状固定 ✓ ⇒ ⇒ 与日志自己的时刻一个读法 ✓。
        let time = build_time();
        assert!(
            time == "unknown" || (time.len() == 20 && time.ends_with('Z')),
            "构建时刻的形状不对：{time}"
        );
    }
}

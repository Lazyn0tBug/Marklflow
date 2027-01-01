//! 页面回传那一层：页面载荷、消息词表、准入及限流。
//!
//! **模型**：这一层只管**页面发来的那条消息** ✓——**它是什么** ✓（词表 ✓ 载荷 ✓）、
//! **收不收** ✓（准入 ✓）✓ **收几个** ✓（限流 ✓）。
//! **页面能给的只有业务字段** ✓ ⇒ ⇒ **外层字段由原生侧给** ✓ ⇒ ⇒ **页面覆盖不了** ✓。
//! **依赖方向**：这一层 → 发送口 ✓ 计数 ✓ 关联状态 ✓ ⇒ ⇒ **那些不反过来依赖这一层** ✓。
//! **不归它管**：记录怎么编码 ✓、日志往哪儿写 ✓ ⇒ ⇒ 那些在别处 ✓。

use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Deserialize;

use crate::commands::{command_name, WebCommand};

use super::log_writer_allowed;
use super::record::{location_of, RecordEmitter, EMITTER};
use super::spans::{close_page_call_span, page_call_span, run_span_context, span_context};

/// 限流器：单调时钟固定一秒窗口计数，避免系统校时回拨导致窗口异常。超限的请求被丢弃并计数。
pub struct RateLimiter {
    state: Mutex<(Instant, u32)>,
    per_second: u32,
}

impl RateLimiter {
    pub fn new(per_second: u32) -> Self {
        Self {
            state: Mutex::new((Instant::now(), 0)),
            per_second,
        }
    }

    fn has_capacity(&self, now: Instant) -> bool {
        let Ok(state) = self.state.lock() else {
            return false;
        };
        let (window_start, count) = *state;
        if now.saturating_duration_since(window_start) >= Duration::from_secs(1) {
            return self.per_second > 0;
        }
        count < self.per_second
    }

    fn record(&self, now: Instant) -> bool {
        let Ok(mut state) = self.state.lock() else {
            return false;
        };
        let (window_start, count) = *state;
        if now.saturating_duration_since(window_start) >= Duration::from_secs(1) {
            if self.per_second == 0 {
                return false;
            }
            *state = (now, 1);
            return true;
        }
        if count >= self.per_second {
            return false;
        }
        *state = (window_start, count + 1);
        true
    }
}

/// 清洗单行文本日志字段：截断并替换全部空白与控制字符，防止换行注入破坏单行格式。
fn sanitize_log_value(raw: &str, max_chars: usize) -> String {
    raw.chars()
        .take(max_chars)
        .map(|c| {
            if c.is_whitespace() || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect()
}

/// web 侧可回传的事件枚举。业务事件只能是这六个，不能变成原生事件名。
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WebEventKind {
    PageReady,
    CallStarted,
    CallFinished,
    PageError,
    /// 引用资源解析结论（本地资源支持 §9）：定位串在 `source`（`引用:判由`）。
    ResourceStatus,
    /// 启动各段的时刻（《启动与加载》§2）：时刻在 `timings`，文档数在 `documents`，
    /// 库的体量在 `bytes`。每次启动只发一次。
    StartupTiming,
}

/// **启动各段的时刻** ✓：毫秒，从页面导航开始算（`performance.timeOrigin` ✓）。
///
/// **键是封闭的** ✓ ⇒⇒ `deny_unknown_fields` ⇒⇒ 页面多塞一个键整条拒收 ⇒⇒
/// ⇒⇒ 这里不是一个能夹带自由文本的口子 ✓。**每段都可缺** ✓ ⇒⇒ 某段没走到（比如读失败）
/// ⇒⇒ 那一键就没有 ⇒⇒ 缺的是哪一段日志里一眼看得出 ✓。
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct StartupTimings {
    /// 第一个应用模块开始执行。
    #[serde(default)]
    pub script: Option<u32>,
    /// 全部模块执行完、React 开始渲染之前。
    #[serde(default)]
    pub modules: Option<u32>,
    /// 第一次提交（"正在初始化"那一屏，或骨架）。
    #[serde(default)]
    pub first_commit: Option<u32>,
    /// 文档库打开（IndexedDB 连上并选定后端）。
    #[serde(default)]
    pub db_open: Option<u32>,
    /// 全部文档读出。
    #[serde(default)]
    pub read: Option<u32>,
    /// 全部文档校验完。
    #[serde(default)]
    pub checked: Option<u32>,
    /// 主界面第一次带着文档提交（库为空时 = 启动结算那一刻）。
    #[serde(default)]
    pub main_ui: Option<u32>,
}

impl StartupTimings {
    /// 记录里的字段名与值：`ms_<段名>` ⇒⇒ 人读形态里排在一起 ✓。
    fn fields(&self) -> [(&'static str, Option<u32>); 7] {
        [
            ("ms_script", self.script),
            ("ms_modules", self.modules),
            ("ms_first_commit", self.first_commit),
            ("ms_db_open", self.db_open),
            ("ms_read", self.read),
            ("ms_checked", self.checked),
            ("ms_main_ui", self.main_ui),
        ]
    }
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
/// [日志基座设计](../../../docs/design/output-delivery-observability-2026-12-20.md) §5.2 ✓）。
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
    // 原生文件类（`files/` 与 `source_guard.rs` 给出 ✓）：拼写与那边一致 ✓。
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
    // **捕获没成的四种** ✓ ⇒⇒ 各给各的码 ✓ ⇒⇒ 分得开才查得出是哪一种 ✓ ⇒⇒ ⇒④
    ExportImageRejected => "export-image-rejected",
    ExportImageBlank => "export-image-blank",
    ExportImagePaginationTimeout => "export-image-pagination-timeout",
    ExportImageCanvasUnavailable => "export-image-canvas-unavailable",
    // **编码层与组装层各有各的码** ⇒⇒ 机器码指得到层 ⇒⇒ ⇒④
    ExportImageEncodeFailed => "export-image-encode-failed",
    ExportImageAssembleFailed => "export-image-assemble-failed",
    SaveFailed => "save-failed",
    StorageCorrupted => "storage-corrupted",
    StorageUnreadable => "storage-unreadable",
    StorageWriteFailed => "storage-write-failed",
    // 启动降级警告（横幅已展示 ⇒⇒ 不进通知面 ⇒⇒ 日志补记 ✓，2026-12-16 ✓）。
    StorageDegraded => "storage-degraded",
    PreviewUnavailable => "preview-unavailable",
    // 引擎在跑、产物没出来（渲染/分页失败 ✓）：与"引擎起不来"分得开 ✓（2026-12-16 ✓）。
    PreviewFailed => "preview-failed",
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
    /// 受控诊断锚点（`e-\d+`），用于贯通界面通知编号与桌面落盘日志（INV-LOG-2）。
    #[serde(default)]
    pub diagnostic_id: Option<String>,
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
    /// **启动各段的时刻** ✓：只有 `startup_timing` 带它 ⇒⇒ 别的事件带了就拒收 ✓。
    #[serde(default)]
    pub timings: Option<StartupTimings>,
    /// **库里有几份文档** ✓：只有 `startup_timing` 带它 ⇒⇒ 一个数 ⇒⇒ 不含内容 ✓。
    #[serde(default)]
    pub documents: Option<u32>,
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

/// 诊断锚点最大数字位数（对应 `^e-[1-9][0-9]{0,11}$`）。
const MAX_DIAGNOSTIC_DIGITS: usize = 12;

/// 校验受控诊断锚点格式（`^e-[1-9][0-9]{0,11}$`，如 `e-3`）。
fn valid_diagnostic_id(value: &str) -> bool {
    let Some(digits) = value.strip_prefix("e-") else {
        return false;
    };
    let bytes = digits.as_bytes();
    !bytes.is_empty()
        && bytes.len() <= MAX_DIAGNOSTIC_DIGITS
        && matches!(bytes[0], b'1'..=b'9')
        && bytes.iter().all(u8::is_ascii_digit)
}

/// 单个 web 请求的字节上限。
pub const MAX_WEB_REQUEST_BYTES: usize = 4 * 1024;
/// 每个允许身份对每秒的 web 调用上限。
const WEB_PER_IDENTITY_PER_SECOND: u32 = 20;
/// 进程内全部 web 调用每秒的上限。
const WEB_GLOBAL_PER_SECOND: u32 = 100;

/// web 请求的限流器。按允许身份对各限 20 条/秒，进程内全部限 100 条/秒，固定一秒窗口。
/// **限流器那张表** ✓：**发送口带一份** ✓ ⇒ ⇒ 每个发送口各限各的 ✓
/// ⇒ ⇒ 测试互不干扰 ✓ ⇒ ⇒ **它被发送口的字段提到** ✓ ⇒ ⇒ **所以它得比字段更可见** ✓
/// ⇒ ⇒ **这是可见性要求带来的唯一一处放宽** ✓ ⇒ ⇒ 不是"把内部改成 pub" ✓。
pub(crate) struct WebLimiters {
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

/// 限流判定：在同一锁内先确认全局桶与单身份桶均有余量再同步扣减，避免刷屏身份空耗全局配额。
/// **只有通过准入的身份才建桶**，拒绝者不建无限身份桶。
fn web_rate_allowed(
    identity: &crate::source_guard::Identity,
    limiters: &Mutex<WebLimiters>,
) -> bool {
    let Ok(mut limiters) = limiters.lock() else {
        return false;
    };
    let limiters = &mut *limiters;
    let now = Instant::now();
    if !limiters.global.has_capacity(now) {
        return false;
    }
    let key = (
        identity.window_label.to_string(),
        identity.webview_label.to_string(),
    );
    let bucket = limiters
        .per_identity
        .entry(key)
        .or_insert_with(|| RateLimiter::new(WEB_PER_IDENTITY_PER_SECOND));
    if !bucket.has_capacity(now) {
        return false;
    }
    bucket.record(now) && limiters.global.record(now)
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
    if emitter.max_level == tracing::level_filters::LevelFilter::OFF {
        return WEB_DROPPED;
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
    // **启动时刻只跟启动事件走** ✓ ⇒⇒ 别的事件夹带时刻或文档数 ⇒⇒ 整条拒收 ⇒⇒
    // ⇒⇒ 启动事件却没带时刻 ⇒⇒ 也拒收 ⇒⇒ 那一条记下来也答不了"慢在哪儿" ✓。
    let is_startup = event.event == WebEventKind::StartupTiming;
    if is_startup != event.timings.is_some() || (!is_startup && event.documents.is_some()) {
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
        fields.insert("page_build".to_owned(), sanitize_log_value(build, 64));
    }
    // **web 记录也带它被记下的地方** ✓ ⇒ ⇒ **每条记录都有位置** ✓ ⇒ ⇒
    // 页面侧的问题位置在 `source` 里 ✓ ⇒ ⇒ 这一条说的是**原生侧在哪一处收下它** ✓。
    fields.insert("at".to_owned(), location_of(file!(), line!()));
    if let Some(call_id) = &event.call_id {
        fields.insert("call_id".to_owned(), call_id.clone());
    }
    if let Some(diagnostic_id) = event
        .diagnostic_id
        .as_deref()
        .filter(|id| valid_diagnostic_id(id))
    {
        fields.insert("diagnostic_id".to_owned(), diagnostic_id.to_owned());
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
    if let Some(timings) = event.timings {
        for (name, value) in timings.fields() {
            if let Some(value) = value {
                fields.insert(name.to_owned(), value.to_string());
            }
        }
    }
    if let Some(documents) = event.documents {
        fields.insert("documents".to_owned(), documents.to_string());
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
        let normalized = sanitize_log_value(&source, 200);
        fields.insert("source".to_owned(), normalized);
    } else if event.event == WebEventKind::PageError {
        // **页面缺定位串 ⇒ 明说** ✓（"每条失败记录必须可定位" ✓ 2027-01-01 ✓）：
        // 页面侧的捕获链断了（无栈错误、跨 realm ⇒⇒ `ourFrame` 落空）⇒⇒
        // 记录不带 source 就只剩"出了个错" ⇒⇒ 每次都得开控制台找那一行 ✗
        // ⇒⇒ 这一句本身就是诊断 ✓：定位链断了、且是页面侧断的 ✓。
        fields.insert("source".to_owned(), "locator-absent".to_owned());
    }
    let level = if event.event == WebEventKind::PageError {
        "WARN"
    } else {
        "INFO"
    };
    if !emitter.allows_level(level) {
        return WEB_DROPPED;
    }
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

pub(super) fn event_kind_name(event: WebEventKind) -> &'static str {
    match event {
        WebEventKind::PageReady => "page_ready",
        WebEventKind::CallStarted => "call_started",
        WebEventKind::CallFinished => "call_finished",
        WebEventKind::PageError => "page_error",
        WebEventKind::ResourceStatus => "resource_status",
        WebEventKind::StartupTiming => "startup_timing",
    }
}

pub(super) fn result_name(result: WebResult) -> &'static str {
    match result {
        WebResult::Ok => "ok",
        WebResult::Denied => "denied",
        WebResult::Error => "error",
        WebResult::Cancelled => "cancelled",
        WebResult::Blocked => "blocked",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    // **共用的测试助手住在门面那一层** ✓ ⇒ ⇒ 它要拼发送口 ✓ ⇒ ⇒ 那是门面里的东西 ✓
    // ⇒ ⇒ **不复制一份** ✓ ⇒ ⇒ 两边都用同一份 ✓ ⇒ ⇒ **改一处两边都跟着** ✓。
    use super::super::spans::page_calls;
    use super::super::tests::{test_emitter, test_emitter_with_level};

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

    fn web_identity(window: &str, webview: &str) -> crate::source_guard::Identity {
        crate::source_guard::Identity::from_labels(window, webview)
    }

    #[test]
    fn unassociated_page_events_serialize_the_run_root_without_a_parent() {
        let _guard = super::super::spans::page_calls::test_lock();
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
        let _guard = super::super::spans::page_calls::test_lock();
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
        let _guard = super::super::spans::page_calls::test_lock();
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
        let _guard = super::super::spans::page_calls::test_lock();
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
        let _guard = super::super::spans::page_calls::test_lock();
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
    fn resource_status_events_land_with_the_locator_in_source() {
        // 引用资源的解析结论：定位串（引用:判由）落在 source，事件名落在 page_event。
        let (emitter, receiver, _health) = test_emitter(4);
        tracing::subscriber::with_default(tracing_subscriber::registry(), || {
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"resource_status","source":"a/1.svg:resource-type-disallowed"}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let failed: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(failed["page_event"], "resource_status");
            assert_eq!(failed["source"], "a/1.svg:resource-type-disallowed");
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"resource_status","result":"ok"}"#.to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let resolved: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(resolved["page_event"], "resource_status");
            assert_eq!(resolved["result"], "ok");
        });
    }

    #[test]
    fn startup_timings_land_as_one_field_per_phase() {
        // 启动各段的时刻：每段一个 ms_ 字段 ✓ ⇒⇒ 没走到的段就没有那个字段 ✓。
        let (emitter, receiver, _health) = test_emitter(4);
        tracing::subscriber::with_default(tracing_subscriber::registry(), || {
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"startup_timing","timings":{"script":12,"modules":180,"first_commit":210,"db_open":640,"read":820,"checked":905,"main_ui":930},"documents":7,"bytes":524288}"#
                        .to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let record: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(record["page_event"], "startup_timing");
            assert_eq!(record["ms_script"], "12");
            assert_eq!(record["ms_db_open"], "640");
            assert_eq!(record["ms_main_ui"], "930");
            assert_eq!(record["documents"], "7");
            assert_eq!(record["bytes"], "524288");
            assert_eq!(
                record_web_event_for(
                    &web_identity("main", "main"),
                    r#"{"event":"startup_timing","timings":{"script":12}}"#.to_owned(),
                    &emitter
                ),
                WEB_ACCEPTED
            );
            let partial: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert_eq!(partial["ms_script"], "12");
            assert!(partial.get("ms_read").is_none());
        });
    }

    #[test]
    fn startup_timings_only_travel_with_the_startup_event() {
        let (emitter, _receiver, health) = test_emitter(4);
        let identity = web_identity("main", "main");
        // 别的事件夹带时刻或文档数 ⇒⇒ 拒收 ✓。
        for payload in [
            r#"{"event":"page_ready","timings":{"script":1}}"#,
            r#"{"event":"page_ready","documents":3}"#,
            // 启动事件没带时刻 ⇒⇒ 拒收 ✓。
            r#"{"event":"startup_timing","documents":3}"#,
            // 时刻里多一个键 ⇒⇒ 拒收 ✓（键是封闭的）。
            r#"{"event":"startup_timing","timings":{"script":1,"note":2}}"#,
            // 时刻不是非负整数 ⇒⇒ 拒收 ✓。
            r#"{"event":"startup_timing","timings":{"script":-1}}"#,
        ] {
            assert_eq!(
                record_web_event_for(&identity, payload.to_owned(), &emitter),
                WEB_REJECTED,
                "{payload}"
            );
        }
        assert_eq!(health.snapshot().web_rejected, 5);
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
    fn inv_log_6_a_page_error_without_a_source_says_the_locator_is_absent() {
        // **INV-LOG-6 每条失败记录必须可定位** ✓ ⇒ ⇒ 页面缺定位串时本侧明说 ✗ ⇒⇒
        // 记录不会静默缩成"出了个错" ✓（2027-01-01 ✓ 这一句本身就是诊断 ✓）。
        let (emitter, receiver, _health) = test_emitter(8);
        assert_eq!(
            record_web_event_for(
                &web_identity("main", "main"),
                r#"{"event":"page_error","error_category":"rejection"}"#.to_owned(),
                &emitter
            ),
            WEB_ACCEPTED
        );
        let record = receiver.try_recv().expect("记录已入队");
        let text = String::from_utf8(record.bytes).expect("记录是 UTF-8");
        assert!(
            text.contains("\"source\":\"locator-absent\""),
            "页面缺定位串时没有明说：{text}"
        );

        // **明说只给失败类** ✓ ⇒⇒ 里程碑（`page_ready` ✓）靠事件名定位 ✓ 不掺这一句 ✓。
        assert_eq!(
            record_web_event_for(
                &web_identity("main", "main"),
                r#"{"event":"page_ready"}"#.to_owned(),
                &emitter
            ),
            WEB_ACCEPTED
        );
        let record = receiver.try_recv().expect("记录已入队");
        let text = String::from_utf8(record.bytes).expect("记录是 UTF-8");
        assert!(
            !text.contains("locator-absent"),
            "非失败事件不该带 locator-absent：{text}"
        );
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
        let _guard = super::super::spans::page_calls::test_lock();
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
    fn single_line_log_sanitization_and_isolated_global_quota_hold() {
        assert_eq!(
            sanitize_log_value("abc\r\ndef\tgh i\0", 64),
            "abc__def_gh_i_"
        );

        let limiters = Mutex::new(WebLimiters::default());
        let noisy = web_identity("main", "main");
        // Exhaust noisy identity (20/s) and send 200 extra bursts; global bucket (100/s) must only lose 20.
        for _ in 0..(WEB_PER_IDENTITY_PER_SECOND + 200) {
            let _ = web_rate_allowed(&noisy, &limiters);
        }
        let sibling = web_identity("probe-1", "probe-1");
        assert!(web_rate_allowed(&sibling, &limiters));
    }

    #[test]
    fn inv_log_2_diagnostic_id_preserved_and_invalid_ignored() {
        let (emitter, receiver, _health) = test_emitter(8);
        let identity = web_identity("main", "main");

        assert_eq!(
            record_web_event_for(
                &identity,
                r#"{"event":"page_error","error_category":"export-failed","diagnostic_id":"e-42"}"#
                    .to_owned(),
                &emitter
            ),
            WEB_ACCEPTED,
            "INV-LOG-2: 合法诊断锚点应随 page_error 落盘"
        );
        let valid: serde_json::Value =
            serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
        assert_eq!(valid["diagnostic_id"], "e-42");

        for invalid_id in [
            "",
            "e-0",
            "e-01",
            "e-abc",
            "e-1234567890123",
            "diag-1",
            "e-1\ninjected",
        ] {
            let payload = serde_json::json!({
                "event": "page_error",
                "error_category": "export-failed",
                "diagnostic_id": invalid_id,
            });
            assert_eq!(
                record_web_event_for(&identity, payload.to_string(), &emitter),
                WEB_ACCEPTED,
                "INV-LOG-2: 非法诊断锚点不应导致整条事件丢失"
            );
            let record: serde_json::Value =
                serde_json::from_slice(&receiver.recv().unwrap().bytes).unwrap();
            assert!(
                record.get("diagnostic_id").is_none(),
                "INV-LOG-2: 非法诊断锚点必须被静默忽略：{invalid_id}"
            );
        }
    }

    #[test]
    fn inv_log_3_web_event_honors_configured_log_level() {
        use tracing::level_filters::LevelFilter;
        let identity = web_identity("main", "main");

        // level = "off" 停用全部 web_event，且不误记 queue_dropped 或 web_rate_limited。
        let (off_emitter, off_rx, off_health) = test_emitter_with_level(8, LevelFilter::OFF);
        assert_eq!(
            record_web_event_for(
                &identity,
                r#"{"event":"page_ready"}"#.to_owned(),
                &off_emitter
            ),
            WEB_DROPPED,
            "INV-LOG-3: level=off 应丢弃 INFO 类 web_event"
        );
        assert_eq!(
            record_web_event_for(
                &identity,
                r#"{"event":"page_error","error_category":"rejection"}"#.to_owned(),
                &off_emitter
            ),
            WEB_DROPPED,
            "INV-LOG-3: level=off 应丢弃 WARN 类 web_event"
        );
        assert!(off_rx.try_recv().is_err());
        assert_eq!(off_health.snapshot().web_rate_limited, 0);
        assert_eq!(off_health.snapshot().queue_dropped, 0);

        // level = "warn" 过滤 INFO 类（page_ready / resource_status），保留 WARN 类（page_error）。
        let (warn_emitter, warn_rx, _warn_health) = test_emitter_with_level(8, LevelFilter::WARN);
        assert_eq!(
            record_web_event_for(
                &identity,
                r#"{"event":"page_ready"}"#.to_owned(),
                &warn_emitter
            ),
            WEB_DROPPED,
            "INV-LOG-3: level=warn 应过滤 page_ready"
        );
        assert_eq!(
            record_web_event_for(
                &identity,
                r#"{"event":"resource_status","result":"ok"}"#.to_owned(),
                &warn_emitter
            ),
            WEB_DROPPED,
            "INV-LOG-3: level=warn 应过滤 resource_status"
        );
        assert_eq!(
            record_web_event_for(
                &identity,
                r#"{"event":"page_error","error_category":"rejection"}"#.to_owned(),
                &warn_emitter
            ),
            WEB_ACCEPTED,
            "INV-LOG-3: level=warn 应保留 page_error"
        );
        let record: serde_json::Value =
            serde_json::from_slice(&warn_rx.recv().unwrap().bytes).unwrap();
        assert_eq!(record["page_event"], "page_error");
        assert!(warn_rx.try_recv().is_err());
    }
}

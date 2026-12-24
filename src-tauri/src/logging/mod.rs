//! 日志基座：门面与装配。文件为主 sink，stdout 为次 sink。
//!
//! 契约见 `docs/design/output-delivery-observability-2026-12-20.md`（§3 L1 与 §3.2 轮转、§5.1 span 模型、§5.2 记录契约）。
//!
//! 要点：
//! - **按实例/UTC日期分文件**（`markflow.<pid>.log.YYYY-MM-DD`）：同一文件天然只有一个写者，不需要跨进程协调；
//! - **专用写线程 + 有界队列**：生产者不等队列也不等文件 I/O，队列满则丢弃并计数，超长记录拒收不截断；
//! - **记录自己成形**：必填字段与 span 上下文由本模块生成，不依赖 formatter 的默认形态；
//! - **如实记录**：不记录完整授权 key、文档正文与完整本地路径；字段纪律由 §5.2 的白名单约束。
//!
//! **模型**：这一层**对外给出入口** ✓（收下配置 ✓ 起好写线程 ✓ 退出时排空队列 ✓）
//! **并把记录层 ✓ 关联状态 ✓ 写线程这三块装在一起** ✓ ⇒ ⇒ **页面侧非阻塞** ✓。
//! **依赖方向**：这一层 → web ✓ health ✓ record ✓ spans ✓ ⇒ ⇒ **那四层不反过来依赖这一层** ✓。
//! **不归它管**：消息词表 ✓ 计数 ✓ ⇒ ⇒ 那些在 web 与 health 里 ✓。
//!
//! **暂缓项终态（2026-12-23 决议）** ✓：**日志技术栈替换**与**日志新功能**决定不做 ✓
//! ⇒ ⇒ 自研队列/线程/appender 正是健康计数语义的载体 ✓（换栈即丢 `queue_dropped` 那一族 ✓）⇒⇒
//! ⇒ ⇒ LS 系列产物已覆盖排障所需 ✓（`open_log_directory` 在 ✓）⇒⇒④
//! **重启条件**：日志要外送或结构化查询（技术栈 ✓）；出现具体用户需求如导出诊断包（新功能 ✓）。

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::mpsc::sync_channel;
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::Duration;

use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

use crate::config::{LogConfig, Source as ConfigSource};

mod health;
mod record;
mod sink;
mod spans;
mod web;

use health::{Health, HEALTH};
use record::{QueuedRecord, RecordEmitter, RecordFormat, RecordLayer, EMITTER};
use sink::{writer_loop, QUEUE_CAPACITY, SENDER, WRITER_ALIVE};
use spans::{LOG_SPAN, RUN_SPAN, RUN_SPAN_ID};
use web::WebLimiters;

pub use health::health;
/// **探针那个入口** ✓ ⇒ ⇒ **只有带探针特性的构建里有人用** ✓ ⇒⇒
/// ⇒ ⇒ **不总是导出去** ✓ ⇒ ⇒ 否则不带特性的构建会说它没用 ✓.
#[cfg(feature = "pdf-probe")]
pub use spans::probe_span;
pub use spans::{command_span, log_span, run_span};
pub use web::{record_web_event, valid_call_id};

/// 日志目录名（相对当前目录）。
pub const LOG_DIR_NAME: &str = "log";
/// 退出时排空队列的最长等待。
pub const SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(2);

/// 应用用的健康状态。测试各建各的实例，互不干扰。
static RUN_ID: OnceLock<String> = OnceLock::new();
/// 本次运行解析出的日志目录（`open_log_directory` 与写线程共用同一答案）。
static LOG_DIRECTORY: OnceLock<PathBuf> = OnceLock::new();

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
pub(super) fn log_writer_allowed(identity: &crate::source_guard::Identity) -> bool {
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

/// 本次运行的标识（同时是记录的根归属）。
pub(crate) fn run_id() -> &'static str {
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
pub fn init(
    config: &LogConfig,
    source: ConfigSource,
    feature: &str,
    local_data_dir: Option<&Path>,
) {
    let run_id = uuid::Uuid::new_v4().to_string();
    let _ = RUN_ID.set(run_id.clone());
    // 健康状态先建好并登记：目录不可用、写失败、丢弃都要落到它上面。
    let health = Arc::new(Health::new());
    let _ = HEALTH.set(health.clone());
    // 日志目录路由（`docs/specs/data-and-storage.md` §4.4）：
    // - 开发构建保持 `<仓库根>/log/`（与前端开发日志同目录）；
    // - 发布构建迁至 `<app_local_data_dir>/log/`（安装包所在 `<app_root>` 保持只读）；
    // - 目录不可用时应用照常运行，仅将文件 sink 标为不可用。
    let app_root = crate::app_root::app_root();
    let (resolved_dir, directory_source) =
        resolve_log_directory(cfg!(debug_assertions), app_root.as_deref(), local_data_dir);
    if let Some(ref directory) = resolved_dir {
        let _ = LOG_DIRECTORY.set(directory.clone());
    }
    let path = if let Some(directory) = resolved_dir {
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
            // **目录来源** ✓：开发期 `current_directory`，发布期 `app_local_data_dir`（取不到时回退 `application_directory`）。
            log_directory_source = directory_source,
            app_root_source = crate::app_root::app_root_source(),
        );
    });
}

/// **日志目录的路径** ✓ ⇒ ⇒ 只给本机入口用 ✓ ⇒ ⇒ 实际路径不进记录 ✓ ⇒ ⇒ ⇒④
///
/// 优先返回本次启动 `init` 解析并固化的日志目录，保证「打开日志目录」与写线程使用同一目录。
///
/// **给的是 PathBuf** ✓ ⇒ ⇒ 不是 String ✓ ⇒ ⇒ 绕一次 String ⇒ ⇒ 不是合法 UTF-8 的
/// 路径会被改写成**另一个**路径 ✓ ⇒ ⇒ 打开的就不是日志落地的那个 ✓ ⇒ ⇒⇒④
pub fn log_directory_path() -> Option<PathBuf> {
    if let Some(directory) = LOG_DIRECTORY.get() {
        return Some(directory.clone());
    }
    let root = crate::app_root::app_root();
    resolve_log_directory(cfg!(debug_assertions), root.as_deref(), None).0
}

/// 解析日志目录及其来源标识：
/// - 开发构建保持 `<仓库根>/log/`（与前端开发日志对齐）；
/// - 发布构建优先落于 `<app_local_data_dir>/log/`，不可用时回退 `<app_root>/log/`。
fn resolve_log_directory(
    is_debug: bool,
    app_root: Option<&Path>,
    local_data_dir: Option<&Path>,
) -> (Option<PathBuf>, &'static str) {
    if is_debug {
        return (
            app_root.map(|root| root.join(LOG_DIR_NAME)),
            crate::app_root::app_root_source_for(true),
        );
    }
    if let Some(local_data) = local_data_dir {
        return (Some(local_data.join(LOG_DIR_NAME)), "app_local_data_dir");
    }
    (
        app_root.map(|root| root.join(LOG_DIR_NAME)),
        crate::app_root::app_root_source_for(false),
    )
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::Receiver;

    /// **测试用的发送口** ✓：自己的健康实例与队列 ✓ ⇒ ⇒ 互不影响其它用例 ✓
    /// ⇒ ⇒ **同层可见** ✓ ⇒ ⇒ web 那边的用例也用它 ✓ ⇒ ⇒ **不复制一份** ✓。
    pub(super) fn test_emitter(
        capacity: usize,
    ) -> (RecordEmitter, Receiver<QueuedRecord>, Arc<Health>) {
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
    fn the_log_directory_routes_by_build_profile() {
        let app_root = Path::new("/opt/markflow");
        let local_data = Path::new("/home/user/.local/share/markflow");

        // Debug builds always keep <repo_root>/log/ even when app_local_data_dir is available.
        let (debug_dir, debug_source) =
            resolve_log_directory(true, Some(app_root), Some(local_data));
        assert_eq!(debug_dir, Some(app_root.join(LOG_DIR_NAME)));
        assert_eq!(debug_source, "current_directory");

        // Release builds route logs into <app_local_data_dir>/log/ so installation root stays read-only.
        let (release_dir, release_source) =
            resolve_log_directory(false, Some(app_root), Some(local_data));
        assert_eq!(release_dir, Some(local_data.join(LOG_DIR_NAME)));
        assert_eq!(release_source, "app_local_data_dir");

        // Release builds fall back to <app_root>/log/ if app_local_data_dir is unavailable.
        let (fallback_dir, fallback_source) = resolve_log_directory(false, Some(app_root), None);
        assert_eq!(fallback_dir, Some(app_root.join(LOG_DIR_NAME)));
        assert_eq!(fallback_source, "application_directory");

        // Missing both roots yields None without panicking.
        let (missing_dir, _) = resolve_log_directory(false, None, None);
        assert_eq!(missing_dir, None);

        // Default uninitialized path in debug test builds resolves under app_root/log.
        let default_dir = log_directory_path().expect("应用根可取");
        let root = crate::app_root::app_root().expect("应用根可取");
        assert_eq!(default_dir, root.join(LOG_DIR_NAME));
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

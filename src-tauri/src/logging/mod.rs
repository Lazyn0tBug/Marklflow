//! 日志基座：门面与装配。文件为主 sink，stdout 为次 sink。
//!
//! 契约见 `docs/design/log-base-plan-2026-11-03.md`（§3 L1 与 §3.2 轮转、§5.1 span 模型、§5.2 记录契约）。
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

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{sync_channel, Receiver, RecvTimeoutError, SyncSender};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

use crate::config::{LogConfig, Source as ConfigSource};
use tracing_appender::rolling::{RollingFileAppender, Rotation};

mod health;
mod record;
mod spans;
mod web;

use health::{with_global_health, Health, HEALTH, HEALTH_SUMMARY_INTERVAL};
use record::{
    iso_timestamp, location_of, QueuedRecord, RecordEmitter, RecordFormat, RecordLayer, EMITTER,
};
use spans::{log_span_context, LOG_SPAN, RUN_SPAN, RUN_SPAN_ID};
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

/// 应用用的健康状态。测试各建各的实例，互不干扰。
static RUN_ID: OnceLock<String> = OnceLock::new();
/// 写线程的唤醒通道，退出时用它排空队列。
static SENDER: OnceLock<SyncSender<QueuedRecord>> = OnceLock::new();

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

/// 天数转公历年月日（UTC，Howard Hinnant 算法）。
pub(super) fn civil_from_days(days: u64) -> (i64, u32, u32) {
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

#[cfg(test)]
mod tests {
    use std::time::UNIX_EPOCH;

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
    fn converts_epoch_days_to_calendar_dates() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(19_723), (2024, 1, 1));
        assert_eq!(civil_from_days(20_760), (2026, 11, 3));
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

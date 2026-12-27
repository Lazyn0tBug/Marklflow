//! 写下去的那一半：队列、写线程、stdout、轮转与保留机制。
//!
//! **模型**：这一层**只管记录落到哪儿、怎么落** ✓——**同一个队列 ✓ 同一个写线程 ✓**
//! **文件为主 ✓ stdout 为次 ✓** ⇒ ⇒ **生产者不等队列也不等文件 I/O** ✓ ⇒ ⇒ **页面侧非阻塞** ✓。
//! **按天分文件 ✓ 按天清理 ✓** ⇒ ⇒ **不引入新目录 ✓ 不恢复数量/总量上限 ✓** ⇒ ⇒ **不重造轮转器** ✓。
//! **依赖方向**：这一层 → 记录的类型 ✓ 计数 ✓ 关联状态 ✓ ⇒ ⇒ **不反过来** ✓。
//! **不归它管**：记录怎么成形 ✓ ⇒ ⇒ 那些在 record 里 ✓。

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, SyncSender};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant, SystemTime};

use tracing_appender::rolling::{RollingFileAppender, Rotation};

use super::health::{Health, HEALTH_SUMMARY_INTERVAL};
use super::record::{iso_timestamp, location_of, QueuedRecord, RecordFormat, MAX_RECORD_BYTES};
use super::spans::log_span_context;

/// 有界队列容量。满则丢弃新记录并计数。
pub(super) const QUEUE_CAPACITY: usize = 1024;

/// 写线程的轮询间隔，同时也是"至少每秒刷新"的下界。
const WRITER_TICK: Duration = Duration::from_millis(500);

/// 写线程的唤醒通道，退出时用它排空队列。
pub(super) static SENDER: OnceLock<SyncSender<QueuedRecord>> = OnceLock::new();

/// 写线程的独立停止信号：即使队列已满导致唤醒空记录被丢弃，写线程也能立即感知退出并排空积压。
pub(super) static STOP_SIGNAL: OnceLock<Arc<AtomicBool>> = OnceLock::new();

/// 写线程存活标记。
pub(super) static WRITER_ALIVE: AtomicBool = AtomicBool::new(false);

/// 写线程：追加、轮转、同步到 stdout、健康摘要。
///
/// 文件不可用时线程继续消费记录；是否镜像 stdout 仍仅由配置决定。
pub(super) fn writer_loop(
    receiver: Receiver<QueuedRecord>,
    stop: Arc<AtomicBool>,
    directory: Option<PathBuf>,
    format: RecordFormat,
    health: Arc<Health>,
    stdout_enabled: bool,
    retention_days: u64,
) {
    WRITER_ALIVE.store(true, Ordering::Release);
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
        if stop.load(Ordering::Acquire) {
            break;
        }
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
            write_health_summary(&mut file, &format, &health, stdout_enabled, "periodic");
            last_summary = Instant::now();
        }
    }
    while let Ok(record) = receiver.try_recv() {
        if !record.bytes.is_empty() {
            append_record(&mut file, &record, &health, stdout_enabled);
        }
    }
    write_health_summary(&mut file, &format, &health, stdout_enabled, "shutdown");
    if let Some(file) = file.as_mut() {
        let _ = file.flush();
    }
    drop(file);
    WRITER_ALIVE.store(false, Ordering::Release);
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
    write_stdout(&record.bytes, stdout_enabled, health);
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
/// 有丢弃、拒收或写入错误时，校验器据此不宣称日志完整；退出阶段始终输出唯一一条 `observed_by = "shutdown"`。
fn write_health_summary(
    file: &mut Option<RollingFileAppender>,
    format: &RecordFormat,
    health: &Health,
    stdout_enabled: bool,
    observed_by: &str,
) {
    let snapshot = health.snapshot();
    let degraded = snapshot.web_rejected > 0
        || snapshot.web_rate_limited > 0
        || snapshot.queue_dropped > 0
        || snapshot.record_too_long > 0
        || snapshot.write_failures > 0
        || snapshot.rotate_failures > 0
        || snapshot.delete_failures > 0
        || snapshot.file_unavailable
        || snapshot.stdout_failed;
    if observed_by != "shutdown" && !degraded {
        return;
    }
    let mut fields = BTreeMap::new();
    // This summary bypasses RecordLayer, so supply its required native fields.
    fields.insert("origin".to_owned(), "rust".to_owned());
    fields.insert("at".to_owned(), location_of(file!(), line!()));
    fields.insert("observed_by".to_owned(), observed_by.to_owned());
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
    let level = if degraded { "WARN" } else { "INFO" };
    // 健康摘要直写文件，不经队列（否则会递归产生日志）。
    let line = format.format(level, "log_health", &fields, log_span_context());
    let record = QueuedRecord {
        bytes: line.into_bytes(),
        urgent: true,
    };
    append_record(file, &record, health, stdout_enabled);
}

/// stdout 是尽力镜像：失败只停用 stdout，不拖累文件 sink。
fn write_stdout(record: &[u8], enabled: bool, health: &Health) {
    mirror_stdout(record, enabled, &health.stdout_failed, &mut io::stdout());
}

fn mirror_stdout(record: &[u8], enabled: bool, failed: &AtomicBool, writer: &mut impl Write) {
    if enabled && !failed.load(Ordering::Relaxed) && writer.write_all(record).is_err() {
        failed.store(true, Ordering::Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::sync_channel;
    use std::time::UNIX_EPOCH;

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
            Arc::new(AtomicBool::new(false)),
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
    fn stop_signal_drains_full_queue_and_emits_single_shutdown_health() {
        let dir = tempfile::tempdir().unwrap();
        let health = Arc::new(Health::new());
        let format = RecordFormat {
            json: true,
            run_id: "shutdown-drain".to_owned(),
        };
        let (sender, receiver) = sync_channel(2);
        for event_name in ["first", "second"] {
            let bytes = format
                .format(
                    "INFO",
                    event_name,
                    &BTreeMap::from([("origin".to_owned(), "rust".to_owned())]),
                    None,
                )
                .into_bytes();
            sender
                .send(QueuedRecord {
                    bytes,
                    urgent: false,
                })
                .unwrap();
        }
        // 队列已满且不发送空唤醒记录：仅凭独立 stop 信号即可排空退出并输出唯一 shutdown 摘要。
        let stop = Arc::new(AtomicBool::new(true));
        writer_loop(
            receiver,
            stop,
            Some(dir.path().to_owned()),
            format,
            health,
            false,
            14,
        );
        drop(sender);
        let mut records = Vec::new();
        for entry in fs::read_dir(dir.path()).unwrap().flatten() {
            if daily_log_date(&entry.file_name().to_string_lossy()).is_none() {
                continue;
            }
            for line in fs::read_to_string(entry.path()).unwrap().lines() {
                records.push(serde_json::from_str::<serde_json::Value>(line).unwrap());
            }
        }
        let events: Vec<&str> = records
            .iter()
            .map(|value| value["event"].as_str().unwrap())
            .collect();
        assert_eq!(events, ["first", "second", "log_health"]);
        let health_record = records.last().unwrap();
        assert_eq!(health_record["observed_by"], "shutdown");
        assert_eq!(health_record["level"], "INFO");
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
}

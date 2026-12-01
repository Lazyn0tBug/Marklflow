//! 共享计数与快照：健康状态。
//!
//! **模型**：这一层**只放计数** ✓——**丢了几条** ✓、**拒了几条** ✓、**写了错几次** ✓ ✓
//! ⇒ ⇒ **每条失败各有各的码** ✓ ⇒ ⇒ **不混算** ✓ ⇒ ⇒ **四种丢弃/拒收按原因分开** ✓。
//! **依赖方向**：这一层不依赖谁 ✓ ⇒ ⇒ **谁要用就问它要一份** ✓ ⇒ ⇒ **不重复累加** ✓。
//! **不归它管**：为什么丢 ✓ 为什么拒 ✓ ⇒ ⇒ 那些在各自那一层 ✓。

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

/// 健康摘要的输出间隔（限频，避免每次丢弃都递归产生日志）。
pub(super) const HEALTH_SUMMARY_INTERVAL: Duration = Duration::from_secs(30);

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

pub(super) static HEALTH: OnceLock<Arc<Health>> = OnceLock::new();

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

    pub(super) fn snapshot(&self) -> HealthSnapshot {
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

/// 对全局健康状态做一次操作。未初始化时无操作（应用尚未启动日志基座）。
pub(super) fn with_global_health(action: impl FnOnce(&Health)) {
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

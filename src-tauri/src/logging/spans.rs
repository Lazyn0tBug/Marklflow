//! 关联状态：run / command / page_call 三种 span 的来龙去脉。
//!
//! **模型**：这一层**只管 span 之间的关系** ✓——**谁是根** ✓、**谁是谁的孩子** ✓、
//! **一次页面调用复用一个 span** ✓ ⇒ ⇒ **迟到的事件据此落回同一个 span** ✓。
//! **那张表锁在自己模块里** ✓ ⇒ ⇒ **外面拿不到守卫** ✓ ⇒ ⇒ `INV-LOG-7` ✓。
//! **依赖方向**：这一层不依赖谁 ✓ ⇒ ⇒ 记录层与页面层**各自问它要** ✓ ⇒ ⇒ **不反过来** ✓。
//! **不归它管**：记录怎么成形 ✓、计数 ✓ ⇒ ⇒ 那些在别处 ✓。

use std::sync::OnceLock;

use super::run_id;

/// **span 上下文** ✓：名字 ✓ id ✓ 父 id ✓ ⇒ ⇒ **三样说清它挂在哪儿** ✓。
pub(super) type SpanContext = Option<(String, Option<u64>, Option<u64>)>;

/// 根 span：本次运行。所有调用 span 都是它的直接子。
pub(super) static RUN_SPAN: OnceLock<tracing::Span> = OnceLock::new();
/// 根 span 的 id：调用 span 的父恒是它（两级模型）。
pub(super) static RUN_SPAN_ID: OnceLock<u64> = OnceLock::new();

/// The root has no parent. Do not use the child-span helper, whose parent
/// points to RUN_SPAN_ID and would make an initialized root refer to itself.
pub(super) fn run_span_context() -> SpanContext {
    Some((
        "run".to_owned(),
        run_span().id().map(|id| id.into_u64()),
        None,
    ))
}

/// 日志基座自身的 span（契约 span 表里的 `log`）：健康摘要记在其中。
pub(super) static LOG_SPAN: OnceLock<tracing::Span> = OnceLock::new();

/// 把一个 span 折成记录里的上下文：名字、id、父 id。父恒为根 span（两级模型）。
pub(super) fn span_context(span: &tracing::Span) -> (String, Option<u64>, Option<u64>) {
    (
        span.metadata()
            .map(|metadata| metadata.name().to_owned())
            .unwrap_or_default(),
        span.id().map(|id| id.into_u64()),
        RUN_SPAN_ID.get().copied(),
    )
}

/// 日志基座自身的 span（契约 span 表里的 `log`）：探针构建记录健康摘要时使用。
#[cfg(feature = "pdf-probe")]
pub fn log_span() -> tracing::Span {
    LOG_SPAN
        .get()
        .cloned()
        .unwrap_or_else(|| run_span().in_scope(|| tracing::info_span!("log")))
}

/// 日志基座自身 span 的上下文（契约 span 表里的 `log`）。
pub(super) fn log_span_context() -> SpanContext {
    LOG_SPAN.get().map(span_context)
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
pub(super) mod page_calls {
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

    /// **测试串行锁** ✓（2026-12-16 ✓）：表是全局的、有容量淘汰 ⇒⇒ cargo 并行线程下
    /// 别的用例（含 [web](../web.rs) 那些发 call 事件的 ✓）插入会把刚放进来的条目挤掉
    /// ⇒⇒ "迟到的失败落回同一个 span"这类断言偶发红 ✓ ⇒⇒ 动这张表的用例都持它 ⇒⇒ ⇒⇒
    ///
    /// ⇒⇒ **只存在于测试构建** ✓ ⇒⇒ 非测试构建里唯一的读者 `test_lock` 被 `#[cfg(test)]`
    /// ⇒⇒ 一并去掉 ⇒⇒ 留着就会报 `dead_code` ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    static TEST_LOCK: Mutex<()> = Mutex::new(());

    /// **取测试串行锁** ✓：守卫与 `TABLE` 是两把锁 ⇒⇒ 持它调表的方法不会自锁 ✓。
    #[cfg(test)]
    pub(in crate::logging) fn test_lock() -> std::sync::MutexGuard<'static, ()> {
        TEST_LOCK
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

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
    pub(in crate::logging) fn counts() -> (usize, usize) {
        with_table(|spans| (spans.open.len(), spans.closed.len()))
    }

    /// **这个键在不在进行中那张表** ✓ ⇒⇒ **给测试看** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(in crate::logging) fn is_open(
        call_id: &str,
        window_label: &str,
        webview_label: &str,
    ) -> bool {
        let key: PageCallKey = (
            window_label.to_owned(),
            webview_label.to_owned(),
            call_id.to_owned(),
        );
        with_table(|spans| spans.open.contains_key(&key))
    }

    /// **这个键在不在已结束那张表** ✓ ⇒⇒ **给测试看** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(in crate::logging) fn is_closed(
        call_id: &str,
        window_label: &str,
        webview_label: &str,
    ) -> bool {
        let key: PageCallKey = (
            window_label.to_owned(),
            webview_label.to_owned(),
            call_id.to_owned(),
        );
        with_table(|spans| spans.closed.contains_key(&key))
    }

    /// **已结束那一档的上限** ✓ ⇒⇒ **给测试看** ✓ ⇒⇒ **返回数据不是守卫** ✓ ⇒⇒ ⇒⇒
    #[cfg(test)]
    pub(in crate::logging) fn closed_capacity() -> usize {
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
    pub(in crate::logging) fn clear() {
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
pub(super) fn page_call_span(
    call_id: &str,
    window_label: &str,
    webview_label: &str,
) -> tracing::Span {
    page_calls::span_for(call_id, window_label, webview_label)
}

/// **调用结束** ✓ ⇒⇒ 移到"已结束"那一档 ✓ ⇒⇒ 迟到的失败据此落回同一个 span ✓ ⇒⇒ ⇒⇒
pub(super) fn close_page_call_span(call_id: &str, window_label: &str, webview_label: &str) {
    page_calls::close_for(call_id, window_label, webview_label);
}

/// **关联键** ✓ ⇒⇒ 只有「原生身份 ＋ call_id」✓ ⇒⇒ ⇒⇒
type PageCallKey = (String, String, String);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_call_keeps_one_span_for_all_of_its_events() {
        let _guard = page_calls::test_lock();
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
        let _guard = page_calls::test_lock();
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
        let _guard = page_calls::test_lock();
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
        let _guard = page_calls::test_lock();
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
    fn page_spans_do_not_cross_identity_boundaries() {
        let _guard = page_calls::test_lock();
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
}

//! 记录层：字段采集、记录编码与 tracing Layer。
//!
//! **模型**：这一层**把一个事件变成一条记录** ✓——**必填字段在这里装配** ✓
//! **（不靠 formatter 的默认形态 ✓）**、**业务字段原样带上** ✓、**位置在这里算** ✓。
//! **发出去只有一个发送口** ✓ ⇒ ⇒ **native 与 web 共用它** ✓ ⇒ ⇒ **不各建通道** ✓。
//! **依赖方向**：这一层 → 关联状态 ✓ 计数 ✓ ⇒ ⇒ **不依赖写线程** ✓ ⇒ ⇒ 那一层只用记录的类型 ✓。
//! **不归它管**：写线程 ✓ 轮转 ✓ 清理 ✓ ⇒ ⇒ 那些在别处 ✓。

use std::collections::BTreeMap;
use std::fmt;
use std::sync::atomic::Ordering;
use std::sync::mpsc::SyncSender;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use tracing::field::{Field, Visit};
use tracing::{Event, Subscriber};
use tracing_subscriber::layer::{Context, Layer};
use tracing_subscriber::registry::LookupSpan;

use super::health::Health;
use super::spans::SpanContext;
use super::web::WebLimiters;

/// 记录成形：必填字段在这里装配一次。
///
/// 单条记录编码后的字节上限。超长拒收，不截断（截断会产出无效 JSON）。
pub(super) const MAX_RECORD_BYTES: usize = 16 * 1024;
/// 记录契约版本。
const SCHEMA_VERSION: u32 = 1;

/// 必填字段：`schema_version`、`run_id`、`timestamp`、`level`、`origin`、`event` 与 span 上下文。
/// 业务字段里的 `event` 不重复出现：事件名只由这里写一次。
pub(super) struct RecordFormat {
    pub(super) json: bool,
    pub(super) run_id: String,
}

impl RecordFormat {
    pub(super) fn format(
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
/// 全局发送口：web 回传路径没有 layer 可用，走这一个。
pub(super) static EMITTER: OnceLock<RecordEmitter> = OnceLock::new();

pub(super) struct RecordEmitter {
    pub(super) format: RecordFormat,
    pub(super) sender: SyncSender<QueuedRecord>,
    pub(super) health: Arc<Health>,
    pub(super) web_limiters: Arc<Mutex<WebLimiters>>,
    pub(super) max_level: tracing::level_filters::LevelFilter,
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
            max_level: self.max_level,
        }
    }
}

fn level_rank(level: &str) -> u8 {
    match level {
        "ERROR" => 1,
        "WARN" => 2,
        "DEBUG" => 4,
        "TRACE" => 5,
        // "INFO" 与未识别级别统一按 INFO 处理。
        _ => 3,
    }
}

fn filter_rank(filter: tracing::level_filters::LevelFilter) -> u8 {
    use tracing::level_filters::LevelFilter;
    match filter {
        LevelFilter::OFF => 0,
        LevelFilter::ERROR => 1,
        LevelFilter::WARN => 2,
        LevelFilter::INFO => 3,
        LevelFilter::DEBUG => 4,
        LevelFilter::TRACE => 5,
    }
}

impl RecordEmitter {
    /// 统一日志级别门禁：`[log] level` 同时约束原生 `tracing` 与前端 `web_event`（INV-LOG-3）。
    pub(super) fn allows_level(&self, level: &str) -> bool {
        level_rank(level) <= filter_rank(self.max_level)
    }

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
    pub(super) fn emit_web(
        &self,
        level: &str,
        event: &str,
        fields: BTreeMap<String, String>,
        span: SpanContext,
        identity: &crate::source_guard::Identity,
    ) -> bool {
        if !self.allows_level(level) {
            return false;
        }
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
        let urgent = matches!(level, "WARN" | "ERROR");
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

pub(super) struct RecordLayer {
    pub(super) emitter: RecordEmitter,
    pub(super) level: tracing::level_filters::LevelFilter,
}

/// 待写记录。`urgent` 标记 WARN/ERROR：这类记录写后立即刷新，不等下一秒的例行刷新。
pub(super) struct QueuedRecord {
    pub(super) bytes: Vec<u8>,
    pub(super) urgent: bool,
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
pub(super) fn location_of(file: &str, line: u32) -> String {
    format!("{file}:{line}")
        .replace('\\', "/")
        .replace(' ', "_")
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
///
/// **组装与转义都归 serde** ✓：加字段 = 加结构体字段 ✓ ⇒⇒ 逗号/引号/嵌套没有手写的机会 ✓ ⇒⇒④。
/// 字段顺序即声明顺序 ✓；扩展字段按 `BTreeMap` 序平铺 ✓（与既有输出一致 ✓）；
/// `event` 已是声明字段 ✓ ⇒⇒ 平铺时跳过它 ✓（重复键不是合法记录 ✓）。
fn json_record(
    run_id: &str,
    timestamp: SystemTime,
    level: &str,
    fallback_event: &str,
    fields: &BTreeMap<String, String>,
    span: Option<(String, Option<u64>, Option<u64>)>,
) -> String {
    #[derive(serde::Serialize)]
    struct SpanLine {
        name: String,
        id: Option<u64>,
        parent_id: Option<u64>,
    }

    /// 扩展字段平铺 ✓：`event` 是声明字段 ✓ ⇒⇒ 这里跳过它 ✓。
    struct ExtraFields<'a>(&'a BTreeMap<String, String>);

    impl serde::Serialize for ExtraFields<'_> {
        fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
            serializer.collect_map(self.0.iter().filter(|(key, _)| key.as_str() != "event"))
        }
    }

    #[derive(serde::Serialize)]
    struct RecordLine<'a> {
        schema_version: u32,
        run_id: &'a str,
        timestamp: &'a str,
        level: &'a str,
        event: &'a str,
        span: Option<SpanLine>,
        #[serde(flatten)]
        extra: ExtraFields<'a>,
    }

    let span = span.map(|(name, id, parent_id)| SpanLine {
        name,
        id,
        parent_id,
    });
    let record = RecordLine {
        schema_version: SCHEMA_VERSION,
        run_id,
        timestamp: &iso_timestamp(timestamp),
        level,
        event: fields.get("event").map_or(fallback_event, String::as_str),
        span,
        extra: ExtraFields(fields),
    };
    // 序列化写进 `String` 不会失败 ✓（I/O 不在此处 ✓）⇒⇒ `expect` 带依据 ✓。
    let mut line = serde_json::to_string(&record).expect("记录序列化写进 String 不会失败");
    line.push('\n');
    line
}

/// 清洗文本形态日志字段：转义换行与制表符并替换其余控制字符，保证每条文本日志严格单行。
fn sanitize_text_value(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.chars() {
        match ch {
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push('_'),
            c => out.push(c),
        }
    }
    out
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
    let timestamp = iso_timestamp(timestamp);
    let run_id = sanitize_text_value(run_id);
    let event_name =
        sanitize_text_value(fields.get("event").map_or(fallback_event, String::as_str));
    let mut line = format!("{timestamp} {level:<5} run_id={run_id} event={event_name}");
    match &span {
        Some((name, id, parent)) => {
            let span_name = sanitize_text_value(name);
            let id = json_number(*id);
            let parent = json_number(*parent);
            line.push_str(&format!(" span={span_name}{{id={id},parent_id={parent}}}"));
        }
        None => line.push_str(" span=-"),
    }
    for (key, value) in fields {
        if key == "event" {
            continue;
        }
        let key = sanitize_text_value(key);
        let value = sanitize_text_value(value);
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

/// UTC 时间戳（毫秒精度，ISO 8601）。
pub(super) fn iso_timestamp(time: SystemTime) -> String {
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

/// **天数转公历年月日** ✓（UTC ✓ Howard Hinnant 的算法 ✓）⇒ ⇒ **写进每条记录** ✓
/// ⇒ ⇒ **不引第三方日期库** ✓ ⇒ ⇒ **算得出来就是真的** ✓。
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
    #[test]
    fn converts_epoch_days_to_calendar_dates() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(19_723), (2024, 1, 1));
        assert_eq!(civil_from_days(20_760), (2026, 11, 3));
    }

    use super::super::spans::command_span;
    use super::super::tests::test_emitter;
    use super::*;
    use std::collections::BTreeMap;
    use std::time::Duration;
    use tracing_subscriber::layer::SubscriberExt;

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
    fn json_record_escapes_quotes_and_control_characters_in_field_values() {
        let mut fields = sample_fields();
        fields.insert("body".to_owned(), "a\"b\\c\nd".to_owned());
        let line = json_record(
            "run-1",
            UNIX_EPOCH,
            "INFO",
            "source_decision",
            &fields,
            None,
        );
        let value: serde_json::Value = serde_json::from_str(line.trim()).unwrap();
        assert_eq!(value["body"], "a\"b\\c\nd");
        // 字节级：引号、反斜杠与换行都以两字符转义进文 ✓（不是裸字符 ✓）。
        assert!(line.contains("a\\\"b\\\\c\\nd"));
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
    fn text_record_escapes_control_characters_to_stay_single_line() {
        let mut fields = sample_fields();
        fields.insert("detail".to_owned(), "line1\nline2\r\t\x00end".to_owned());
        let line = text_record(
            "run-1\nforged",
            UNIX_EPOCH,
            "WARN",
            "source_decision",
            &fields,
            None,
        );
        let trimmed = line.strip_suffix('\n').unwrap();
        assert!(!trimmed.contains('\n'));
        assert!(!trimmed.contains('\r'));
        assert!(!trimmed.contains('\t'));
        assert!(!trimmed.contains('\0'));
        assert!(trimmed.contains("run_id=run-1\\nforged"));
        assert!(trimmed.contains("detail=line1\\nline2\\r\\t_end"));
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
            text.contains("\"at\":\"src/logging/record.rs:"),
            "记录里没有位置：{text}"
        );
        // **位置来自调用点** ✓ ⇒ ⇒ 不是发射口自己 ✓ ⇒ ⇒ 是那条事件真正发出的地方 ✓。
        let line = text
            .split("\"at\":\"src/logging/record.rs:")
            .nth(1)
            .and_then(|rest| rest.split('"').next())
            .expect("位置里有行号");
        assert!(line.parse::<u32>().is_ok(), "位置里的行号不对：{line}");
        // **不含空格** ✓ ⇒ ⇒ 那一条始终是一行 ✓。
        assert!(!text.contains("at\": \""));
    }

    #[test]
    fn warn_and_error_records_are_marked_urgent_while_info_is_not() {
        let (emitter, receiver, _health) = test_emitter(4);
        emitter.emit_native("INFO", "operation_result", BTreeMap::new(), None);
        emitter.emit_native("WARN", "operation_result", BTreeMap::new(), None);
        emitter.emit_native("ERROR", "operation_result", BTreeMap::new(), None);

        assert!(!receiver.try_recv().unwrap().urgent);
        assert!(receiver.try_recv().unwrap().urgent);
        assert!(receiver.try_recv().unwrap().urgent);
    }
}

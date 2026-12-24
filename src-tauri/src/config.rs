//! 运行期配置：基线 `<应用根>\conf\markflow.toml` + 可选用户覆写 `<app_local_data_dir>\markflow.toml`。
//!
//! ## 配置是唯一的输入面 ✓
//!
//! 环境变量已全部移除 ✓ —— 环境是**隐式**的 ✓：它跨进程继承 ✓、不由代码掌控 ✓、
//! 单测会因为它而红 ✓（交付宿主上就红过一次 ✓：`cargo test` 继承了上一轮的
//! `MARKFLOW_PROBE_PRODUCT_PRINT=1` ✓，一条本该固定的断言当场失配 ✓）。
//! **配置是显式的** ✓：它在一个文件里 ✓、能被读进来看 ✓、能被单测直接构造 ✓。
//!
//! ## 两层位置与职责 ✓（`docs/specs/data-and-storage.md` §4.4）
//!
//! - **基线层（只读）**：**应用根下的 `conf\markflow.toml`** ✓（不是仓库根 ✓ ——
//!   编译期的仓库路径在别的机器上不存在 ✓）。
//!   **发布构建的应用根 = 应用自己所在的目录** ✓ ⇒⇒ Windows 上从开始菜单启动时
//!   cwd 不是应用目录 ✓ ⇒⇒ 那条路靠不住 ✓ ⇒⇒ 开发构建的应用根 = 当前目录 ✓ ⇒⇒⇒④
//! - **用户覆写层（可选、手写）**：**`<app_local_data_dir>\markflow.toml`** ✓。
//!   存在时按表级字段覆写基线，程序绝不自动回写该文件（避免破坏人工注释与格式）。
//! - 开发期当前目录恒为仓库根 ✓，故基线文件就在 `<仓库>\conf\markflow.toml` ✓，
//!   **随仓库管理** ✓（改用例就是改文件 ✓，改动看得见 ✓）。
//! - 发布时仓库里那份**改名成 `markflow.toml.example`** ✓（见 runtime-config 文档 ✓）：
//!   发布出去的是**形状** ✓，不是某台机器上的取值 ✓。
//!
//! ## 缺失与损坏 ✓
//!
//! 两层各自独立校验：文件缺失或解析失败均不阻断启动；任一层损坏时保留另一有效层，
//! 两层均无有效配置时走默认值。最终来源记入日志 `config_source` ✓。
//!
//! ## 相对路径 ✓
//!
//! 配置里的相对路径按**应用根**解析 ✓ —— 与配置本身同一个根 ✓，
//! 不引入第二个"相对谁"的答案 ✓。

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::Deserialize;

/// 配置目录名（相对应用根）。
pub const CONFIG_DIR_NAME: &str = "conf";

/// 配置文件名。
pub const CONFIG_FILE_NAME: &str = "markflow.toml";

/// 日志配置。
///
/// 级别与形态使用字符串，stdout 使用布尔开关。
/// **原有字符串字段** ✓：级别与形态的**有效值**由日志基座映射 ✓，
/// 配置这一层不做解释 ✓ —— 解释是一处职责 ✓，散在两处就会分叉 ✓。
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct LogConfig {
    /// 级别：error／warn／info／debug／trace／off；空串或别的值按构建形态取默认。
    pub level: String,
    /// 形态：json／text；别的值按 text 走。
    pub format: String,
    /// 开发排障显式开启终端镜像。
    pub stdout: bool,
    /// 页面等待单次日志接收的上限（毫秒，10..=2000）。
    pub call_timeout_ms: u64,
    /// 已结束运行日志的保留天数，1..=365；默认14。
    pub retention_days: i64,
}

impl Default for LogConfig {
    fn default() -> Self {
        Self {
            level: String::new(),
            format: "text".to_owned(),
            stdout: false,
            call_timeout_ms: 200,
            retention_days: 14,
        }
    }
}

/// 探针配置（开发期夹具的形状，不进产品路径）。
///
/// **两个超时是护栏，不是需求** ✓：没有任何要求给"读页面报告"定过界 ✓。
/// 探针得有个结论 ✓，不能永远等下去 ✓ —— 没有读数就是"页面没就位" ✓，
/// 那条超时本身就是那条证据 ✓。
///
/// 报告读取的**总数上限**要容得下人的时间 ✓：探针自己请了人来选目标 ✓，
/// 所以它比就绪护栏宽得多 ✓。产品形态那一步本身**没有上限** ✓
///（人有取消动作 ✓），上限只存在于探针这一层 ✓。
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct ProbeConfig {
    /// 受控样本归档原件（相对路径按应用根解析）。
    pub sample: String,
    /// 静默 PDF 的输出目标（相对路径按应用根解析）。
    pub pdf_output: String,
    /// 是否让探针页做一次产品形态的打印。
    pub product_print: bool,
    /// 页面就绪的护栏（秒）。
    pub page_ready_timeout_seconds: u64,
    /// 读报告的总数上限（秒）。
    pub report_timeout_seconds: u64,
}

impl Default for ProbeConfig {
    fn default() -> Self {
        Self {
            sample: "tests/fixtures/pdf-probe/frozen-sample.html".to_owned(),
            pdf_output: "tests/fixtures/pdf-probe/probe-pdf-output.pdf".to_owned(),
            product_print: false,
            page_ready_timeout_seconds: 60,
            report_timeout_seconds: 600,
        }
    }
}

/// 导出的根：浏览器打印对话框 ✓。
pub const EXPORT_ROOT_WEB: &str = "web";
/// 导出的根：Windows 的静默路径 ✓。
pub const EXPORT_ROOT_NATIVE: &str = "native";

/// 导出配置：走哪个根。
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct ExportConfig {
    /// 导出的根：`web`（浏览器打印对话框 ✓）或 `native`（Windows 的静默路径 ✓）。
    pub root: String,
}

impl Default for ExportConfig {
    fn default() -> Self {
        Self {
            root: EXPORT_ROOT_WEB.to_owned(),
        }
    }
}

impl ExportConfig {
    /// 有效的根：**只认两个固定取值** ✓，别的按 `web` 走 ✓（默认 ✓）。
    ///
    /// **这不是"回落"** ✓ —— 回落是"平台没有原生根却悄悄改走 Web" ✓；
    /// 这里是把**写错的配置值**拉回默认 ✓。
    /// 平台没有原生根而配置选了 native ✓ ⇒ **不改走 Web** ✓（前端要明说 ✓ ✓）。
    pub fn effective_root(&self) -> &'static str {
        match self.root.trim() {
            EXPORT_ROOT_NATIVE => EXPORT_ROOT_NATIVE,
            _ => EXPORT_ROOT_WEB,
        }
    }
}

/// 资源配置：读取的第一次加工在哪一侧（[本地资源支持](../../docs/design/workbench-and-document-2026-12-20.md) §8.1 ✓）。
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct ResourceConfig {
    /// 原生同遍产出的事实是否随载荷携带 ✓：`false` ⇒ 只交字节 ⇒⇒ 引擎按 web 计算路自算（两侧等价 ✓）。
    pub native_facts: bool,
}

impl Default for ResourceConfig {
    fn default() -> Self {
        Self { native_facts: true }
    }
}

/// 外框样式：应用自己的 ✓（角色色 ＋ 浅灰边框 ✓）。
pub const WINDOW_STYLE_APP: &str = "app";
/// 外框样式：Windows 惯例 ✓（透明底 ✓、关闭键悬停变红 ✓、不画应用边框 ✓）。
pub const WINDOW_STYLE_WINDOWS: &str = "windows";

/// 窗口配置：外框长什么样 ✓。
///
/// **这一段只说"哪种样式"** ✓ ⇒⇒ 怎么画由页面那一侧决定 ✓ ⇒⇒
/// ⇒⇒ 原生这侧不解释样式 ✓ —— 解释是一处职责 ✓（同 [`ExportConfig::effective_root`] 的口径 ✓）。
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct WindowConfig {
    /// 外框样式：`app` 或 `windows`；别的按 `app` 走 ✓。
    pub style: String,
}

impl Default for WindowConfig {
    fn default() -> Self {
        Self {
            style: WINDOW_STYLE_APP.to_owned(),
        }
    }
}

impl WindowConfig {
    /// 有效的样式：**只认两个固定取值** ✓，别的按 `app` 走 ✓（默认 ✓）。
    ///
    /// **写错了不是回落** ✓ —— 回落是"平台没有这个能力却悄悄换一套" ✓；
    /// 这里是把**写错的配置值**拉回默认 ✓（同 [`ExportConfig::effective_root`] ✓）。
    pub fn effective_style(&self) -> &'static str {
        match self.style.trim() {
            WINDOW_STYLE_WINDOWS => WINDOW_STYLE_WINDOWS,
            _ => WINDOW_STYLE_APP,
        }
    }
}

/// 本机图形工具配置（`[diagrams]` 段，默认关闭且显式配置绝对路径 ✓）。
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct DiagramsConfig {
    /// 显式总开关；为 `false` 时原生命令直接拒绝，零进程探测开销 ✓。
    pub enabled: bool,
    /// 可选本机 PlantUML 可执行文件绝对路径（需真实存在且为常规文件）。
    pub plantuml_bin: String,
    /// 可选本机 Graphviz `dot` 可执行文件绝对路径（需真实存在且为常规文件）。
    pub graphviz_bin: String,
    /// 单次渲染进程超时上限（毫秒，范围 `1000..=30000`；默认 `10000`）。
    pub timeout_ms: u64,
}

impl Default for DiagramsConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            plantuml_bin: String::new(),
            graphviz_bin: String::new(),
            timeout_ms: 10_000,
        }
    }
}

impl DiagramsConfig {
    /// 是否显式启用并配置了本机 PlantUML 可执行文件路径。
    pub fn has_plantuml(&self) -> bool {
        self.enabled && !self.plantuml_bin.trim().is_empty()
    }

    /// 是否显式启用并配置了本机 Graphviz 可执行文件路径。
    pub fn has_graphviz(&self) -> bool {
        self.enabled && !self.graphviz_bin.trim().is_empty()
    }
}

/// 整份配置。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Config {
    /// 日志配置。
    pub log: LogConfig,
    /// 探针配置。
    pub probe: ProbeConfig,
    /// 导出配置。
    pub export: ExportConfig,
    /// 资源配置。
    pub resources: ResourceConfig,
    /// 窗口配置。
    pub window: WindowConfig,
    /// 本机图形工具配置。
    pub diagrams: DiagramsConfig,
}

impl Config {
    /// 把不合理的取值拉回默认值 ✓。
    ///
    /// **给的不是正整数就按默认值走** ✓ —— 这条规矩原来属于环境变量 ✓
    /// （给的不是正整数就按默认值 ✓），配置继承它 ✓：改输入的通道换了 ✓，
    /// 输入的**约束**不该跟着换 ✓。
    pub fn normalize(&mut self) {
        if !(10..=2000).contains(&self.log.call_timeout_ms) {
            self.log.call_timeout_ms = LogConfig::default().call_timeout_ms;
        }
        if !(1..=365).contains(&self.log.retention_days) {
            self.log.retention_days = LogConfig::default().retention_days;
        }
        let defaults = ProbeConfig::default();
        if self.probe.page_ready_timeout_seconds == 0 {
            self.probe.page_ready_timeout_seconds = defaults.page_ready_timeout_seconds;
        }
        if self.probe.report_timeout_seconds == 0 {
            self.probe.report_timeout_seconds = defaults.report_timeout_seconds;
        }
        if self.probe.sample.trim().is_empty() {
            self.probe.sample = defaults.sample;
        }
        if self.probe.pdf_output.trim().is_empty() {
            self.probe.pdf_output = defaults.pdf_output;
        }
        if !(1_000..=30_000).contains(&self.diagrams.timeout_ms) {
            self.diagrams.timeout_ms = DiagramsConfig::default().timeout_ms;
        }
    }
}

/// 配置的来源：**证据的一部分** ✓。
///
/// 「配置没生效」与「配置生效了但值不对」是两回事 ✓，
/// 而日志里若只有配置的值、没有来源 ✓，就分不开 ✓ —— 所以来源也要记 ✓。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    /// 仅读到基线配置（`<app_root>/conf/markflow.toml`）并解析成功。
    File,
    /// 基线与用户覆写（`<app_local_data_dir>/markflow.toml`）均解析成功并完成字段级合并。
    FileWithUserOverride,
    /// 基线缺失，仅用户覆写解析成功。
    UserOverride,
    /// 基线解析成功，但用户覆写损坏（已忽略损坏覆写，保留基线生效）。
    FileWithInvalidUserOverride,
    /// 基线损坏，但用户覆写解析成功（已忽略损坏基线，使用默认值 + 用户覆写）。
    InvalidBaseWithUserOverride,
    /// 两层配置文件均不存在（全部默认值）。
    Missing,
    /// 存在的配置文件均无法解析（全部默认值）。
    Invalid,
}

impl Source {
    /// 记进日志的稳定值。
    pub fn as_str(self) -> &'static str {
        match self {
            Source::File => "file",
            Source::FileWithUserOverride => "file+user_override",
            Source::UserOverride => "user_override",
            Source::FileWithInvalidUserOverride => "file+user_override_invalid",
            Source::InvalidBaseWithUserOverride => "base_invalid+user_override",
            Source::Missing => "missing",
            Source::Invalid => "invalid",
        }
    }
}

/// 基线配置文件的位置：`<应用根>\conf\markflow.toml`。
pub fn config_path(root: &Path) -> PathBuf {
    root.join(CONFIG_DIR_NAME).join(CONFIG_FILE_NAME)
}

/// 可选用户级配置覆写文件的位置：`<app_local_data_dir>\markflow.toml`。
pub fn user_config_path(local_data_dir: &Path) -> PathBuf {
    local_data_dir.join(CONFIG_FILE_NAME)
}

/// 解析一份配置文本。
///
/// **纯函数** ✓：输入文本，输出配置或错误 ✓ —— 不碰文件 ✓、不碰环境 ✓。
/// 未知字段按 serde 的默认忽略 ✓；缺字段走各自的默认值 ✓。
pub fn parse(text: &str) -> Result<Config, toml::de::Error> {
    let mut config: Config = toml::from_str(text)?;
    config.normalize();
    Ok(config)
}

fn parse_layer(text: &str) -> Result<toml::Table, toml::de::Error> {
    let _ = parse(text)?;
    toml::from_str(text)
}

fn merge_tables(base: &mut toml::Table, overlay: toml::Table) {
    for (key, value) in overlay {
        match (base.get_mut(&key), value) {
            (Some(toml::Value::Table(base_sub)), toml::Value::Table(overlay_sub)) => {
                merge_tables(base_sub, overlay_sub);
            }
            (_, next) => {
                base.insert(key, next);
            }
        }
    }
}

fn materialize_table(table: toml::Table) -> Result<Config, toml::de::Error> {
    let mut config: Config = toml::Value::Table(table).try_into()?;
    config.normalize();
    Ok(config)
}

fn finish_load(table: toml::Table, source: Source) -> (Config, Source) {
    let Ok(config) = materialize_table(table) else {
        return (Config::default(), Source::Invalid);
    };
    (config, source)
}

enum LayerLoad {
    Missing,
    Valid(toml::Table),
    Invalid,
}

fn load_layer(path: &Path) -> LayerLoad {
    let text = match std::fs::read_to_string(path) {
        Ok(content) => content,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return LayerLoad::Missing,
        Err(_) => return LayerLoad::Invalid,
    };
    parse_layer(&text).map_or(LayerLoad::Invalid, LayerLoad::Valid)
}

/// 读应用根下的基线配置，并可选加载 `<app_local_data_dir>/markflow.toml` 做表级字段覆写。
///
/// 返回配置与来源 ✓：缺失与损坏均不阻断启动，但来源各不相同 ✓，
/// 调用方据此在日志里留痕 ✓。
pub fn load(root: &Path, user_dir: Option<&Path>) -> (Config, Source) {
    let base = load_layer(&config_path(root));
    let overlay = user_dir.map_or(LayerLoad::Missing, |dir| load_layer(&user_config_path(dir)));
    match (base, overlay) {
        (LayerLoad::Valid(mut base_table), LayerLoad::Valid(overlay_table)) => {
            merge_tables(&mut base_table, overlay_table);
            finish_load(base_table, Source::FileWithUserOverride)
        }
        (LayerLoad::Valid(base_table), LayerLoad::Missing) => {
            finish_load(base_table, Source::File)
        }
        (LayerLoad::Valid(base_table), LayerLoad::Invalid) => {
            finish_load(base_table, Source::FileWithInvalidUserOverride)
        }
        (LayerLoad::Missing, LayerLoad::Valid(overlay_table)) => {
            finish_load(overlay_table, Source::UserOverride)
        }
        (LayerLoad::Invalid, LayerLoad::Valid(overlay_table)) => {
            finish_load(overlay_table, Source::InvalidBaseWithUserOverride)
        }
        (LayerLoad::Missing, LayerLoad::Missing) => (Config::default(), Source::Missing),
        (LayerLoad::Missing, LayerLoad::Invalid)
        | (LayerLoad::Invalid, LayerLoad::Missing)
        | (LayerLoad::Invalid, LayerLoad::Invalid) => (Config::default(), Source::Invalid),
    }
}

/// 本次运行的配置 ✓（启动时读一次 ✓，之后只读 ✓）。
static CONFIG: OnceLock<Config> = OnceLock::new();

/// 记下本次运行的配置 ✓。
pub fn set_config(config: Config) {
    let _ = CONFIG.set(config);
}

/// 本次运行的配置 ✓；没记过就用默认值 ✓（单元测试里直接调它 ✓）。
pub fn config() -> &'static Config {
    CONFIG.get_or_init(Config::default)
}

/// 相对路径按应用根解析。
///
/// 绝对路径原样用 ✓；相对路径挂在应用根下 ✓。
///
/// **只有探针用得到** ✓（受控样本与打印目标 ✓）——
/// 默认构建里没人调 ✓，故此处按形状标 `expect(dead_code)` ✓。
/// **用 `expect` 不用 `allow`** ✓：理由一旦不成立 ⇒ ⇒ 它自己报未兑现 ✓。
///
/// **条件里只有两维** ✓：使用者（探针特性 ✓）与测试 ✓ ⇒ ⇒
/// 「无探针特性 + 非测试构建」这一一种形状里它才是死的 ✓ ⇒ ⇒
/// 少写一维 ⇒ ⇒ 在别的形状里未兑现 ⇒ ⇒ 构建失败 ✓（本轮踩过两次 ✓）。
///
/// **平台不是一维** ✓：Windows 的打印路径**不**用它 ✓（它自己按绝对路径走 ✓）
/// ⇒ ⇒ 把平台写进条件 ⇒ ⇒ 恰好在 Windows 上把「死的」那一维关掉 ✓
/// ⇒ ⇒ Windows 默认构建里它就是死的却没人放过 ⇒ ⇒ 构建失败 ✓（本轮踩过一次 ✓）。
#[cfg_attr(
    not(any(test, feature = "pdf-probe")),
    expect(dead_code, reason = "只有探针构建用得到")
)]
pub fn resolve(root: &Path, value: &str) -> PathBuf {
    let path = Path::new(value);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        root.join(path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_empty_file_yields_the_defaults() {
        let config = parse("").expect("空文件应解析成功");
        assert_eq!(config.log.level, "");
        assert_eq!(config.log.format, "text");
        assert!(!config.log.stdout);
        assert!(!config.probe.product_print);
        assert_eq!(config.probe.page_ready_timeout_seconds, 60);
        assert_eq!(config.probe.report_timeout_seconds, 600);
    }

    #[test]
    fn the_file_overrides_only_the_fields_it_names() {
        let config = parse(
            r#"
            [log]
            level = "debug"
            format = "json"

            [probe]
            product_print = true
            report_timeout_seconds = 5
            "#,
        )
        .expect("应解析成功");
        assert_eq!(config.log.level, "debug");
        assert_eq!(config.log.format, "json");
        assert!(config.probe.product_print);
        assert_eq!(config.probe.report_timeout_seconds, 5);
        // 没写的字段仍走默认值。
        assert_eq!(config.probe.page_ready_timeout_seconds, 60);
        assert_eq!(config.probe.sample, ProbeConfig::default().sample);
    }

    #[test]
    fn retention_days_default_and_bounds_preserve_other_valid_settings() {
        assert_eq!(parse("").unwrap().log.retention_days, 14);
        for days in [1, 14, 365] {
            assert_eq!(
                parse(&format!("[log]\nretention_days = {days}"))
                    .unwrap()
                    .log
                    .retention_days,
                days
            );
        }
        for days in [-1, 0, 366] {
            let config = parse(&format!("[log]\nretention_days = {days}\nstdout = true")).unwrap();
            assert_eq!(config.log.retention_days, 14);
            assert!(config.log.stdout);
        }
        for value in ["1.5", "\"14\"", "true"] {
            assert!(parse(&format!("[log]\nretention_days = {value}")).is_err());
        }
    }

    #[test]
    fn log_call_timeout_is_bounded_and_defaults_to_200_ms() {
        assert_eq!(parse("").unwrap().log.call_timeout_ms, 200);
        for value in [10, 200, 2000] {
            assert_eq!(
                parse(&format!("[log]\ncall_timeout_ms = {value}"))
                    .unwrap()
                    .log
                    .call_timeout_ms,
                value
            );
        }
        for value in [0, 9, 2001] {
            assert_eq!(
                parse(&format!("[log]\ncall_timeout_ms = {value}"))
                    .unwrap()
                    .log
                    .call_timeout_ms,
                200
            );
        }
        assert!(parse("[log]\ncall_timeout_ms = -1").is_err());
    }

    #[test]
    fn stdout_requires_an_explicit_boolean() {
        assert!(!parse("").unwrap().log.stdout);
        assert!(!parse("[log]\nstdout = false").unwrap().log.stdout);
        assert!(parse("[log]\nstdout = true").unwrap().log.stdout);
        assert!(parse("[log]\nstdout = \"true\"").is_err());
    }

    #[test]
    fn the_export_root_is_web_unless_the_file_says_native() {
        assert_eq!(
            parse("").expect("应解析成功").export.effective_root(),
            EXPORT_ROOT_WEB
        );
        let native = parse("[export]\nroot = \"native\"").expect("应解析成功");
        assert_eq!(native.export.effective_root(), EXPORT_ROOT_NATIVE);
        // 写错的值按默认走 ✓ —— 那是"配置写错了" ✓，不是"平台没有原生根" ✓。
        let typo = parse("[export]\nroot = \"nativ\"").expect("应解析成功");
        assert_eq!(typo.export.effective_root(), EXPORT_ROOT_WEB);
    }

    #[test]
    fn the_window_style_is_the_app_one_unless_the_file_says_windows() {
        // **缺省走应用自己的** ✓：角色色 ＋ 浅灰边框 ✓。
        assert_eq!(
            parse("").expect("应解析成功").window.effective_style(),
            WINDOW_STYLE_APP
        );
        let windows = parse("[window]\nstyle = \"windows\"").expect("应解析成功");
        assert_eq!(windows.window.effective_style(), WINDOW_STYLE_WINDOWS);
        // 写错的值按默认走 ✓ —— 那是"配置写错了" ✓，不是"没有第三种样式" ✓。
        let typo = parse("[window]\nstyle = \"windos\"").expect("应解析成功");
        assert_eq!(typo.window.effective_style(), WINDOW_STYLE_APP);
    }

    #[test]
    fn resource_facts_default_to_native_and_can_be_turned_off() {
        // **缺省走原生** ✓：不带 [resources] 节 ⇒ 事实随载荷携带 ✓（§8.1 ✓）。
        assert!(parse("").expect("应解析成功").resources.native_facts);
        let off = parse("[resources]\nnative_facts = false").expect("应解析成功");
        assert!(!off.resources.native_facts);
        // 布尔只认真假 ✓：给字符串是配置错误 ⇒ 解析红（与 stdout 同形 ✓）。
        assert!(parse("[resources]\nnative_facts = \"false\"").is_err());
    }

    #[test]
    fn diagrams_defaults_to_disabled_and_bounds_timeout_ms() {
        let default_cfg = parse("").expect("应解析成功");
        assert!(!default_cfg.diagrams.enabled);
        assert!(!default_cfg.diagrams.has_plantuml());
        assert!(!default_cfg.diagrams.has_graphviz());
        assert_eq!(default_cfg.diagrams.timeout_ms, 10_000);

        for value in [1_000, 10_000, 30_000] {
            let parsed = parse(&format!("[diagrams]\ntimeout_ms = {value}")).unwrap();
            assert_eq!(parsed.diagrams.timeout_ms, value);
        }
        for value in [0, 999, 30_001] {
            let parsed = parse(&format!("[diagrams]\ntimeout_ms = {value}")).unwrap();
            assert_eq!(parsed.diagrams.timeout_ms, 10_000);
        }
        let configured = parse(
            r#"
            [diagrams]
            enabled = true
            plantuml_bin = "/usr/bin/plantuml"
            "#,
        )
        .expect("应解析成功");
        assert!(configured.diagrams.has_plantuml());
        assert!(!configured.diagrams.has_graphviz());
        assert!(parse("[diagrams]\nenabled = \"true\"").is_err());
    }

    #[test]
    fn a_broken_file_is_an_error_rather_than_a_silent_default() {
        assert!(parse("[log").is_err());
        // 已知字段给了不对的类型 → 报错 ✓（不是悄悄按默认值走 ✓）。
        assert!(parse("[log]\nlevel = 3").is_err());
        // 未知字段按 serde 的默认忽略 ✓：多写的键不该让应用起不来 ✓。
        assert!(parse("unknown_key = 1").is_ok());
    }

    #[test]
    fn a_missing_file_and_a_broken_file_are_told_apart() {
        let dir = tempfile::tempdir().expect("临时目录");
        let (config, source) = load(dir.path(), None);
        assert_eq!(source, Source::Missing);
        assert!(!config.probe.product_print);

        std::fs::create_dir_all(dir.path().join(CONFIG_DIR_NAME)).expect("建目录");
        std::fs::write(config_path(dir.path()), "[log").expect("写文件");
        let (config, source) = load(dir.path(), None);
        assert_eq!(source, Source::Invalid);
        // 损坏也走默认值：配置坏掉不该让应用起不来。
        assert_eq!(config.log.format, "text");
        assert!(!config.log.stdout);
    }

    #[test]
    fn a_good_file_is_read_from_the_conf_directory_of_the_current_directory() {
        let dir = tempfile::tempdir().expect("临时目录");
        std::fs::create_dir_all(dir.path().join(CONFIG_DIR_NAME)).expect("建目录");
        std::fs::write(config_path(dir.path()), "[probe]\nproduct_print = true\n").expect("写文件");
        let (config, source) = load(dir.path(), None);
        assert_eq!(source, Source::File);
        assert!(config.probe.product_print);
    }

    #[test]
    fn user_override_merges_fields_within_tables_and_preserves_unmentioned_baseline_values() {
        let root = tempfile::tempdir().expect("基线目录");
        let user = tempfile::tempdir().expect("用户数据目录");
        std::fs::create_dir_all(root.path().join(CONFIG_DIR_NAME)).expect("建目录");
        std::fs::write(
            config_path(root.path()),
            r#"
            [log]
            level = "debug"
            format = "json"
            stdout = true
            retention_days = 30

            [export]
            root = "native"

            [window]
            style = "app"
            "#,
        )
        .expect("写基线");
        std::fs::write(
            user_config_path(user.path()),
            r#"
            [log]
            level = "warn"
            stdout = false

            [window]
            style = "windows"

            [diagrams]
            enabled = true
            graphviz_bin = "/usr/bin/dot"
            "#,
        )
        .expect("写覆写");

        let (config, source) = load(root.path(), Some(user.path()));
        assert_eq!(source, Source::FileWithUserOverride);
        assert_eq!(source.as_str(), "file+user_override");
        // Overridden fields take user value (including explicit false overriding true).
        assert_eq!(config.log.level, "warn");
        assert!(!config.log.stdout);
        assert_eq!(config.window.effective_style(), WINDOW_STYLE_WINDOWS);
        assert!(config.diagrams.has_graphviz());
        // Sibling fields inside [log] and untouched tables keep baseline values.
        assert_eq!(config.log.format, "json");
        assert_eq!(config.log.retention_days, 30);
        assert_eq!(config.export.effective_root(), EXPORT_ROOT_NATIVE);
    }

    #[test]
    fn user_override_works_alone_and_broken_layers_degrade_independently() {
        let root = tempfile::tempdir().expect("基线目录");
        let user = tempfile::tempdir().expect("用户数据目录");

        // Missing baseline + valid user override -> UserOverride.
        std::fs::write(
            user_config_path(user.path()),
            "[window]\nstyle = \"windows\"\n",
        )
        .expect("写覆写");
        let (config, source) = load(root.path(), Some(user.path()));
        assert_eq!(source, Source::UserOverride);
        assert_eq!(source.as_str(), "user_override");
        assert_eq!(config.window.effective_style(), WINDOW_STYLE_WINDOWS);

        // Invalid baseline + valid user override -> InvalidBaseWithUserOverride.
        std::fs::create_dir_all(root.path().join(CONFIG_DIR_NAME)).expect("建目录");
        std::fs::write(config_path(root.path()), "[log\nbroken").expect("写损坏基线");
        let (config, source) = load(root.path(), Some(user.path()));
        assert_eq!(source, Source::InvalidBaseWithUserOverride);
        assert_eq!(source.as_str(), "base_invalid+user_override");
        assert_eq!(config.window.effective_style(), WINDOW_STYLE_WINDOWS);

        // Valid baseline + invalid user override -> baseline preserved, FileWithInvalidUserOverride.
        std::fs::write(config_path(root.path()), "[export]\nroot = \"native\"\n").expect("写基线");
        std::fs::write(user_config_path(user.path()), "[log]\nlevel = 123\n").expect("写损坏覆写");
        let (config, source) = load(root.path(), Some(user.path()));
        assert_eq!(source, Source::FileWithInvalidUserOverride);
        assert_eq!(source.as_str(), "file+user_override_invalid");
        assert_eq!(config.export.effective_root(), EXPORT_ROOT_NATIVE);

        // Invalid baseline + invalid user override -> defaults + Invalid.
        std::fs::write(config_path(root.path()), "[export").expect("写损坏基线");
        let (config, source) = load(root.path(), Some(user.path()));
        assert_eq!(source, Source::Invalid);
        assert_eq!(config.export.effective_root(), EXPORT_ROOT_WEB);
    }

    #[test]
    fn a_zero_timeout_falls_back_to_the_default() {
        // 给的不是正整数就按默认值走：这条规矩原来属于环境变量，配置继承它。
        let config = parse(
            r#"
            [probe]
            page_ready_timeout_seconds = 0
            report_timeout_seconds = 0
            sample = "  "
            "#,
        )
        .expect("应解析成功");
        assert_eq!(config.probe.page_ready_timeout_seconds, 60);
        assert_eq!(config.probe.report_timeout_seconds, 600);
        assert_eq!(config.probe.sample, ProbeConfig::default().sample);
    }

    #[test]
    fn a_relative_path_is_resolved_against_the_current_directory() {
        let base = Path::new("/run/here");
        assert_eq!(
            resolve(base, "docs/a.md"),
            Path::new("/run/here").join("docs/a.md")
        );
    }

    #[test]
    fn an_absolute_path_is_used_as_it_is() {
        let absolute = if cfg!(windows) {
            "C:\\tmp\\a.md"
        } else {
            "/tmp/a.md"
        };
        assert_eq!(
            resolve(Path::new("/run/here"), absolute),
            Path::new(absolute)
        );
    }
}

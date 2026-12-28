//! **窗口外框** ✓：这一层决定窗口有没有系统画的边框与标题栏 ✓ ⇒ ⇒ 那处判断在这里 ✓
//! ⇒ ⇒ 页面侧只读结果 ✓ ⇒ ⇒ 页面不复制平台规则 ✓ ⇒ ⇒
//! **它管什么** ✓：边框 ✓、阴影 ✓、标题栏样式 ✓ ⇒ ⇒
//! **不归它管** ✓：拖拽区与窗口按钮长什么样 ✓ ⇒ ⇒ 那是页面侧的事 ✓ ⇒ ⇒
//! （`INV-CHROME-1` ✓ ⇒ ⇒ 《自绘窗口外框》§3 ✓、《原生执行器端口与双端演进契约》§2 ✓）

use std::sync::atomic::{AtomicBool, Ordering};

use crate::commands::WebCommand;
use crate::files::ipc::{in_command_span, NativeFailure};

/// 非最大化状态下是否请求 OS 级圆角外框（默认开启，随 `sync_window_theme` 更新）✓。
static ROUNDED_CORNERS_DESIRED: AtomicBool = AtomicBool::new(true);

/// **外框有三种样子** ✓ ⇒ ⇒ 一个地方列全 ✓ ⇒ ⇒ 页面按名字认它 ✓ ⇒ ⇒
///
/// **死代码随平台而不同** ✓：三种里只有当前目标那一个会被构造 ✓ ⇒⇒
/// ⇒⇒ 其余两个在**每种**目标下都是死的 ✓ ⇒⇒ 告警在不在取决于构建形状 ✓ ⇒⇒
/// ⇒⇒ 故用 `allow` 不用 `expect` ✓（`expect` 在另一种目标下会变成"未兑现" ⇒⇒ 构建失败 ✓ ⇒⇒
/// ⇒⇒ 与 `lib.rs` 里那两处平台专属模块同一口径 ✓ ⇒⇒）
#[allow(
    dead_code,
    reason = "外框模式随平台而不同：每种目标下只有一种会被构造，其余两种在那种目标下是死的"
)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ChromeMode {
    /// **自绘** ✓：没有系统边框与标题栏 ⇒ 页面自己画 ✓。
    Custom,
    /// **覆盖** ✓：系统标题栏压在内容上 ⇒ 系统按钮还在 ⇒ 页面给它留位 ✓。
    Overlay,
    /// **原生** ✓：系统画的边框与标题栏原样留着 ✓。
    Native,
}

impl ChromeMode {
    /// **这个名字就是页面看到的那一个** ✓ ⇒ ⇒ 页面那侧是封闭词表 ✓ ⇒ ⇒
    /// ⇒ ⇒ 两边对同一个词 ⇒⇒ 不会出现"原生说自绘、页面按原生画" ✓ ⇒ ⇒
    pub fn name(self) -> &'static str {
        match self {
            ChromeMode::Custom => "custom",
            ChromeMode::Overlay => "overlay",
            ChromeMode::Native => "native",
        }
    }
}

/// **这一台机器的外框该长什么样** ✓ ⇒ ⇒ 一个函数两处用 ✓ ⇒ ⇒
/// ⇒ ⇒ 改窗口的那个答案与报给页面的那个答案是同一个 ✓ ⇒ ⇒
/// ⇒ ⇒ 不会出现"窗口已经是自绘的、页面却按原生画"的错位 ✓ ⇒ ⇒
/// （`INV-CHROME-1` ✓ ⇒ ⇒ 《自绘窗口外框》§3.1 ✓）
pub fn mode() -> ChromeMode {
    // **Windows 是发布目标** ✓ ⇒ ⇒ 去掉系统标题栏 ⇒ 顶栏自己就是标题栏 ✓。
    #[cfg(target_os = "windows")]
    {
        ChromeMode::Custom
    }
    // **macOS 保留系统红绿灯** ✓ ⇒ ⇒ 标题栏压在内容上 ⇒ 顶栏左侧给它留位 ✓ ⇒ ⇒
    // ⇒ ⇒ 红绿灯是 macOS 的惯用 affordance ⇒⇒ 换掉它反而是倒退 ✓ ⇒ ⇒
    #[cfg(target_os = "macos")]
    {
        ChromeMode::Overlay
    }
    // **Linux 留原生外框** ✓ ⇒ ⇒ GTK 下无边框窗口八个方向都不能边缘缩放 ✓ ⇒ ⇒
    // ⇒ ⇒ 那个代价比"外框不一致"更大 ⇒ ⇒（tauri#16266 ✓）
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        ChromeMode::Native
    }
}

/// **主窗口的 label** ✓ ⇒⇒ 与 `tauri.conf.json`、能力清单、来源守卫同一个名字 ✓ ⇒⇒
pub const MAIN_WINDOW_LABEL: &str = "main";

/// **页面在第一帧就能读到的那一份外框答案** ✓ ⇒⇒ 挂在 `window` 上的全局名 ✓ ⇒⇒
/// ⇒⇒ 页面那侧同名读它（`src/platform/tauri/windowChrome.ts` ✓）⇒⇒
pub const PAGE_GLOBAL: &str = "__MARKFLOW_WINDOW_CHROME__";

/// **按这一台机器该有的外框建主窗口** ✓ ⇒⇒ 窗口**出生时**就是那个样子 ✓ ⇒⇒
/// （`INV-CHROME-1` ✓ ⇒⇒ 《自绘窗口外框》§3.2 ✓）
///
/// **为什么不再"先建后改"** ✓ ⇒⇒ 原先由配置建出带系统标题栏的窗口 ⇒⇒ 到 `setup` 里才去掉 ⇒⇒
/// ⇒⇒ 中间那段（读配置、起日志）窗口已经显示着 ⇒⇒ 启动时先看到系统标题栏、再看到它消失 ⇒⇒
/// ⇒⇒ 现在配置里的主窗口只是**模板**（`create: false`）⇒⇒ 这里照它建 ⇒⇒ 外框在建之前就定了 ✓ ⇒⇒
///
/// **外框答案在页面脚本之前就到** ✓ ⇒⇒ 用初始化脚本挂一份只读的 `{mode, style}` ⇒⇒
/// ⇒⇒ 页面第一次渲染就按它画 ⇒⇒ 窗口按钮不再晚一拍跳出来 ✓ ⇒⇒
/// ⇒⇒ 只挂主文档 ⇒⇒ 预览的 iframe 里没有它 ✓ ⇒⇒
///
/// **失败不阻断启动** ✓ ⇒⇒ 带外框设置的那次建不出来 ⇒⇒ 记日志 ⇒⇒ 照配置原样再建一次 ⇒⇒
/// ⇒⇒ 窗口保留系统外框 ⇒⇒ 告诉页面是 `native` ⇒⇒ 应用照常能干活 ✓ ⇒⇒
/// ⇒⇒ 原样那次也建不出来 ⇒⇒ 应用本来就起不来 ⇒⇒ 交给调用方 ✓ ⇒⇒
pub fn build_main_window<R: tauri::Runtime, M: tauri::Manager<R>>(
    manager: &M,
    template: &tauri::utils::config::WindowConfig,
    style: &str,
    saved_bounds: Option<crate::window_state::WindowBounds>,
    workspace_bootstrap: &crate::workspace_store::WorkspaceBootstrap,
) -> Result<tauri::WebviewWindow<R>, tauri::Error> {
    let chosen = mode();
    let restore_pending = saved_bounds.is_some();
    let workspace_script = workspace_bootstrap.page_script();
    let mut shaped = shape(
        tauri::WebviewWindowBuilder::from_config(manager, template)?,
        chosen,
    )
    .initialization_script(page_script(chosen, style))
    .initialization_script(workspace_script.clone());
    if restore_pending {
        shaped = shaped.visible(false);
    }
    match shaped.build() {
        Ok(window) => {
            if let Some(bounds) = saved_bounds {
                crate::window_state::apply_restored_bounds(&window, bounds);
            }
            if chosen == ChromeMode::Custom {
                let maximized = window.is_maximized().unwrap_or(false);
                let rounded = effective_rounded_corners(
                    chosen,
                    ROUNDED_CORNERS_DESIRED.load(Ordering::Relaxed),
                    maximized,
                );
                // 模板底色为深色 `#0a0a0a`，启动时先同步深色与圆角偏好；
                // 首帧前端挂载后再由 `sync_window_theme` 对齐用户真实主题。
                crate::platform::window_appearance::apply_to_webview_window(&window, true, rounded);
            }
            if restore_pending {
                let _ = window.show();
            }
            Ok(window)
        }
        Err(error) => {
            tracing::warn!(target: "chrome", ?error, "窗口外框没能改成应用自己的样子");
            let mut fallback = tauri::WebviewWindowBuilder::from_config(manager, template)?
                .initialization_script(page_script(ChromeMode::Native, style))
                .initialization_script(workspace_script);
            if restore_pending {
                fallback = fallback.visible(false);
            }
            let window = fallback.build()?;
            if let Some(bounds) = saved_bounds {
                crate::window_state::apply_restored_bounds(&window, bounds);
                let _ = window.show();
            }
            Ok(window)
        }
    }
}

/// 窗口尺寸变化时刷新圆角偏好：常规态圆角、最大化态直角 ✓。
pub(crate) fn refresh_window_corners<R: tauri::Runtime>(window: &tauri::Window<R>) {
    let chosen = mode();
    if chosen != ChromeMode::Custom {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let rounded = effective_rounded_corners(
        chosen,
        ROUNDED_CORNERS_DESIRED.load(Ordering::Relaxed),
        maximized,
    );
    crate::platform::window_appearance::apply_corners_to_window(window, rounded);
}

/// 决定当前外框模式与窗口状态下是否启用 DWM 圆角（仅 `Custom` 且非最大化时生效）✓。
pub(crate) fn effective_rounded_corners(
    chosen: ChromeMode,
    desired: bool,
    maximized: bool,
) -> bool {
    chosen == ChromeMode::Custom && desired && !maximized
}

/// 校验并解析明暗主题名（仅接受 `"light"` 或 `"dark"`）✓。
pub(crate) fn parse_theme_scheme(scheme: &str) -> Result<tauri::Theme, &'static str> {
    match scheme {
        "light" => Ok(tauri::Theme::Light),
        "dark" => Ok(tauri::Theme::Dark),
        _ => Err("invalid-theme-scheme"),
    }
}

/// 校验并解析标准 `#rrggbb` 十六进制色值（拒绝缩写、透明通道、非十六进制字符）✓。
pub(crate) fn parse_rgb_hex(hex: &str) -> Result<(u8, u8, u8), &'static str> {
    let bytes = hex.as_bytes();
    if bytes.len() != 7 || bytes[0] != b'#' || !bytes[1..].iter().all(u8::is_ascii_hexdigit) {
        return Err("invalid-background-hex");
    }
    let r = u8::from_str_radix(&hex[1..3], 16).map_err(|_| "invalid-background-hex")?;
    let g = u8::from_str_radix(&hex[3..5], 16).map_err(|_| "invalid-background-hex")?;
    let b = u8::from_str_radix(&hex[5..7], 16).map_err(|_| "invalid-background-hex")?;
    Ok((r, g, b))
}

/// 同步原生窗口外观：明暗主题、窗口/WebView 底色与非最大化态 DWM 圆角偏好 ✓
/// （《原生执行器端口与双端演进契约》§2 ✓）。
#[tauri::command]
pub(crate) fn sync_window_theme(
    webview: tauri::Webview,
    scheme: String,
    background_hex: String,
    rounded_corners: bool,
    call_id: Option<String>,
) -> Result<(), NativeFailure> {
    in_command_span(
        WebCommand::SyncWindowTheme,
        &webview,
        call_id.as_deref(),
        |started, command| {
            let theme = parse_theme_scheme(&scheme).map_err(|reason| {
                tracing::warn!(
                    event = "operation_result",
                    result = "error",
                    command = command,
                    reason_code = reason,
                    elapsed_ms = started.elapsed().as_millis(),
                );
                "app-internal-failed".to_owned()
            })?;
            let (r, g, b) = parse_rgb_hex(&background_hex).map_err(|reason| {
                tracing::warn!(
                    event = "operation_result",
                    result = "error",
                    command = command,
                    reason_code = reason,
                    elapsed_ms = started.elapsed().as_millis(),
                );
                "app-internal-failed".to_owned()
            })?;

            ROUNDED_CORNERS_DESIRED.store(rounded_corners, Ordering::Relaxed);
            let window = webview.window();
            let color = tauri::window::Color(r, g, b, 255);
            if let Err(error) = window.set_theme(Some(theme)) {
                tracing::debug!(target: "chrome", ?error, "原生窗口主题同步失败");
            }
            if let Err(error) = window.set_background_color(Some(color)) {
                tracing::debug!(target: "chrome", ?error, "原生窗口背景色同步失败");
            }
            if let Err(error) = webview.set_background_color(Some(color)) {
                tracing::debug!(target: "chrome", ?error, "WebView 背景色同步失败");
            }
            let maximized = window.is_maximized().unwrap_or(false);
            let rounded = effective_rounded_corners(mode(), rounded_corners, maximized);
            crate::platform::window_appearance::apply_to_window(
                &window,
                matches!(theme, tauri::Theme::Dark),
                rounded,
            );

            tracing::info!(
                event = "operation_result",
                result = "ok",
                command = command,
                scheme = scheme.as_str(),
                rounded_corners = rounded,
                elapsed_ms = started.elapsed().as_millis(),
            );
            Ok(())
        },
    )
}

/// **外框设置挂到建窗口的那一步上** ✓ ⇒⇒ 三种模式各一个样子 ✓ ⇒⇒
fn shape<'a, R: tauri::Runtime, M: tauri::Manager<R>>(
    builder: tauri::WebviewWindowBuilder<'a, R, M>,
    chosen: ChromeMode,
) -> tauri::WebviewWindowBuilder<'a, R, M> {
    match chosen {
        // **去掉系统画的边框与标题栏** ✓ ⇒⇒ 顶栏自己就是标题栏 ✓ ⇒⇒
        // ⇒⇒ **无边框窗口在 Win11 会留一条 1px 白边** ✓ ⇒⇒ 那是原生阴影的副产品 ✓ ⇒⇒
        // ⇒⇒ 留着它就是"外框又不一致了" ⇒⇒ 关掉 ⇒⇒ 窗口边缘与应用一个颜色 ✓ ⇒⇒
        ChromeMode::Custom => builder.decorations(false).shadow(false),
        // **标题栏压在内容上** ✓ ⇒⇒ 红绿灯还在原处 ⇒⇒ 顶栏左侧给它留位 ✓ ⇒⇒
        // ⇒⇒ 标题文字会画在内容上 ⇒⇒ 那行字不要 ⇒⇒ 应用自己的顶栏已经说了自己是谁 ✓ ⇒⇒
        #[cfg(target_os = "macos")]
        ChromeMode::Overlay => builder
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .title(""),
        // **原生** ✓ ⇒⇒ 配置里怎么写就怎么建 ✓ ⇒⇒（非 macOS 上 `Overlay` 不会被选中 ✓）
        _ => builder,
    }
}

/// **交给页面的那一行脚本** ✓ ⇒⇒ 只读、不可改写 ✓ ⇒⇒ 值经 JSON 序列化 ⇒⇒ 不拼字符串 ✓ ⇒⇒
fn page_script(chosen: ChromeMode, style: &str) -> String {
    let value = serde_json::json!({ "mode": chosen.name(), "style": style });
    format!(
        "Object.defineProperty(window, {name}, {{ value: Object.freeze({value}) }});",
        name = serde_json::Value::from(PAGE_GLOBAL),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **模式与平台对得上** ✓ ⇒⇒ 页面按这个模式画 ⇒⇒ 窗口得是那个样子 ✓ ⇒⇒
    #[test]
    fn mode_matches_the_target_platform() {
        if cfg!(target_os = "windows") {
            assert_eq!(mode(), ChromeMode::Custom);
        } else if cfg!(target_os = "macos") {
            assert_eq!(mode(), ChromeMode::Overlay);
        } else {
            assert_eq!(mode(), ChromeMode::Native);
        }
    }

    /// **页面看到的那三个词就是那三个词** ✓ ⇒⇒ 两边对得上 ✓ ⇒⇒
    #[test]
    fn names_are_the_words_the_page_knows() {
        assert_eq!(ChromeMode::Custom.name(), "custom");
        assert_eq!(ChromeMode::Overlay.name(), "overlay");
        assert_eq!(ChromeMode::Native.name(), "native");
    }

    /// **页面读到的就是那两个词** ✓ ⇒⇒ 名字与值都走 JSON ⇒⇒ 只读 ✓ ⇒⇒
    #[test]
    fn page_script_hands_the_page_a_frozen_answer() {
        assert_eq!(
            page_script(ChromeMode::Custom, "windows"),
            "Object.defineProperty(window, \"__MARKFLOW_WINDOW_CHROME__\", \
             { value: Object.freeze({\"mode\":\"custom\",\"style\":\"windows\"}) });"
        );
    }

    /// **配置里的主窗口只是模板** ✓ ⇒⇒ Tauri 自己建了它 ⇒⇒ 这里再建就是同名的第二个 ⇒⇒ 起不来 ⇒⇒
    /// ⇒⇒ 钉住 `create: false` 与那个 label ⇒⇒ 有人把它改回去 ⇒⇒ 这里先红 ✓ ⇒⇒
    #[test]
    fn the_configured_main_window_is_only_a_template() {
        let config: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json"))
            .expect("tauri.conf.json 应能解析");
        let windows = config["app"]["windows"].as_array().expect("应有窗口列表");
        let main: Vec<_> = windows
            .iter()
            .filter(|window| window["label"] == MAIN_WINDOW_LABEL)
            .collect();
        assert_eq!(main.len(), 1, "主窗口应恰好一个");
        assert_eq!(main[0]["create"], serde_json::Value::Bool(false));
    }

    #[test]
    fn parse_theme_scheme_accepts_only_light_and_dark() {
        assert_eq!(parse_theme_scheme("light"), Ok(tauri::Theme::Light));
        assert_eq!(parse_theme_scheme("dark"), Ok(tauri::Theme::Dark));
        assert!(parse_theme_scheme("system").is_err());
        assert!(parse_theme_scheme("Dark").is_err());
        assert!(parse_theme_scheme("").is_err());
    }

    #[test]
    fn parse_rgb_hex_accepts_six_digit_hex_and_rejects_invalid_inputs() {
        assert_eq!(parse_rgb_hex("#0a0a0a"), Ok((0x0a, 0x0a, 0x0a)));
        assert_eq!(parse_rgb_hex("#F5F5F5"), Ok((0xf5, 0xf5, 0xf5)));
        assert_eq!(parse_rgb_hex("#12abEF"), Ok((0x12, 0xab, 0xef)));
        assert!(parse_rgb_hex("0a0a0a").is_err());
        assert!(parse_rgb_hex("#fff").is_err());
        assert!(parse_rgb_hex("#0a0a0aff").is_err());
        assert!(parse_rgb_hex("#zzzzzz").is_err());
        assert!(parse_rgb_hex("#0a0a0a ").is_err());
    }

    #[test]
    fn effective_rounded_corners_only_applies_to_non_maximized_custom_chrome() {
        assert!(effective_rounded_corners(ChromeMode::Custom, true, false));
        assert!(!effective_rounded_corners(ChromeMode::Custom, true, true));
        assert!(!effective_rounded_corners(ChromeMode::Custom, false, false));
        assert!(!effective_rounded_corners(ChromeMode::Overlay, true, false));
        assert!(!effective_rounded_corners(ChromeMode::Native, true, false));
    }
}

// **中性命令契约** ✓：命令枚举与稳定名称 ✓ ⇒ ⇒ 不依赖 files / logging ✓ ⇒⇒
// ⇒ ⇒ 业务不再经由 logging 取得命令分类 ✓ ⇒⇒ 日志那边怎么拆都不影响这边 ✓。
mod app_root;
mod chrome;
mod commands;
mod config;
mod diagrams;
mod files;
mod fonts;
mod hash;
mod image_encode;
mod logging;
mod output_host;
// **纸张尺寸** ✓：与页面侧共用同一份契约 ✓ ⇒ ⇒ 非 Windows 上只有它自己那份读法在用 ✓ ⇒ ⇒
#[cfg_attr(
    not(target_os = "windows"),
    allow(
        dead_code,
        reason = "纸张尺寸只有 Windows 的打印那一层在用；非 Windows 上它只是那份契约的中性读法"
    )
)]
mod paper;
// **平台机制** ✓：OS 怎么做在这一层 ✓ ⇒ ⇒ 业务文件里没有平台 `#[cfg]` ✓
// ⇒ ⇒ 功能语义在它上面 ✓ ⇒ ⇒ 加一个平台只改这一个文件 ✓。
mod platform;
// 静默打印：**生产构建的一部分** ✓（M9 接入 ✓）—— Windows 走 COM ✓，
// 其它平台在 `files/pdf.rs` 那侧明说没有这个能力 ✓ ✓。
// 探针复用同一份实现 ✓ —— 不再另建一份 ✓。
#[cfg(target_os = "windows")]
mod print_com;
#[cfg(target_os = "windows")]
mod print_host;
// **死代码随平台与特性各占一半** ✓：
// - 探针读的那部分（就绪读数 ✓、产物的读数 ✓、受控打印 ✓）在**默认构建**里没人读 ✓；
// - 生产读的那部分（静默打印 ✓、HTML 暂存 ✓）在**非 Windows** 上没人读 ✓（静默打印是 Windows 专属 ✓）。
// 只有「Windows + 带探针特性」这一种形状里两边都在用 ✓ —— 其余三种各有一半是死的 ✓。
// 故除那一种之外放过死代码告警 ✓；那一种照常被 lint ✓ ✓（它才是真正全用上的形状 ✓ ✓）。
//
// **保持 `allow` 不用 `expect`** ✓：死代码告警触发与否**取决于构建形状** ✓（平台 × 特性）✓，
// `expect` 会在另一种形状里变成"未兑现" ⇒ ⇒ 构建失败 ✓ ⇒ ⇒ 故只能 `allow` ✓。
#[cfg_attr(
    not(all(target_os = "windows", feature = "pdf-probe")),
    allow(
        dead_code,
        reason = "死代码随平台与特性各占一半：只有「Windows + 带探针特性」这一种形状里两边都在用"
    )
)]
mod pdf_print;
#[cfg(feature = "pdf-probe")]
mod probe;
mod source_guard;
mod window_state;
mod workspace_store;
mod zip_writer;
use serde::Serialize;
use tauri::{Emitter, Manager};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    os: &'static str,
    arch: &'static str,
    version: &'static str,
    window_label: String,
    webview_label: String,
    /// **窗口外框的模式** ✓：这一台机器的外框是自绘 ✓、覆盖 ✓、还是原生 ✓ ⇒ ⇒
    /// ⇒ ⇒ 页面按它决定画不画窗口按钮 ✓ ⇒ ⇒ 页面不复制平台规则 ✓ ⇒ ⇒
    /// ⇒ ⇒ 答案只有一处 ⇒⇒ 就是 [`crate::chrome::mode`] ✓ ⇒ ⇒
    window_chrome: &'static str,
    /// **窗口用哪套样式** ✓：应用自己的角色色 ✓、还是 Windows 惯例 ✓ ⇒ ⇒
    /// ⇒ ⇒ 这是**配置说了算** ✓ ⇒ ⇒ 页面只照着画 ✓ ⇒ ⇒
    /// ⇒ ⇒ 答案只有一处 ⇒⇒ 就是 [`crate::config::WindowConfig::effective_style`] ✓ ⇒ ⇒
    window_style: &'static str,
}

/// 平台信息兼作调用方身份回报：窗口与 webview 的 label 配对由原生注入取出。
/// 该命令不受来源守卫限制（它不碰文件、对话框与授权），但承担 D1a-6 的身份回报职责。
#[tauri::command]
fn get_platform_info(webview: tauri::Webview) -> PlatformInfo {
    let identity = source_guard::Identity::from_labels(webview.window().label(), webview.label());
    PlatformInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        version: env!("CARGO_PKG_VERSION"),
        window_label: identity.window_label.into_owned(),
        webview_label: identity.webview_label.into_owned(),
        window_chrome: chrome::mode().name(),
        window_style: config::config().window.effective_style(),
    }
}

/// 本机图形工具可用性摘要（只暴露布尔能力，不泄露任何本机路径 ✓）。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeDiagramPrefs {
    enabled: bool,
    plantuml: bool,
    graphviz: bool,
}

/// 运行期配置里前端要知道的那些 ✓。
///
/// **只报应用自己的配置** ✓（不碰文件 ✓、不碰授权 ✓）✓，所以不受来源守卫管 ✓ ——
/// 与 `get_platform_info` 同类 ✓ ✓。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimePrefs {
    /// 导出的根：`web` 或 `native` ✓。
    export_root: &'static str,
    /// 这个平台有没有静默 PDF 的能力 ✓（Windows 之外没有 ✓）。
    native_pdf_available: bool,
    log_call_timeout_ms: u64,
    /// 本机图形工具可用性摘要（布尔，不含路径 ✓）。
    native_diagrams: NativeDiagramPrefs,
}

/// 取运行期配置里前端要知道的那些 ✓。
#[tauri::command]
fn get_runtime_prefs() -> RuntimePrefs {
    let cfg = config::config();
    RuntimePrefs {
        export_root: cfg.export.effective_root(),
        native_pdf_available: cfg!(target_os = "windows"),
        log_call_timeout_ms: cfg.log.call_timeout_ms,
        native_diagrams: NativeDiagramPrefs {
            enabled: cfg.diagrams.enabled,
            plantuml: cfg.diagrams.has_plantuml(),
            graphviz: cfg.diagrams.has_graphviz(),
        },
    }
}

/// **打开日志目录** ✓ ⇒⇒ 给本机入口用 ✓ ⇒⇒ 它只报应用自己的目录 ✓ ⇒⇒ ⇒④
///
/// **不碰文件 ✓ 不铸授权 ✓** ✓ ⇒⇒ 只把目录交给文件管理器 ✓ ⇒⇒ ⇒④
#[tauri::command]
fn open_log_directory() -> Result<String, String> {
    let directory = logging::log_directory_path().ok_or_else(|| "取不到日志目录".to_owned())?;
    // **打开的是那个 PathBuf 本身** ✓ ⇒⇒ 不绕一次 String ✓ ⇒⇒ 不是合法 UTF-8 的路径
    // ⇒⇒ 绕过去就变成**另一个**路径了 ⇒⇒ ⇒④
    platform::open_directory::open(&directory)?;
    // **答给用户的是那条路径** ✓ ⇒⇒ 实际路径只在本机入口露 ✓ ⇒⇒ ⇒④
    Ok(directory.to_string_lossy().into_owned())
}

/// web 侧日志回传：**只写日志，不铸任何授权**。
///
/// 这是方案 §4 的 L2：命令只把事件写进日志，不碰 `FileAccess`，发不出任何能力。
/// 返回稳定结果（accepted／dropped／rejected）：accepted 只表示已校验并入队，不表示已落盘。
#[tauri::command]
fn log_event(webview: tauri::Webview, payload: String) -> Result<String, String> {
    Ok(logging::record_web_event(&webview, payload).to_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(files::FileAccess::default())
        .manage(window_state::WindowStateStore::default())
        .manage(workspace_store::WorkspaceStore::default())
        .invoke_handler(tauri::generate_handler![
            get_platform_info,
            log_event,
            get_runtime_prefs,
            open_log_directory,
            files::ipc::select_native_open,
            files::ipc::select_native_save,
            files::ipc::read_native_text,
            files::ipc::read_native_resource,
            files::pdf::print_native_pdf,
            image_encode::encode_avif,
            files::ipc::write_native_bytes,
            files::ipc::write_native_sync,
            files::ipc::detect_native_target,
            files::ipc::is_native_same_directory,
            files::ipc::is_native_target_present,
            files::ipc::release_native_file,
            files::ipc::persist_native_binding,
            files::ipc::remove_native_binding,
            files::ipc::restore_native_bindings,
            files::archive::write_native_zip_manifest,
            chrome::sync_window_theme,
            diagrams::render_native_diagram,
            workspace_store::load_native_workspace,
            workspace_store::save_native_document,
            workspace_store::delete_native_document,
            workspace_store::list_native_recoveries,
            workspace_store::clear_native_recoveries,
            workspace_store::import_native_workspace,
            workspace_store::write_native_workspace_kv,
            fonts::list_system_fonts
        ]);
    // 日志基座在业务事件之前就位：守卫判定属安全事件，任何构建都该留痕。
    // 受控探针只在 pdf-probe feature 下装配；默认构建里没有这条路径。
    let builder = builder.setup(|app| {
        // **应用根是只读部署根** ✓：基线配置从 `<app_root>/conf/markflow.toml` 读取，
        // 配置里的相对路径也按它解析；用户级覆写配置、发布版日志、文件关联与窗口几何统一落于
        // `<app_local_data_dir>/`（安装版恒可写，`docs/specs/data-and-storage.md` §3.1）。
        let root = app_root::app_root().unwrap_or_else(|| std::path::PathBuf::from("."));
        let local_data_dir = app.path().app_local_data_dir().ok();
        let local_data = local_data_dir.as_deref();
        let (loaded, source) = config::load(&root, local_data);
        config::set_config(loaded);
        let config = config::config();
        logging::init(&config.log, source, feature_name(), local_data);
        // 本地文件关联账本、窗口几何与原生工作区统一落于用户级应用数据目录（安装版恒可写）。
        let mut saved_bounds = None;
        let mut workspace_bootstrap = workspace_store::WorkspaceBootstrap::default();
        if let Some(ref local_data_dir) = local_data_dir {
            app.state::<files::FileAccess>()
                .attach_binding_store(local_data_dir.join("file-bindings.json"));
            saved_bounds = app
                .state::<window_state::WindowStateStore>()
                .attach_store(local_data_dir.join("window-state.json"));
            workspace_bootstrap = app
                .state::<workspace_store::WorkspaceStore>()
                .attach_store(local_data_dir.join("workspace"));
        }
        // **主窗口** ✓：按这一台机器该有的外框建 ⇒⇒ 出生时就是那个样子 ⇒⇒
        // ⇒⇒ 不再先带着系统标题栏显示、再把它去掉 ⇒⇒（`INV-CHROME-1` ✓ ⇒⇒ 《自绘窗口外框》§3 ✓）
        // ⇒⇒ 外框设置失败不阻断启动 ⇒⇒ 那一层自己退回系统外框 ✓ ⇒⇒
        let template = app
            .config()
            .app
            .windows
            .iter()
            .find(|window| window.label == chrome::MAIN_WINDOW_LABEL)
            .cloned()
            .ok_or("tauri.conf.json 里没有主窗口")?;
        chrome::build_main_window(
            app,
            &template,
            config.window.effective_style(),
            saved_bounds,
            &workspace_bootstrap,
        )?;
        // 探针要用应用句柄 ✓；默认构建里没有探针 ✓，句柄也就没人要 ✓。
        #[cfg(feature = "pdf-probe")]
        probe::run(app.handle(), config, &root)?;
        Ok(())
    });
    // 拖放进来的文件：与选择器同一套授权与身份 ✓（§5.4）。
    // 事件只带授权与身份，不带路径 ✓；页面不能凭它反推路径 ✓。
    // 主窗口尺寸变更时同步更新 Win11 DWM 圆角偏好（常规态圆角、最大化态直角）✓。
    let builder = builder.on_window_event(|window, event| {
        // 只认主窗口：探针的输出宿主不是落文档的地方 ✓。
        if window.label() != chrome::MAIN_WINDOW_LABEL {
            return;
        }
        match event {
            tauri::WindowEvent::Resized(_) => {
                chrome::refresh_window_corners(window);
                window
                    .state::<window_state::WindowStateStore>()
                    .record_window(window);
            }
            tauri::WindowEvent::Moved(_) => {
                window
                    .state::<window_state::WindowStateStore>()
                    .record_window(window);
            }
            tauri::WindowEvent::CloseRequested { .. } => {
                let store = window.state::<window_state::WindowStateStore>();
                store.record_window(window);
                store.flush();
            }
            tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) => {
                let access = window.state::<files::FileAccess>();
                let dropped = files::grant_dropped(paths.clone(), &access);
                if dropped.is_empty() {
                    return;
                }
                let _ = window.emit(
                    "native-files-dropped",
                    files::DroppedFiles { files: dropped },
                );
            }
            _ => {}
        }
    });
    builder
        .build(tauri::generate_context!())
        .expect("error while building MarkFlow application")
        .run(|app, event| {
            // Tauri exits the process after the event loop; code after run is not reached.
            // Exit is final, unlike ExitRequested which may still be cancelled.
            if matches!(event, tauri::RunEvent::Exit) {
                app.state::<window_state::WindowStateStore>().flush();
                logging::shutdown(feature_name());
            }
        });
}

/// 本次构建的探针特征名（记进运行标记）。
fn feature_name() -> &'static str {
    if cfg!(feature = "pdf-probe") {
        "pdf-probe"
    } else {
        "default"
    }
}

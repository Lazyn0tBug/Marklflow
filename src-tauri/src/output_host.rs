//! 输出宿主的单点创建：身份取自 `source_guard::OUTPUT_HOST`，形态为不可见的独立 WebviewWindow。
//!
//! D1b 的探针载体与 D1c 的打印宿主走同一条创建路径；每次调用创建独立实例，不共用运行实例。
//! 输出身份**不在**来源守卫的允许范围内：身份是来源，不是授权。

use std::sync::atomic::{AtomicUsize, Ordering};

use tauri::{WebviewUrl, WebviewWindow};

use crate::{logging, source_guard};

static INSTANCES: AtomicUsize = AtomicUsize::new(0);

fn next_label() -> String {
    // **const 先落绑定** ✓：const 每次出现都是新临时值 ✓ ⇒⇒ 直接链式 `as_ref`
    // 借到的 `&str` 活不过语句结尾（E0716 ✓）⇒⇒ 先拷进局部再借 ✓。
    let identity = source_guard::OUTPUT_HOST;
    let base = identity.window_label.as_ref();
    let index = INSTANCES.fetch_add(1, Ordering::Relaxed);
    if index == 0 {
        base.to_owned()
    } else {
        format!("{base}-{index}")
    }
}

/// 创建输出宿主。窗口 label 与 webview label 相同，形如 ("pdf-output","pdf-output")。
/// 探针（pdf-probe feature）与 D1c 的打印宿主共用这一条路径。
pub fn create(app: &tauri::AppHandle, url: WebviewUrl) -> tauri::Result<WebviewWindow> {
    let label = next_label();
    let window = tauri::WebviewWindowBuilder::new(app, label.clone(), url)
        .visible(false)
        .title("MarkFlow 输出宿主")
        .build()?;
    // 宿主创建是一条观测事件：身份、形态与实例数都留痕。
    // host span 挂在根 span 下：契约要求所有调用 span 都是根的直接子。
    logging::run_span().in_scope(|| {
        tracing::info_span!(
            "host",
            host_kind = "output",
            host_label = label.as_str(),
            visible = false
        )
        .in_scope(|| {
            tracing::info!(
                event = "host_state",
                state = "created",
                host_kind = "output",
                host_label = label.as_str(),
                visible = false,
                instances = instance_count(),
            );
        });
    });
    Ok(window)
}

/// 当前进程已创建的输出宿主实例数。
fn instance_count() -> usize {
    INSTANCES.load(Ordering::Relaxed)
}

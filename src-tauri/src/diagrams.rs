//! 受控本机图形工具执行器（PlantUML / Graphviz，`native-executor-ports.md` §4 ✓）。
//!
//! **模型**：
//! - 默认关闭；仅当 `conf/markflow.toml` 的 `[diagrams]` 显式开启并配置绝对常规文件路径时执行；
//! - 零 Shell 拼接、零临时源码文件：仅经 `stdin` 传源码、`stdout` 读回原始 UTF-8 SVG；
//! - 在 `tauri::async_runtime::spawn_blocking` 中运行并强制输入/输出字节上限与超时强杀，
//!   不阻塞事件循环与 3 秒自动写回；
//! - 主题色板、安全净化与深色对比度自适应由前端引擎统一承担（单一事实源 ✓）。

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::commands::WebCommand;
use crate::config::{self, DiagramsConfig};
use crate::files::ipc::{with_command_identity, NativeFailure};
use crate::source_guard;

/// 单次图形源码输入上限（256 KiB）。
pub const MAX_DIAGRAM_SOURCE_BYTES: usize = 256 * 1024;
/// 单次 SVG 输出上限（4 MiB）。
pub const MAX_DIAGRAM_SVG_BYTES: usize = 4 * 1024 * 1024;
/// 子进程 stderr 诊断截断上限（64 KiB）。
const MAX_STDERR_BYTES: usize = 64 * 1024;
/// 子进程超时轮询步长。
const POLL_INTERVAL: Duration = Duration::from_millis(20);
/// 子进程正常退出后排空管道的宽限上限（防止孙进程继承管道导致无限阻塞）。
const PIPE_DRAIN_TIMEOUT: Duration = Duration::from_secs(1);
/// 诊断文本最大字符数。
const MAX_DETAIL_CHARS: usize = 300;

/// 支持的本机图形引擎。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiagramEngine {
    Plantuml,
    Graphviz,
}

impl DiagramEngine {
    /// 稳定日志与诊断引擎名。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Plantuml => "plantuml",
            Self::Graphviz => "graphviz",
        }
    }

    fn fixed_args(self) -> &'static [&'static str] {
        match self {
            Self::Plantuml => &["-tsvg", "-pipe", "-charset", "UTF-8"],
            Self::Graphviz => &["-Tsvg"],
        }
    }
}

/// 前端发起的原生图形渲染请求。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeDiagramRequest {
    pub engine: DiagramEngine,
    pub source: String,
}

/// 原生图形渲染响应（非致命配置或执行问题以结构化诊断返回，不冒充文件 I/O 失败码）。
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeDiagramOutput {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub svg: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

impl NativeDiagramOutput {
    fn ok(svg: String) -> Self {
        Self {
            ok: true,
            svg: Some(svg),
            reason: None,
            detail: None,
        }
    }

    fn err(reason: &'static str, detail: impl Into<String>) -> Self {
        Self {
            ok: false,
            svg: None,
            reason: Some(reason.to_owned()),
            detail: Some(truncate_detail(detail.into())),
        }
    }
}

fn truncate_detail(raw: String) -> String {
    let trimmed = raw.trim();
    let mut out = String::new();
    for ch in trimmed.chars().take(MAX_DETAIL_CHARS) {
        out.push(ch);
    }
    out
}

struct BoundedRead {
    bytes: Vec<u8>,
    exceeded: bool,
}

fn read_bounded<R: Read>(reader: R, limit: usize) -> Result<BoundedRead, std::io::Error> {
    let cap = u64::try_from(limit.saturating_add(1)).unwrap_or(u64::MAX);
    let mut bytes = Vec::new();
    reader.take(cap).read_to_end(&mut bytes)?;
    if bytes.len() > limit {
        bytes.clear();
        return Ok(BoundedRead {
            bytes,
            exceeded: true,
        });
    }
    Ok(BoundedRead {
        bytes,
        exceeded: false,
    })
}

/// 读取诊断输出（stderr）：超出上限时保留前 `limit` 字节，避免截断时把诊断信息全部清空。
fn read_bounded_prefix<R: Read>(reader: R, limit: usize) -> Result<BoundedRead, std::io::Error> {
    let cap = u64::try_from(limit.saturating_add(1)).unwrap_or(u64::MAX);
    let mut bytes = Vec::new();
    reader.take(cap).read_to_end(&mut bytes)?;
    if bytes.len() > limit {
        bytes.truncate(limit);
        return Ok(BoundedRead {
            bytes,
            exceeded: true,
        });
    }
    Ok(BoundedRead {
        bytes,
        exceeded: false,
    })
}

fn validate_binary_path(raw: &str) -> Result<PathBuf, NativeDiagramOutput> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(NativeDiagramOutput::err(
            "not-configured",
            "diagram binary path is not configured in conf/markflow.toml",
        ));
    }
    let path = Path::new(trimmed);
    if !path.is_absolute() {
        return Err(NativeDiagramOutput::err(
            "invalid-binary",
            "configured diagram binary path must be absolute",
        ));
    }
    let Ok(meta) = fs::metadata(path) else {
        return Err(NativeDiagramOutput::err(
            "invalid-binary",
            "configured diagram binary does not exist or cannot be accessed",
        ));
    };
    if !meta.is_file() {
        return Err(NativeDiagramOutput::err(
            "invalid-binary",
            "configured diagram binary path must point to a regular file",
        ));
    }
    Ok(path.to_path_buf())
}

fn wait_with_timeout(
    child: &mut Child,
    timeout: Duration,
) -> Result<Option<std::process::ExitStatus>, std::io::Error> {
    let deadline = Instant::now() + timeout;
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(Some(status));
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Ok(None);
        }
        thread::sleep(POLL_INTERVAL);
    }
}

fn run_bounded_process(
    bin: &Path,
    args: &[&str],
    source: &[u8],
    timeout_ms: u64,
) -> NativeDiagramOutput {
    let mut command = Command::new(bin);
    command
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            return NativeDiagramOutput::err(
                "exec-failed",
                format!("failed to start diagram binary: {error}"),
            );
        }
    };

    let stdin = child.stdin.take();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let payload = source.to_vec();
    let _writer = thread::spawn(move || {
        if let Some(mut handle) = stdin {
            let _ = handle.write_all(&payload);
            let _ = handle.flush();
        }
    });

    let (stdout_tx, stdout_rx) = mpsc::channel();
    thread::spawn(move || {
        let result = if let Some(handle) = stdout {
            read_bounded(handle, MAX_DIAGRAM_SVG_BYTES)
        } else {
            Ok(BoundedRead {
                bytes: Vec::new(),
                exceeded: false,
            })
        };
        let _ = stdout_tx.send(result);
    });

    let (stderr_tx, stderr_rx) = mpsc::channel();
    thread::spawn(move || {
        let result = if let Some(handle) = stderr {
            read_bounded_prefix(handle, MAX_STDERR_BYTES)
        } else {
            Ok(BoundedRead {
                bytes: Vec::new(),
                exceeded: false,
            })
        };
        let _ = stderr_tx.send(result);
    });

    let clamped_timeout = timeout_ms.clamp(1_000, 30_000);
    let wait_result = wait_with_timeout(&mut child, Duration::from_millis(clamped_timeout));

    // 先判子进程等待结果：超时或等待失败立即返回，绝不在可能被孙进程继承的管道 join 上无限挂死。
    let status = match wait_result {
        Ok(Some(status)) => status,
        Ok(None) => {
            return NativeDiagramOutput::err(
                "timeout",
                format!("diagram renderer timed out after {clamped_timeout} ms"),
            );
        }
        Err(error) => {
            return NativeDiagramOutput::err(
                "exec-failed",
                format!("failed while waiting for diagram process: {error}"),
            );
        }
    };

    let stdout_read = match stdout_rx.recv_timeout(PIPE_DRAIN_TIMEOUT) {
        Ok(Ok(read)) => read,
        Ok(Err(error)) => {
            return NativeDiagramOutput::err(
                "exec-failed",
                format!("failed to read diagram stdout: {error}"),
            );
        }
        Err(mpsc::RecvTimeoutError::Timeout) => {
            return NativeDiagramOutput::err(
                "timeout",
                "diagram stdout remained open after process exit",
            );
        }
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            return NativeDiagramOutput::err("exec-failed", "diagram stdout reader terminated");
        }
    };

    if stdout_read.exceeded {
        return NativeDiagramOutput::err(
            "output-too-large",
            format!("diagram SVG exceeded {MAX_DIAGRAM_SVG_BYTES} bytes limit"),
        );
    }

    let stderr_text = if let Ok(Ok(read)) = stderr_rx.recv_timeout(PIPE_DRAIN_TIMEOUT) {
        String::from_utf8_lossy(&read.bytes).into_owned()
    } else {
        String::new()
    };

    if !status.success() {
        let detail = if stderr_text.trim().is_empty() {
            format!("diagram process exited with status {status}")
        } else {
            stderr_text
        };
        return NativeDiagramOutput::err("exec-failed", detail);
    }

    let Ok(svg) = String::from_utf8(stdout_read.bytes) else {
        return NativeDiagramOutput::err(
            "invalid-svg",
            "diagram renderer produced non-UTF-8 output",
        );
    };

    if !svg.to_ascii_lowercase().contains("<svg") {
        let detail = if stderr_text.trim().is_empty() {
            "diagram renderer output does not contain an <svg> root".to_owned()
        } else {
            stderr_text
        };
        return NativeDiagramOutput::err("invalid-svg", detail);
    }

    NativeDiagramOutput::ok(svg)
}

/// 按给定运行期配置执行一次受控图形渲染（纯逻辑入口，便于单测直接验证守卫与超时）。
pub fn render_diagram_with_config(
    request: &NativeDiagramRequest,
    config: &DiagramsConfig,
) -> NativeDiagramOutput {
    if !config.enabled {
        return NativeDiagramOutput::err(
            "disabled",
            "native diagrams are disabled in conf/markflow.toml",
        );
    }
    if request.source.trim().is_empty() {
        return NativeDiagramOutput::err("empty-source", "diagram source is empty");
    }
    if request.source.len() > MAX_DIAGRAM_SOURCE_BYTES {
        return NativeDiagramOutput::err(
            "source-too-large",
            format!("diagram source exceeds {MAX_DIAGRAM_SOURCE_BYTES} bytes limit"),
        );
    }

    let raw_bin = match request.engine {
        DiagramEngine::Plantuml => &config.plantuml_bin,
        DiagramEngine::Graphviz => &config.graphviz_bin,
    };
    let bin = match validate_binary_path(raw_bin) {
        Ok(path) => path,
        Err(output) => return output,
    };

    run_bounded_process(
        &bin,
        request.engine.fixed_args(),
        request.source.as_bytes(),
        config.timeout_ms,
    )
}

/// 受控执行本机 PlantUML / Graphviz 渲染并返回原始 SVG。
///
/// 经来源守卫 `with_command_identity` 验明调用方，且在 `spawn_blocking` 中运行，
/// 不阻塞 Tauri 异步运行时或 3 秒自动写回。
#[tauri::command]
pub async fn render_native_diagram(
    webview: tauri::Webview,
    call_id: Option<String>,
    request: NativeDiagramRequest,
) -> Result<NativeDiagramOutput, NativeFailure> {
    let identity = source_guard::Identity::from_labels(webview.window().label(), webview.label());
    let joined = tauri::async_runtime::spawn_blocking(move || {
        with_command_identity(
            WebCommand::RenderNativeDiagram,
            &identity,
            call_id.as_deref(),
            |started, cmd| {
                let output = render_diagram_with_config(&request, &config::config().diagrams);
                let elapsed = started.elapsed().as_millis();
                if output.ok {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        engine = request.engine.as_str(),
                        svg_bytes = output.svg.as_ref().map_or(0, String::len),
                        elapsed_ms = elapsed,
                    );
                } else {
                    tracing::warn!(
                        event = "operation_result",
                        result = "degraded",
                        command = cmd,
                        engine = request.engine.as_str(),
                        reason_code = output.reason.as_deref().unwrap_or("exec-failed"),
                        elapsed_ms = elapsed,
                    );
                }
                Ok(output)
            },
        )
    })
    .await;

    joined.unwrap_or_else(|_| {
        Ok(NativeDiagramOutput::err(
            "exec-failed",
            "native diagram worker thread terminated unexpectedly",
        ))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_request(engine: DiagramEngine, source: &str) -> NativeDiagramRequest {
        NativeDiagramRequest {
            engine,
            source: source.to_owned(),
        }
    }

    #[test]
    fn disabled_config_rejects_without_spawning() {
        let cfg = DiagramsConfig::default();
        let req = sample_request(DiagramEngine::Plantuml, "A -> B");
        let output = render_diagram_with_config(&req, &cfg);
        assert!(!output.ok);
        assert_eq!(output.reason.as_deref(), Some("disabled"));
    }

    #[test]
    fn rejects_empty_and_oversized_source() {
        let cfg = DiagramsConfig {
            enabled: true,
            plantuml_bin: "/nonexistent/plantuml".to_owned(),
            ..DiagramsConfig::default()
        };
        let empty_req = sample_request(DiagramEngine::Plantuml, "  ");
        let empty = render_diagram_with_config(&empty_req, &cfg);
        assert_eq!(empty.reason.as_deref(), Some("empty-source"));

        let huge = "a".repeat(MAX_DIAGRAM_SOURCE_BYTES + 1);
        let huge_req = sample_request(DiagramEngine::Plantuml, &huge);
        let over = render_diagram_with_config(&huge_req, &cfg);
        assert_eq!(over.reason.as_deref(), Some("source-too-large"));
    }

    #[test]
    fn read_bounded_flags_payloads_above_limit() {
        let exact = read_bounded(std::io::Cursor::new(vec![b'x'; 16]), 16).expect("读上限内");
        assert!(!exact.exceeded);
        assert_eq!(exact.bytes.len(), 16);

        let over = read_bounded(std::io::Cursor::new(vec![b'x'; 17]), 16).expect("读超上限");
        assert!(over.exceeded);
        assert!(over.bytes.is_empty());

        let prefix = read_bounded_prefix(std::io::Cursor::new(b"error-head-0123456789"), 10)
            .expect("读前缀");
        assert!(prefix.exceeded);
        assert_eq!(prefix.bytes, b"error-head");
    }

    #[test]
    fn rejects_unconfigured_relative_directory_and_missing_binary() {
        let dir = tempfile::tempdir().expect("临时目录");
        let req = sample_request(DiagramEngine::Graphviz, "digraph { a -> b }");
        let empty_bin = DiagramsConfig {
            enabled: true,
            ..DiagramsConfig::default()
        };
        let res = render_diagram_with_config(&req, &empty_bin);
        assert_eq!(res.reason.as_deref(), Some("not-configured"));

        let rel_bin = DiagramsConfig {
            enabled: true,
            graphviz_bin: "dot".to_owned(),
            ..DiagramsConfig::default()
        };
        let res = render_diagram_with_config(&req, &rel_bin);
        assert_eq!(res.reason.as_deref(), Some("invalid-binary"));

        let dir_bin = DiagramsConfig {
            enabled: true,
            graphviz_bin: dir.path().to_string_lossy().into_owned(),
            ..DiagramsConfig::default()
        };
        let res = render_diagram_with_config(&req, &dir_bin);
        assert_eq!(res.reason.as_deref(), Some("invalid-binary"));

        let missing_bin = DiagramsConfig {
            enabled: true,
            graphviz_bin: dir
                .path()
                .join("missing-dot")
                .to_string_lossy()
                .into_owned(),
            ..DiagramsConfig::default()
        };
        let res = render_diagram_with_config(&req, &missing_bin);
        assert_eq!(res.reason.as_deref(), Some("invalid-binary"));
    }

    #[cfg(unix)]
    fn write_executable_script(dir: &Path, name: &str, body: &str) -> String {
        use std::os::unix::fs::PermissionsExt;
        let path = dir.join(name);
        fs::write(&path, body).expect("写测试脚本");
        let mut perms = fs::metadata(&path).expect("读权限").permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&path, perms).expect("设可执行权限");
        path.to_string_lossy().into_owned()
    }

    #[cfg(unix)]
    #[test]
    fn unix_subprocess_handles_svg_error_oversized_and_timeout() {
        let dir = tempfile::tempdir().expect("临时目录");

        let ok_body = concat!(
            "#!/bin/sh\n",
            "input=$(cat)\n",
            "printf '<svg xmlns=\"http://www.w3.org/2000/svg\">",
            "<text>%s</text></svg>' \"$input\"\n",
        );
        let ok_script = write_executable_script(dir.path(), "fake-plantuml.sh", ok_body);
        let ok_cfg = DiagramsConfig {
            enabled: true,
            plantuml_bin: ok_script,
            timeout_ms: 3_000,
            ..DiagramsConfig::default()
        };
        let ok_req = sample_request(DiagramEngine::Plantuml, "Alice -> Bob");
        let ok = render_diagram_with_config(&ok_req, &ok_cfg);
        assert!(ok.ok);
        let ok_svg = ok.svg.as_deref().unwrap_or_default();
        assert!(ok_svg.contains("<svg"));
        assert!(ok_svg.contains("Alice -> Bob"));

        let fail_script = write_executable_script(
            dir.path(),
            "fail-dot.sh",
            "#!/bin/sh\necho 'syntax error near line 1' >&2\nexit 2\n",
        );
        let fail_cfg = DiagramsConfig {
            enabled: true,
            graphviz_bin: fail_script,
            timeout_ms: 3_000,
            ..DiagramsConfig::default()
        };
        let fail_req = sample_request(DiagramEngine::Graphviz, "bad graph");
        let fail = render_diagram_with_config(&fail_req, &fail_cfg);
        assert!(!fail.ok);
        assert_eq!(fail.reason.as_deref(), Some("exec-failed"));
        let fail_detail = fail.detail.as_deref().unwrap_or_default();
        assert!(fail_detail.contains("syntax error"));

        let slow_script = write_executable_script(dir.path(), "slow.sh", "#!/bin/sh\nsleep 5\n");
        let slow_cfg = DiagramsConfig {
            enabled: true,
            plantuml_bin: slow_script,
            timeout_ms: 1_000,
            ..DiagramsConfig::default()
        };
        let slow_req = sample_request(DiagramEngine::Plantuml, "A -> B");
        let timed = render_diagram_with_config(&slow_req, &slow_cfg);
        assert!(!timed.ok);
        assert_eq!(timed.reason.as_deref(), Some("timeout"));

        // Grandchild inheriting stdout/stderr must not block timeout return.
        let orphan_script = write_executable_script(
            dir.path(),
            "orphan.sh",
            "#!/bin/sh\n(sleep 4) &\nsleep 5\n",
        );
        let orphan_cfg = DiagramsConfig {
            enabled: true,
            plantuml_bin: orphan_script,
            timeout_ms: 1_000,
            ..DiagramsConfig::default()
        };
        let started = Instant::now();
        let orphan_res = render_diagram_with_config(&slow_req, &orphan_cfg);
        assert!(!orphan_res.ok);
        assert_eq!(orphan_res.reason.as_deref(), Some("timeout"));
        assert!(started.elapsed() < Duration::from_secs(3));
    }
}

//! 桌面主窗口几何持久化与多屏安全护栏（`docs/specs/data-and-storage.md` §4.2）。
//!
//! 职责：
//! - 将主窗口的物理像素位置、尺寸与最大化状态以版本化 JSON 原子写入 `<app_local_data_dir>/window-state.json`；
//! - 启动建窗时按当前可用显示器列表校验交集与标题栏可见性，防止拔掉外接屏后窗口落到屏外；
//! - 最大化期间保留最后一次常规态几何，避免取消最大化后无法恢复原尺寸；
//! - 最小化事件（如 Windows `-32000` 哨兵坐标）一律忽略，文件缺失或损坏时静默回退默认居中窗口。

use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const STORE_VERSION: u32 = 1;
const MIN_WIDTH: u32 = 400;
const MIN_HEIGHT: u32 = 300;
const MAX_WIDTH: u32 = 16_384;
const MAX_HEIGHT: u32 = 16_384;
const MIN_VISIBLE_OVERLAP_PX: i64 = 100;
/// 允许 Windows 无边框/最大化边缘出现少量负偏移而不被误判为屏外。
const TITLEBAR_TOP_TOLERANCE_PX: i64 = 16;
/// 标题栏顶部至少距显示器底边保留 32px，确保用户始终可拖回窗口。
const MIN_TITLEBAR_VISIBLE_PX: i64 = 32;

/// 物理像素坐标系下的显示器矩形。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MonitorRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// 持久化的主窗口几何快照（物理像素）。
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
    pub version: u32,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

impl WindowBounds {
    pub const fn new(x: i32, y: i32, width: u32, height: u32, maximized: bool) -> Self {
        Self {
            version: STORE_VERSION,
            x,
            y,
            width,
            height,
            maximized,
        }
    }
}

fn has_valid_dimensions(width: u32, height: u32) -> bool {
    (MIN_WIDTH..=MAX_WIDTH).contains(&width) && (MIN_HEIGHT..=MAX_HEIGHT).contains(&height)
}

/// 校验目标窗口矩形是否合法且至少与一台当前可用显示器存在足够交集与标题栏可见区。
pub fn validate_bounds(bounds: &WindowBounds, monitors: &[MonitorRect]) -> Option<WindowBounds> {
    if bounds.version != STORE_VERSION || !has_valid_dimensions(bounds.width, bounds.height) {
        return None;
    }
    if monitors.is_empty() {
        return None;
    }

    let wx1 = i64::from(bounds.x);
    let wy1 = i64::from(bounds.y);
    let wx2 = wx1 + i64::from(bounds.width);
    let wy2 = wy1 + i64::from(bounds.height);

    let visible_on_any = monitors.iter().any(|monitor| {
        let mx1 = i64::from(monitor.x);
        let my1 = i64::from(monitor.y);
        let mx2 = mx1 + i64::from(monitor.width);
        let my2 = my1 + i64::from(monitor.height);

        let overlap_w = wx2.min(mx2) - wx1.max(mx1);
        let overlap_h = wy2.min(my2) - wy1.max(my1);
        let titlebar_visible =
            wy1 >= my1 - TITLEBAR_TOP_TOLERANCE_PX && wy1 < my2 - MIN_TITLEBAR_VISIBLE_PX;

        overlap_w >= MIN_VISIBLE_OVERLAP_PX
            && overlap_h >= MIN_VISIBLE_OVERLAP_PX
            && titlebar_visible
    });

    if visible_on_any {
        Some(*bounds)
    } else {
        None
    }
}

/// 从磁盘读取窗口几何；文件缺失、损坏或版本不支持时降级为 `None`。
pub fn load_bounds(path: &Path) -> Option<WindowBounds> {
    let raw = match std::fs::read_to_string(path) {
        Ok(content) => content,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return None,
        Err(error) => {
            tracing::warn!(
                target: "window_state",
                event = "window_state_degraded",
                reason = "read_failed",
                error = %error,
            );
            return None;
        }
    };
    let parsed: WindowBounds = match serde_json::from_str(&raw) {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!(
                target: "window_state",
                event = "window_state_degraded",
                reason = "invalid_json",
                error = %error,
            );
            return None;
        }
    };
    if parsed.version != STORE_VERSION || !has_valid_dimensions(parsed.width, parsed.height) {
        tracing::warn!(
            target: "window_state",
            event = "window_state_degraded",
            reason = "invalid_bounds",
            version = parsed.version,
        );
        return None;
    }
    Some(parsed)
}

/// 将窗口几何原子落盘（同目录临时文件 + `sync_all` + `persist` + `sync_dir`）。
pub fn save_bounds(path: &Path, bounds: &WindowBounds) -> std::io::Result<()> {
    let Some(parent) = path.parent() else {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "missing parent directory",
        ));
    };
    std::fs::create_dir_all(parent)?;
    let bytes = serde_json::to_vec_pretty(bounds)
        .map_err(|error| std::io::Error::new(std::io::ErrorKind::InvalidData, error))?;
    let mut temp = tempfile::NamedTempFile::new_in(parent)?;
    temp.write_all(&bytes)?;
    temp.as_file().sync_all()?;
    temp.persist(path).map_err(|error| error.error)?;
    crate::platform::fs_permissions::sync_dir(parent);
    Ok(())
}

/// 建窗后带多屏护栏恢复窗口几何；若目标矩形不在任一可用显示器内，保持模板默认居中尺寸。
pub fn apply_restored_bounds<R: tauri::Runtime>(
    window: &tauri::WebviewWindow<R>,
    bounds: WindowBounds,
) {
    let monitors: Vec<MonitorRect> = window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|monitor| {
            let pos = monitor.position();
            let size = monitor.size();
            MonitorRect {
                x: pos.x,
                y: pos.y,
                width: size.width,
                height: size.height,
            }
        })
        .collect();

    let Some(valid) = validate_bounds(&bounds, &monitors) else {
        tracing::info!(
            target: "window_state",
            event = "window_bounds_reset",
            reason = "out_of_monitor_bounds",
        );
        return;
    };

    let size = tauri::PhysicalSize::new(valid.width, valid.height);
    let position = tauri::PhysicalPosition::new(valid.x, valid.y);
    let _ = window.set_size(tauri::Size::Physical(size));
    let _ = window.set_position(tauri::Position::Physical(position));
    if valid.maximized {
        let _ = window.maximize();
    }
}

#[derive(Default)]
struct WindowStateInner {
    path: Option<PathBuf>,
    current: Option<WindowBounds>,
    dirty: bool,
}

impl WindowStateInner {
    fn update_snapshot(
        &mut self,
        position: Option<(i32, i32)>,
        size: Option<(u32, u32)>,
        maximized: bool,
        minimized: bool,
    ) {
        if minimized {
            return;
        }
        let next = if maximized {
            if let Some(existing) = self.current {
                WindowBounds {
                    maximized: true,
                    ..existing
                }
            } else if let (Some((x, y)), Some((width, height))) = (position, size) {
                if !has_valid_dimensions(width, height) {
                    return;
                }
                WindowBounds::new(x, y, width, height, true)
            } else {
                return;
            }
        } else {
            let (Some((x, y)), Some((width, height))) = (position, size) else {
                return;
            };
            if !has_valid_dimensions(width, height) {
                return;
            }
            WindowBounds::new(x, y, width, height, false)
        };

        if self.current != Some(next) {
            self.current = Some(next);
            self.dirty = true;
        }
    }
}

/// Tauri 托管态的主窗口几何存储：高频移动/缩放仅更新内存，关闭或退出时原子刷盘一次。
#[derive(Default)]
pub struct WindowStateStore {
    inner: Mutex<WindowStateInner>,
}

impl WindowStateStore {
    /// 挂载持久化文件路径并读取历史几何（仅在启动期调用一次）。
    pub fn attach_store(&self, path: PathBuf) -> Option<WindowBounds> {
        let loaded = load_bounds(&path);
        let Ok(mut guard) = self.inner.lock() else {
            return loaded;
        };
        guard.path = Some(path);
        guard.current = loaded;
        guard.dirty = false;
        loaded
    }

    /// 响应窗口移动、缩放或关闭前快照（不触发磁盘写入）。
    pub fn record_window<R: tauri::Runtime>(&self, window: &tauri::Window<R>) {
        let minimized = window.is_minimized().unwrap_or(false);
        if minimized {
            return;
        }
        let maximized = window.is_maximized().unwrap_or(false);
        let position = window.outer_position().ok().map(|pos| (pos.x, pos.y));
        let size = window.inner_size().ok().map(|sz| (sz.width, sz.height));
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        guard.update_snapshot(position, size, maximized, false);
    }

    /// 若内存几何相对磁盘有变更，原子刷盘并清除脏标记。
    pub fn flush(&self) {
        let pending = {
            let Ok(mut guard) = self.inner.lock() else {
                return;
            };
            if !guard.dirty {
                return;
            }
            let (Some(path), Some(bounds)) = (guard.path.clone(), guard.current) else {
                return;
            };
            guard.dirty = false;
            (path, bounds)
        };
        if let Err(error) = save_bounds(&pending.0, &pending.1) {
            tracing::warn!(
                target: "window_state",
                event = "window_state_save_failed",
                error = %error,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn primary_monitor() -> MonitorRect {
        MonitorRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        }
    }

    #[test]
    fn missing_corrupted_or_invalid_version_degrades_to_none() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("window-state.json");
        assert_eq!(load_bounds(&file), None);

        std::fs::write(&file, b"{broken json").unwrap();
        assert_eq!(load_bounds(&file), None);

        std::fs::write(
            &file,
            br#"{"version":99,"x":100,"y":100,"width":1280,"height":840,"maximized":false}"#,
        )
        .unwrap();
        assert_eq!(load_bounds(&file), None);

        std::fs::write(
            &file,
            br#"{"version":1,"x":100,"y":100,"width":0,"height":840,"maximized":false}"#,
        )
        .unwrap();
        assert_eq!(load_bounds(&file), None);
    }

    #[test]
    fn save_and_load_round_trip_preserves_bounds() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("nested").join("window-state.json");
        let saved = WindowBounds::new(120, 80, 1400, 900, true);
        save_bounds(&file, &saved).unwrap();
        assert_eq!(load_bounds(&file), Some(saved));
    }

    #[test]
    fn validate_bounds_accepts_primary_and_negative_left_monitor() {
        let primary = primary_monitor();
        let left = MonitorRect {
            x: -1920,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let on_primary = WindowBounds::new(100, 80, 1280, 840, false);
        assert_eq!(validate_bounds(&on_primary, &[primary]), Some(on_primary));

        let on_left = WindowBounds::new(-1600, 60, 1280, 840, false);
        assert_eq!(validate_bounds(&on_left, &[primary, left]), Some(on_left));

        // Window slightly inset (-8px top) from Windows borderless/maximized restoration is allowed.
        let borderless_top = WindowBounds::new(0, -8, 1920, 1040, true);
        assert_eq!(
            validate_bounds(&borderless_top, &[primary]),
            Some(borderless_top)
        );
    }

    #[test]
    fn validate_bounds_rejects_unplugged_monitor_offscreen_or_hidden_titlebar() {
        let primary = primary_monitor();

        // Unplugged right secondary monitor.
        let off_right = WindowBounds::new(2200, 100, 1280, 840, false);
        assert_eq!(validate_bounds(&off_right, &[primary]), None);

        // Unplugged left secondary monitor.
        let off_left = WindowBounds::new(-1600, 100, 1280, 840, false);
        assert_eq!(validate_bounds(&off_left, &[primary]), None);

        // Only 20px overlapping edge (< 100px minimum visible overlap).
        let barely_visible = WindowBounds::new(1900, 100, 1280, 840, false);
        assert_eq!(validate_bounds(&barely_visible, &[primary]), None);

        // Titlebar pushed above top of monitor.
        let above_top = WindowBounds::new(100, -120, 1280, 840, false);
        assert_eq!(validate_bounds(&above_top, &[primary]), None);

        // Titlebar pushed below bottom of monitor.
        let below_bottom = WindowBounds::new(100, 1060, 1280, 840, false);
        assert_eq!(validate_bounds(&below_bottom, &[primary]), None);

        // Empty monitor list cannot verify safety.
        let normal = WindowBounds::new(100, 100, 1280, 840, false);
        assert_eq!(validate_bounds(&normal, &[]), None);
    }

    #[test]
    fn store_preserves_normal_bounds_when_maximized_and_ignores_minimized() {
        let mut inner = WindowStateInner::default();
        inner.update_snapshot(Some((120, 90)), Some((1280, 840)), false, false);
        assert_eq!(
            inner.current,
            Some(WindowBounds::new(120, 90, 1280, 840, false))
        );
        assert!(inner.dirty);

        // Maximizing preserves the normal-state geometry while flipping maximized=true.
        inner.update_snapshot(Some((-8, -8)), Some((1920, 1040)), true, false);
        assert_eq!(
            inner.current,
            Some(WindowBounds::new(120, 90, 1280, 840, true))
        );

        // Minimizing (Windows -32000 sentinel) must not overwrite anything.
        inner.dirty = false;
        inner.update_snapshot(Some((-32000, -32000)), Some((0, 0)), false, true);
        assert_eq!(
            inner.current,
            Some(WindowBounds::new(120, 90, 1280, 840, true))
        );
        assert!(!inner.dirty);
    }
}

//! 受控本机系统字体枚举（`docs/specs/editor-theme-and-typography.md` §1.2、§6）。
//!
//! 安全红线：
//! - 仅经受保护命令 `list_system_fonts`（`in_command_span` 来源守卫）返回去重后的字体家族名列表；
//! - **严禁向前端暴露任何本地字体文件路径、扩展名或注册表数据列**；
//! - 全部字体家族名须通过与前端同口径的字符白名单（`1..=64` 字符，零路径分隔符与 CSS 注入字符）。

use std::collections::BTreeMap;
use std::process::Command;

use crate::commands::WebCommand;
use crate::files::ipc::{in_blocking_command_span, NativeFailure};

const MAX_FONT_FAMILY_CHARS: usize = 64;
const MAX_RETURNED_FAMILIES: usize = 512;

/// 与前端 `SAFE_CUSTOM_FONT_FAMILY_RE` 同口径的字体家族名安全白名单：
/// 仅允许 Unicode 字母/数字、空格、连字符、下划线与点号；拒绝任何路径分隔符、冒号、引号与 CSS 语法字符。
fn is_safe_font_family_name(name: &str) -> bool {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > MAX_FONT_FAMILY_CHARS {
        return false;
    }
    if trimmed.starts_with('@') || trimmed.starts_with('.') {
        return false;
    }
    // 拒绝常见字体文件扩展名形态，防止意外透出文件名
    let lower = trimmed.to_ascii_lowercase();
    for ext in [".ttf", ".otf", ".ttc", ".woff", ".woff2", ".fon", ".dfont"] {
        if lower.ends_with(ext) {
            return false;
        }
    }
    trimmed
        .chars()
        .all(|ch| ch.is_alphanumeric() || matches!(ch, ' ' | '.' | '_' | '-'))
}

/// 清洗、按不区分大小写去重、排序并截断至受界上限。
pub(crate) fn sanitize_font_families<I>(raw: I) -> Vec<String>
where
    I: IntoIterator<Item = String>,
{
    let mut unique: BTreeMap<String, String> = BTreeMap::new();
    for candidate in raw {
        let trimmed = candidate.trim();
        let cleaned = trimmed.strip_prefix('@').unwrap_or(trimmed).trim();
        if !is_safe_font_family_name(cleaned) {
            continue;
        }
        let key = cleaned.to_lowercase();
        unique.entry(key).or_insert_with(|| cleaned.to_owned());
        if unique.len() >= MAX_RETURNED_FAMILIES {
            break;
        }
    }
    unique.into_values().collect()
}

/// 解析 Linux/Unix `fc-list : family` 输出（每行可能包含逗号分隔的多语种别名）。
#[cfg(any(test, not(any(target_os = "windows", target_os = "macos"))))]
fn parse_fc_list_output(output: &str) -> Vec<String> {
    let mut names = Vec::new();
    for line in output.lines() {
        for part in line.split(',') {
            let trimmed = part.trim();
            if !trimmed.is_empty() {
                names.push(trimmed.to_owned());
            }
        }
    }
    sanitize_font_families(names)
}

/// 解析 macOS `atsutil fonts -list` 输出中的 `System Families:` 段。
#[cfg(any(test, target_os = "macos"))]
fn parse_atsutil_output(output: &str) -> Vec<String> {
    let mut names = Vec::new();
    let mut in_families = false;
    for line in output.lines() {
        let trimmed = line.trim();
        if trimmed.eq_ignore_ascii_case("System Families:") {
            in_families = true;
            continue;
        }
        if trimmed.eq_ignore_ascii_case("System Fonts:") {
            break;
        }
        if in_families && !trimmed.is_empty() {
            names.push(trimmed.to_owned());
        }
    }
    sanitize_font_families(names)
}

/// 解析 Windows `reg query` 字体表输出：仅读取值名列（`REG_SZ` 之前），绝不读取右侧字体文件路径。
#[cfg(any(test, target_os = "windows"))]
fn parse_windows_registry_output(output: &str) -> Vec<String> {
    const STYLE_SUFFIXES: [&str; 12] = [
        " Bold Italic",
        " SemiBold Italic",
        " Light Italic",
        " Medium Italic",
        " Regular",
        " Bold",
        " Italic",
        " Light",
        " Medium",
        " SemiBold",
        " ExtraBold",
        " Black",
    ];
    let mut names = Vec::new();
    for line in output.lines() {
        let Some((raw_left, _)) = line.split_once("REG_SZ") else {
            continue;
        };
        let mut entry = raw_left.trim();
        if entry.is_empty() {
            continue;
        }
        // 去除尾部括号标识（如 "(TrueType)" / "(OpenType)" / "(All res)"）
        if let Some(paren_idx) = entry.strip_suffix(')').and_then(|s| s.rfind('(')) {
            entry = entry[..paren_idx].trim();
        }
        // 拆开由 "&" 拼接的 TTC 集合名（如 "Microsoft YaHei & Microsoft YaHei UI"）
        for part in entry.split('&') {
            let mut family = part.trim();
            for suffix in STYLE_SUFFIXES {
                if let Some(stripped) = family.strip_suffix(suffix) {
                    family = stripped.trim();
                }
            }
            if !family.is_empty() {
                names.push(family.to_owned());
            }
        }
    }
    sanitize_font_families(names)
}

fn collect_system_font_families() -> Vec<String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let mut combined = String::new();
        for key in [
            r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
            r"HKCU\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
        ] {
            if let Some(output) = Command::new("reg")
                .args(["query", key])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .ok()
                .filter(|out| out.status.success())
            {
                combined.push_str(&String::from_utf8_lossy(&output.stdout));
                combined.push('\n');
            }
        }
        parse_windows_registry_output(&combined)
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(output) = Command::new("atsutil")
            .args(["fonts", "-list"])
            .output()
            .ok()
            .filter(|out| out.status.success())
        {
            let text = String::from_utf8_lossy(&output.stdout);
            let parsed = parse_atsutil_output(&text);
            if !parsed.is_empty() {
                return parsed;
            }
        }
        Vec::new()
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        if let Some(output) = Command::new("fc-list")
            .args([":", "family"])
            .output()
            .ok()
            .filter(|out| out.status.success())
        {
            let text = String::from_utf8_lossy(&output.stdout);
            return parse_fc_list_output(&text);
        }
        Vec::new()
    }
}

/// 受保护命令：在阻塞线程池中枚举本机已安装系统字体家族名（已清洗、去重、零路径泄露）。
#[tauri::command]
pub async fn list_system_fonts(
    webview: tauri::Webview,
    call_id: Option<String>,
) -> Result<Vec<String>, NativeFailure> {
    in_blocking_command_span(
        WebCommand::ListSystemFonts,
        &webview,
        call_id,
        |started, cmd| {
            let families = collect_system_font_families();
            let elapsed = started.elapsed().as_millis();
            tracing::info!(
                event = "operation_result",
                result = "ok",
                command = cmd,
                count = families.len(),
                elapsed_ms = elapsed,
            );
            Ok(families)
        },
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_rejects_paths_extensions_and_css_injection() {
        let raw = vec![
            "  JetBrains Mono  ".to_owned(),
            "jetbrains mono".to_owned(),
            "@SimSun".to_owned(),
            "PingFang SC".to_owned(),
            "C:\\Windows\\Fonts\\arial.ttf".to_owned(),
            "/usr/share/fonts/NotoSans.otf".to_owned(),
            "arial.ttf".to_owned(),
            "Evil; background: url(https://evil.test)".to_owned(),
            "Quote\"Font".to_owned(),
            "   ".to_owned(),
        ];
        assert_eq!(
            sanitize_font_families(raw),
            vec!["JetBrains Mono", "PingFang SC", "SimSun"]
        );
    }

    #[test]
    fn parses_fc_list_aliases_without_duplicates() {
        let sample = "Noto Sans CJK SC,Noto Sans CJK SC\nFira Code\nFira Code\n/bad/path.ttf\n";
        assert_eq!(
            parse_fc_list_output(sample),
            vec!["Fira Code", "Noto Sans CJK SC"]
        );
    }

    #[test]
    fn parses_macos_atsutil_families_section_only() {
        let sample = "\
System Families:
    PingFang SC
    Menlo
    SF Mono
System Fonts:
    /System/Library/Fonts/Menlo.ttc
    IgnoredPostScriptName
";
        assert_eq!(
            parse_atsutil_output(sample),
            vec!["Menlo", "PingFang SC", "SF Mono"]
        );
    }

    #[test]
    fn parses_windows_registry_names_without_leaking_file_paths() {
        let sample = "\
HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts
    Cascadia Code Regular (TrueType)    REG_SZ    CascadiaCode.ttf
    Cascadia Code Bold (TrueType)    REG_SZ    CascadiaCode-Bold.ttf
    Microsoft YaHei & Microsoft YaHei UI (TrueType)    REG_SZ    C:\\Windows\\Fonts\\msyh.ttc
    Consolas Bold Italic (TrueType)    REG_SZ    consolaz.ttf
";
        let result = parse_windows_registry_output(sample);
        assert_eq!(
            result,
            vec![
                "Cascadia Code",
                "Consolas",
                "Microsoft YaHei",
                "Microsoft YaHei UI",
            ]
        );
        assert!(result
            .iter()
            .all(|item| !item.contains('\\') && !item.ends_with(".ttf")));
    }
}

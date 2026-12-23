//! 打印那条命令：授权消费、流程调用与回执装配。
//!
//! **模型**：这一层只管三件事 ✓——**授权怎么消费** ✓、**印到哪里** ✓、**回什么回执** ✓。
//! **授权的生死由共享层决定** ✓ ⇒ ⇒ 这一层只消费它 ✓ ⇒ ⇒ **平台只决定能不能印** ✓ ⇒⇒
//! ⇒ ⇒ **授权怎么算与平台无关** ✓ ⇒ ⇒ **每个平台一样** ✓。
//! **依赖方向**：这一层 → ipc（守卫 ✓ 失败形状 ✓）✓ 与 access（授权 ✓）✓ ⇒ ⇒ **不反过来** ✓。
//! **不归它管**：别的命令 ✓ ⇒ ⇒ 那些在 ipc 里 ✓。

use std::path::Path;

use tauri::Manager;

use crate::commands::WebCommand;
use crate::source_guard;

use super::access::FileAccess;
use super::ipc::{with_command_identity, NativeFailure};

/// 产品形态打印的回执与留证读数。
///
/// **回执与证据是两回事** ✓：回执给调用方（页面）✓，证据进日志 ✓。
/// 字节数、是否提交、临时文件清掉了没有，都是原生侧的观测 ✓——
/// 页面自述证明不了"提交成功才 saved" ✓，原生侧能证明 ✓。
struct PrintReceipt {
    /// 回执：**目标提交成功才是 `saved`** ✓；否则 `not-committed` ✓。
    receipt: &'static str,
    /// 产出的字节数 ✓。
    bytes: u64,
    /// 目标是否已提交 ✓（rename 成功才是提交 ✓）。
    committed: bool,
    /// **临时文件清掉了没有** ✓：提交要么把它改名成目标 ✓，要么删掉它 ✓，
    /// 而删不掉是有可能的 ✓（文件被占着 ✓）——清理的结果也得留证 ✓。
    pdf_temp_removed: bool,
}

/// 打印失败的读数：人读的原因 ✓ + 清理的结果 ✓。
///
/// 原因给页面 ✓（人读 ✓），日志用稳定码 ✓；
/// 清理的结果两边都要 ✓——冻结清单要"超时 → 删除" ✓，
/// 而日志证明不了删没删 ✓。
struct PrintFailureReading {
    /// 人读的原因短语 ✓。
    ///
    /// 默认构建里没人读它 ✓：命令边界只给固定码 ✓（原因不是码 ✓），
    /// 读它的是探针 ✓ ⇒ 而探针的打印路径是 Windows 专属 ✓ ⇒
    /// 于是只有「Windows + 带探针特性」这一种形状里它活着 ✓ ⇒
    /// 与本仓"死代码随平台与特性各占一半"的约定一致 ✓。
    ///
    /// **保持 `allow` 不用 `expect`** ✓：这个 lint 触发与否**取决于构建形状** ✓，
    /// `expect` 会在另一种形状里变成"未兑现" ⇒ ⇒ 构建失败 ✓ ⇒ ⇒ 故只能 `allow` ✓。
    #[cfg_attr(
        not(all(target_os = "windows", feature = "pdf-probe")),
        allow(
            dead_code,
            reason = "只有「Windows + 带探针特性」这一种形状里它活着，其余三种各有一半是死的"
        )
    )]
    reason: String,
    /// 临时文件清掉了没有 ✓。
    pdf_temp_removed: bool,
}

impl From<String> for PrintFailureReading {
    fn from(reason: String) -> Self {
        // 授权没解析出来 ✓：打印压根没开始 ✓，没有临时文件 ✓，也就没有可清的东西 ✓。
        PrintFailureReading {
            reason,
            pdf_temp_removed: true,
        }
    }
}

/// 把一段 HTML 静默打印成 PDF，落到用户在原生保存对话框里选定的目标。
///
/// 目标由 `select_native_save` 的授权给出（key）——**路径只在原生侧可见** ✓（前端拿不到 ✓）。
/// 打印完即释放该授权 ✓（成功失败都释放 ✓）。
/// 回执：**目标提交成功才 saved** ✓；失败时原文件保持不变 ✓。
/// ⇒ ⇒ 用户取消选择目标就是取消 ✓ ⇒ ⇒ 契约 `INV-ART-PDF-2` ✓
/// ⇒ ⇒ 出处：`scripts/check-export-artifacts.ts` ✓ ⇒ ⇒ ⇒④
///
/// 这是 D7 的产品形态入口 ✓；**不接生产 UI** ✓（M9 才接 ✓）。
#[tauri::command]
pub async fn print_native_pdf(
    webview: tauri::Webview,
    call_id: Option<String>,
    app: tauri::AppHandle,
    html: String,
    key: String,
    // **那张纸** ✓ ⇒⇒ 名字要认得 ✓ ⇒⇒ 认不得就不打 ✓ ⇒⇒ 契约 `INV-PAPER-2` ✓ ⇒⇒ ⇒④
    paper_size: Option<String>,
) -> Result<String, NativeFailure> {
    // **走来源守卫** ✓：这个命令写文件 ✓，守卫是本项目唯一的隔离层 ✓。
    // **身份在命令线程取好** ✓（`Webview` 不进阻塞任务 ✓）⇒⇒
    // ⇒⇒ **打印那段分钟级的轮询进阻塞池** ✓（`spawn_blocking` ✓）
    // ⇒⇒ 异步运行时的工作线程不被占住 ✓ ⇒⇒ 其余命令照常进 ✓ ⇒⇒④
    let identity = source_guard::Identity::from_labels(webview.window().label(), webview.label());
    let joined = tauri::async_runtime::spawn_blocking(move || {
        with_command_identity(
            WebCommand::PrintNativePdf,
            &identity,
            call_id.as_deref(),
            |started, cmd| {
                let access = app.state::<FileAccess>();
                let outcome =
                    print_native_pdf_impl(&app, &access, &html, &key, paper_size.as_deref());
                let elapsed = started.elapsed().as_millis();
                match outcome {
                    Ok(receipt) => {
                        if receipt.committed {
                            tracing::info!(
                                event = "operation_result",
                                result = "ok",
                                command = cmd,
                                bytes = receipt.bytes,
                                elapsed_ms = elapsed,
                                committed = receipt.committed,
                                pdf_temp_removed = receipt.pdf_temp_removed,
                            );
                        } else {
                            // 印出来了但没提交成功：原文件还在，**不是 saved** ✓。
                            // 稳定码给证据看 ✓（人读的原因在返回值里 ✓）。
                            tracing::warn!(
                                event = "operation_result",
                                result = "error",
                                command = cmd,
                                reason_code = "print-not-committed",
                                bytes = receipt.bytes,
                                elapsed_ms = elapsed,
                                committed = receipt.committed,
                                pdf_temp_removed = receipt.pdf_temp_removed,
                            );
                        }
                        Ok(receipt.receipt.to_owned())
                    }
                    Err(failure) => {
                        tracing::warn!(
                            event = "operation_result",
                            result = "error",
                            command = cmd,
                            reason_code = "print-failed",
                            reason = %failure.reason,
                            elapsed_ms = elapsed,
                            committed = false,
                            // 清理的结果也留证 ✓：失败路径上的临时文件同样可能删不掉 ✓。
                            pdf_temp_removed = failure.pdf_temp_removed,
                        );
                        // 打印路径的失败原因是**诊断句**（"打印宿主创建失败"）✓，不是机器码 ✓：
                        // 命令边界只给稳定的码 ✓（§3.1：打印路径不在 M4a 的范围 ✓）。
                        // 诊断句留在原生侧 ✓：探针按它取证 ✓（它直接读 impl 的回执 ✓）。
                        Err("print-failed".to_owned())
                    }
                }
            },
        )
    })
    .await;
    match joined {
        Ok(result) => result,
        Err(join) => {
            // **这一支只在阻塞任务崩了才走** ✓：按该命令的失败族给稳定码 ✓，原因留在日志 ✓
            // （span 上下文在阻塞线程身上 ✓，这条平面记录没有它 ✓——按理不可达 ✓）。
            tracing::error!(
                event = "operation_result",
                result = "error",
                command = "print_native_pdf",
                reason_code = "print-failed",
                reason = %join,
                committed = false,
            );
            Err(NativeFailure::from_code("print-failed".to_owned()))
        }
    }
}

/// 取授权里的目标路径。
///
/// **取不到也把授权用掉** ✓：这次尝试已经用过它了 ✓——
/// 否则只读授权会活下来 ✓，"成败都释放"那句话就不成立 ✓。
///
/// **拿只读授权当写授权用，授权同样被用掉** ✓：这不是"没碰它"，是"用错了" ✓——
/// 授权是给这次尝试的 ✓，不是给以后随便什么时候的 ✓。
/// 页面若误传了只读的 key ✓，那个读能力会一并失效 ✓（较狠 ✓，但是有意的 ✓）。
///
/// 只有打印入口这么做 ✓：读入口的授权要活到正常清理 ✓（探针连着读两次 ✓）。
///
/// **打印入口对授权做的事** ✓：**消费它** ✓（误用即作废 ✓ ⇒ ⇒ 在共享层 ✓）⇒ ⇒
/// 打印 ⇒ ⇒ **无论成败都释放** ✓。
///
/// **每个平台一样** ✓ ⇒ ⇒ 这一段不碰平台 ✓ ⇒ ⇒ 可以单测 ✓（整条打印路径不行 ✓
/// ——它要一个 AppHandle ✓）⇒ ⇒ 于是"授权怎么算"这件事**在每个平台上都被断言** ✓。
fn with_print_grant<T>(
    access: &FileAccess,
    key: &str,
    run: impl FnOnce(&Path) -> Result<T, PrintFailureReading>,
) -> Result<T, PrintFailureReading> {
    // 授权里的路径才是目标：前端只知道 key ✓。
    // **授权的消费在共享层** ✓（`FileAccess::path_for_write` ✓）⇒ ⇒
    // 打印路径不再自带一份规则 ✓ ⇒ ⇒ 三条写路径给出同一个结果 ✓ ⇒ ⇒
    // **每个平台一样** ✓（此前没有静默打印能力的平台整条早退 ⇒ ⇒ 授权不被消费 ⇒ ⇒
    // 于是"授权怎么算"这件事又按平台分了 ⇒ ⇒ 同一个错位 ✓ ⇒ ⇒ 现在没有了 ✓）。
    let target = access.path_for_write(key)?;
    let outcome = run(&target);
    // 无论成败都释放授权：目标已定，继续留着没有意义 ✓。
    access.revoke(key);
    outcome
}

/// **那张纸** ✓：**名字要在契约里** ✓ ⇒ ⇒ 认不得就**不猜** ✓ ⇒ ⇒ ⇒④
///
/// **没给就是默认那张** ✓ ⇒ ⇒ 旧的调用方照样能打 ✓ ⇒ ⇒ ⇒④
/// **认不得就报错** ✓ ⇒ ⇒ 不静默换成 A4 ✓ ⇒ ⇒ 产物与预览对不上是最坏的失败 ✓ ⇒ ⇒ ⇒④
fn resolve_paper(name: Option<&str>) -> Result<crate::paper::PaperSize, String> {
    let name = name.unwrap_or("A4");
    crate::paper::size_mm(name).ok_or_else(|| format!("契约里没有那张纸：{name}"))
}

/// 静默打印的实现。**生产构建的一部分** ✓（M9 接入 ✓）。
///
/// **与平台无关的部分都在这里** ✓ ⇒ ⇒ 每个平台的**授权后果一样** ✓ ⇒ ⇒
/// 平台只决定"能不能打印" ✓（`platform::silent_print` ✓）⇒ ⇒ 不决定"授权怎么算" ✓。
fn print_native_pdf_impl(
    app: &tauri::AppHandle,
    access: &FileAccess,
    html: &str,
    key: &str,
    paper_size: Option<&str>,
) -> Result<PrintReceipt, PrintFailureReading> {
    with_print_grant(access, key, |target| {
        // **那张纸先认** ✓ ⇒⇒ 认不得就不打 ✓ ⇒⇒ 不猜 ✓ ⇒⇒ ⇒④
        let paper = resolve_paper(paper_size).map_err(|reason| PrintFailureReading {
            reason,
            pdf_temp_removed: true,
        })?;
        if crate::platform::silent_print::IS_AVAILABLE {
            crate::pdf_print::print_html_to_pdf(app, html, target, paper).map_err(|failure| {
                PrintFailureReading {
                    reason: failure.reason,
                    pdf_temp_removed: failure.pdf_temp_removed,
                }
            })
        } else {
            // **这台机器没有这个能力** ✓ ⇒ ⇒ 明确说没有 ✓（说法只有一处 ✓）⇒ ⇒
            // 目标没被动过 ✓（还没有临时文件 ✓ ⇒ ⇒ 所以没有可清的东西 ✓）。
            Err(PrintFailureReading {
                reason: crate::platform::silent_print::UNAVAILABLE.to_owned(),
                pdf_temp_removed: true,
            })
        }
    })
    .map(|outcome| PrintReceipt {
        receipt: if outcome.committed {
            "saved"
        } else {
            "not-committed"
        },
        bytes: outcome.bytes,
        committed: outcome.committed,
        pdf_temp_removed: outcome.pdf_temp_removed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **那张纸是文档选的那张** ✓ ⇒⇒ 契约 `INV-PAPER-2` ✓ ⇒⇒ ⇒④
    ///
    /// **为什么要有这条** ⇒⇒ 产物与预览必须同一张纸 ⇒⇒ ⇒④
    /// ⇒⇒ ⇒④ 钉死 A4 的时候 ⇒⇒ 选了 A3 的那份产物与预览对不上 ⇒⇒ ⇒④
    /// **出处**：`src-tauri/src/paper.rs` ↔ `engine/src/model/paperSizes.ts` ✓ ⇒⇒ ⇒④
    #[test]
    fn inv_paper_2_the_paper_size_is_the_one_the_contract_knows() {
        // **认得的那张** ⇒⇒ 就是契约里那个尺寸 ✓ ⇒⇒ ⇒④
        let a3 = resolve_paper(Some("A3")).expect("契约里有 A3");
        assert_eq!(a3.width_mm, 297.0);
        assert_eq!(a3.height_mm, 420.0);
        // **没给就是默认那张** ⇒⇒ 旧的调用方照样能打 ✓ ⇒⇒ ⇒④
        assert_eq!(resolve_paper(None).expect("默认是 A4").width_mm, 210.0);
        // **认不得就不猜** ⇒⇒ 不静默换成 A4 ✓ ⇒⇒ ⇒④
        // ⇒⇒ ⇒□ 静默换掉 ⇒⇒ 产物与预览对不上 ⇒⇒ 那是最坏的失败 ✓ ⇒⇒ ⇒④
        assert!(resolve_paper(Some("A9")).is_err());
    }

    #[test]
    fn a_print_attempt_releases_the_grant_whether_it_succeeded_or_not() {
        // **打印入口对授权做的事** ✓：消费 ⇒ ⇒ 打印 ⇒ ⇒ 无论成败都释放 ✓。
        // **每个平台一样** ✓ ⇒ ⇒ 这一条在每个平台上都被断言 ✓（与平台无关 ✓）⇒ ⇒
        // 此前没有静默打印能力的平台整条早退 ⇒ ⇒ 授权不被消费 ⇒ ⇒ 那时这条不成立 ✓。
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("printed.md");
        std::fs::write(&path, b"x").unwrap();
        let access = FileAccess::default();
        let granted = access.grant(path.clone(), true).unwrap();
        let outcome: Result<(), PrintFailureReading> =
            with_print_grant(&access, &granted.key, |_target| {
                Err(PrintFailureReading {
                    reason: "这一次打印失败了".to_owned(),
                    pdf_temp_removed: true,
                })
            });
        assert!(outcome.is_err());
        // 无论成败都释放 ⇒ 授权不再可用 ✓。
        assert_eq!(
            access.path(&granted.key, false).unwrap_err(),
            "unknown-file-key".to_owned()
        );
    }

    #[test]
    fn a_print_attempt_with_a_read_only_grant_never_reaches_the_print() {
        // **误用即作废** ✓ ⇒ ⇒ 只读授权当写授权用 ⇒ ⇒ 这次尝试没有开始 ✓ ⇒ ⇒
        // 但授权**已经被用掉** ✓（与平台无关 ✓）⇒ ⇒ 与另外两条写路径一致 ✓。
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("read-only.md");
        std::fs::write(&path, b"x").unwrap();
        let access = FileAccess::default();
        let granted = access.grant(path.clone(), false).unwrap();
        let mut reached = false;
        let outcome: Result<(), PrintFailureReading> =
            with_print_grant(&access, &granted.key, |_target| {
                reached = true;
                Ok(())
            });
        assert_eq!(
            outcome.unwrap_err().reason,
            "file-capability-mismatch".to_owned()
        );
        assert!(!reached, "这次尝试没有开始");
        assert_eq!(
            access.path(&granted.key, false).unwrap_err(),
            "unknown-file-key".to_owned()
        );
    }
}

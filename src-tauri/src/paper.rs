//! 纸张尺寸 ✓：与页面侧共用同一份契约 ✓ ⇒ ⇒
//!
//! **尺寸本身在契约里** ✓（`docs/contracts/paper-sizes.json` ✓）⇒ ⇒ 页面侧读同一个文件 ✓ ⇒ ⇒ ⇒④
//! ⇒ ⇒ 改一处即两处 ✓ ⇒ ⇒ 不再各写一份 210/297 ✓ ⇒ ⇒ ⇒④
//!
//! **为什么原生侧也要读它** ✓ ⇒ ⇒ 打印设置以**英寸**计 ✓ ⇒ ⇒ 换算的**来源**得是同一张纸 ✓ ⇒ ⇒ ⇒④

use serde_json::Value;

/// 契约那份（跨语言共用 ✓ ⇒ ⇒ 页面侧 `src/core/model/paperSizes.ts` 读同一个文件 ✓ ⇒ ⇒ ⇒④）。
const CONTRACT: &str = include_str!("../../docs/contracts/paper-sizes.json");

/// 一张纸的尺寸 ✓：**毫米** ✓ ⇒ ⇒ 换算由调用方做 ✓ ⇒ ⇒ ⇒④
#[derive(Debug, Clone, Copy)]
pub struct PaperSize {
    pub width_mm: f64,
    pub height_mm: f64,
}

/// 契约里那张纸 ✓ ⇒ ⇒ **认不出的名字没有那张纸** ✓ ⇒ ⇒ 不猜 ✓ ⇒ ⇒ ⇒④
pub fn size_mm(name: &str) -> Option<PaperSize> {
    let value: Value = serde_json::from_str(CONTRACT).ok()?;
    let entry = value.get("sizes")?.get(name)?;
    Some(PaperSize {
        width_mm: entry.get("widthMm")?.as_f64()?,
        height_mm: entry.get("heightMm")?.as_f64()?,
    })
}

/// 毫米 ⇒ ⇒ 英寸 ✓（打印设置以英寸计 ✓）⇒ ⇒ 换算只有这一处 ✓ ⇒ ⇒ ⇒④
pub fn inches(mm: f64) -> f64 {
    mm / 25.4
}

#[cfg(test)]
mod tests {
    /// **契约那份与原生侧那份是同一份** ✓ ⇒ ⇒ ⇒④
    ///
    /// **为什么要有这条** ⇒⇒ 纸张尺寸决定分页、导出产物与打印设置 ⇒⇒ ⇒④
    /// ⇒⇒ ⇒④ 三处各写一份 ⇒⇒ 改了一处就漂 ⇒⇒ ⇒④ ⇒⇒ ⇒④
    /// **出处**：`docs/contracts/paper-sizes.json` ✓ ⇒⇒ ⇒④
    /// ⇒⇒ 契约 `INV-PAPER-1` ✓ ⇒⇒ ⇒④
    #[test]
    fn inv_paper_1_the_paper_sizes_match_the_shared_contract() {
        let a4 = super::size_mm("A4").expect("契约里有 A4");
        assert_eq!(a4.width_mm, 210.0);
        assert_eq!(a4.height_mm, 297.0);
        let a3 = super::size_mm("A3").expect("契约里有 A3");
        assert_eq!(a3.width_mm, 297.0);
        assert_eq!(a3.height_mm, 420.0);
        // **毫米换英寸** ⇒⇒ 210mm 就是 8.2677 英寸 ✓ ⇒⇒ ⇒④
        assert!((super::inches(210.0) - 8.2677165354).abs() < 1e-9);
        // **认不出的名字没有那张纸** ⇒⇒ 不猜 ✓ ⇒⇒ ⇒④
        assert!(super::size_mm("A9").is_none());
    }
}

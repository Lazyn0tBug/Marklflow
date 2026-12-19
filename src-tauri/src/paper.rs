//! 纸张尺寸 ✓：与页面侧各持一份常量 ✓ ⇒ ⇒
//!
//! **常量在代码里** ✓（2026-12-19 起契约 JSON 不进交付物 ✓）⇒ ⇒ 页面侧 `engine/src/model/paperSizes.ts` 同样持常量 ✓ ⇒ ⇒ ⇒④
//! ⇒ ⇒ 契约 `docs/contracts/paper-sizes.json` 是**测试对账基准** ✓ ⇒ ⇒ 两侧常量都被测试盯住 ✓ ⇒ ⇒ ⇒④
//!
//! **为什么原生侧也要有它** ✓ ⇒ ⇒ 打印设置以**英寸**计 ✓ ⇒ ⇒ 换算的**来源**得是同一张纸 ✓ ⇒ ⇒ ⇒④

/// 一张纸的尺寸 ✓：**毫米** ✓ ⇒ ⇒ 换算由调用方做 ✓ ⇒ ⇒ ⇒④
#[derive(Debug, Clone, Copy)]
pub struct PaperSize {
    pub width_mm: f64,
    pub height_mm: f64,
}

/// 契约里那张纸 ✓ ⇒ ⇒ **认不出的名字没有那张纸** ✓ ⇒ ⇒ 不猜 ✓ ⇒ ⇒ ⇒④
pub fn size_mm(name: &str) -> Option<PaperSize> {
    match name {
        "A4" => Some(PaperSize {
            width_mm: 210.0,
            height_mm: 297.0,
        }),
        "A3" => Some(PaperSize {
            width_mm: 297.0,
            height_mm: 420.0,
        }),
        "B5" => Some(PaperSize {
            width_mm: 176.0,
            height_mm: 250.0,
        }),
        _ => None,
    }
}

/// 毫米 ⇒ ⇒ 英寸 ✓（打印设置以英寸计 ✓）⇒ ⇒ 换算只有这一处 ✓ ⇒ ⇒ ⇒④
pub fn inches(mm: f64) -> f64 {
    mm / 25.4
}

#[cfg(test)]
mod tests {
    use serde_json::Value;
    use std::fs;

    /// **两端常量与契约那一份相等** ✓ ⇒ ⇒ 契约 JSON 是对账基准 ✓ ⇒ ⇒ ⇒④
    ///
    /// **为什么要有这条** ⇒⇒ 纸张尺寸决定分页、导出产物与打印设置 ⇒⇒ ⇒④
    /// ⇒⇒ ⇒④ 三处各写一份 ⇒⇒ 改了一处就漂 ⇒⇒ ⇒④ ⇒⇒ ⇒④
    /// **出处**：`docs/contracts/paper-sizes.json` ✓ ⇒⇒ ⇒④
    /// ⇒⇒ 契约 `INV-PAPER-1` ✓ ⇒⇒ ⇒④
    #[test]
    fn inv_paper_1_the_paper_sizes_match_the_shared_contract() {
        // **交付物不带契约 JSON** ⇒⇒ 这里只为对账读仓库文件 ⇒⇒ 生产路径零 JSON ✓ ⇒⇒ ⇒④
        let raw = fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../docs/contracts/paper-sizes.json"
        ))
        .expect("the shared paper-size contract must be readable");
        let value: Value =
            serde_json::from_str(&raw).expect("the shared paper-size contract must be valid json");
        for (name, width, height) in [
            ("A4", 210.0, 297.0),
            ("A3", 297.0, 420.0),
            ("B5", 176.0, 250.0),
        ] {
            let entry = &value["sizes"][name];
            assert_eq!(
                entry["widthMm"].as_f64(),
                Some(width),
                "契约里的 {name} 宽与常量不一致"
            );
            assert_eq!(
                entry["heightMm"].as_f64(),
                Some(height),
                "契约里的 {name} 高与常量不一致"
            );
            let size = super::size_mm(name).expect("常量里有那张纸");
            assert_eq!((size.width_mm, size.height_mm), (width, height));
        }
        // **毫米换英寸** ⇒⇒ 210mm 就是 8.2677 英寸 ✓ ⇒⇒ ⇒④
        assert!((super::inches(210.0) - 8.2677165354).abs() < 1e-9);
        // **认不出的名字没有那张纸** ⇒⇒ 不猜 ✓ ⇒⇒ ⇒④
        assert!(super::size_mm("A9").is_none());
    }
}

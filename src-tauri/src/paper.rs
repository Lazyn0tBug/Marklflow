//! 纸张尺寸 ✓：与页面侧各持一份常量 ✓ ⇒ ⇒
//!
//! **常量在代码里** ✓ ⇒ ⇒ 页面侧 `engine/src/model/paperSizes.ts` 同样持常量 ✓ ⇒ ⇒ ⇒④
//! ⇒ ⇒ `tests/unit/paper-sizes.test.ts` 直接解析本文件与 TS 常量对账 ✓ ⇒ ⇒ ⇒④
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
    /// 内置纸张物理尺寸与毫米换英寸校验（`INV-PAPER-1`；与前端 `PAPER_SIZES` 双向对账由 `tests/unit/paper-sizes.test.ts` 守卫）。
    #[test]
    fn inv_paper_1_the_paper_sizes_match_the_shared_contract() {
        for (name, width, height) in [
            ("A4", 210.0, 297.0),
            ("A3", 297.0, 420.0),
            ("B5", 176.0, 250.0),
        ] {
            let size = super::size_mm(name).expect("常量里有那张纸");
            assert_eq!((size.width_mm, size.height_mm), (width, height));
        }
        assert!((super::inches(210.0) - 8.2677165354).abs() < 1e-9);
        assert!(super::size_mm("A9").is_none());
    }
}

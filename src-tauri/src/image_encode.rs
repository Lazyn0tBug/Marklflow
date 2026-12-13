//! 原生侧的图片编码 ✓ ⇒⇒
//!
//! **模型：PNG 字节 ⇒ ⇒ RGB 像素 ⇒ ⇒ AVIF 字节** ✓ ⇒⇒
//!
//! **实体**：PNG 字节 ✓ ⇒⇒ RGB 像素 ✓ ⇒⇒ AVIF 字节 ✓ ⇒⇒
//! **关系**：只做编码 ✓ ⇒⇒ 不碰文件 ✓ ⇒⇒ 不弹框 ✓ ⇒⇒ 不铸授权 ✓ ⇒⇒
//! **不变量**：编不出来即报错 ✓ ⇒⇒ **不退回 PNG** ✓ ⇒⇒
//! **边界**：不知道页 ✓ ⇒⇒ 不管文件名 ✓ ⇒⇒ 不管保存 ✓ ⇒⇒ ⇒⇒
//! **出处**：设计 §8.6 ✓ ⇒⇒ ⇒⇒
//!
//! **AVIF 在 Rust 侧编码** ✓ ⇒⇒ 应用因此**不含 WASM 编码器** ✓ ⇒⇒ ⇒⇒
//! Web 根走浏览器原生编码器 ✓ ⇒⇒ 两个根各走各自最快的路径 ✓ ⇒⇒ ⇒⇒
//!
//! **输入是 PNG 字节** ✓ ⇒⇒ JS 侧截好的页 ⇒⇒ ⇒⇒
//! **质量取文档设置**（默认 80 ✓）⇒⇒ **速度固定 6** ✓ ⇒⇒ ⇒⇒

use image::codecs::avif::AvifEncoder;
use image::{ExtendedColorType, ImageEncoder};

/// **编码速度档** ✓ ⇒⇒ 固定 6 ✓ ⇒⇒ 桌面应用里用户等几秒可接受 ✓ ⇒⇒
/// （`image` 的 avif 编码器速度范围 1–10 ✓ ⇒⇒ 1 最慢最好 ✓、10 最快最糙 ✓）
const AVIF_SPEED: u8 = 6;

/// **把 PNG 字节编成 AVIF 字节** ✓ ⇒⇒
/// 质量 0–100 ✓ ⇒⇒ 越大越清晰、文件越大 ✓ ⇒⇒ 默认 80 ✓ ⇒⇒ ⇒⇒
#[tauri::command]
pub async fn encode_avif(png: Vec<u8>, quality: u8) -> Result<Vec<u8>, String> {
    encode_avif_bytes(&png, quality)
}

/// **编码本体** ✓ ⇒⇒ 命令那层只搬参数 ✓ ⇒⇒ ⇒⇒
/// **为什么拆开** ✓ ⇒⇒ 这样它**不需要异步运行时**就能测 ✓ ⇒⇒ ⇒⇒
fn encode_avif_bytes(png: &[u8], quality: u8) -> Result<Vec<u8>, String> {
    let decoded = image::load_from_memory_with_format(png, image::ImageFormat::Png)
        .map_err(|error| format!("AVIF 编码：无法读取 PNG：{error}"))?;
    let rgb = decoded.to_rgb8();
    let mut encoded = Vec::new();
    AvifEncoder::new_with_speed_quality(&mut encoded, AVIF_SPEED, quality.min(100))
        .write_image(
            rgb.as_raw(),
            rgb.width(),
            rgb.height(),
            ExtendedColorType::Rgb8,
        )
        .map_err(|error| format!("AVIF 编码失败：{error}"))?;
    Ok(encoded)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 一张 8×8 的 PNG ✓ ⇒⇒ 颜色固定 ✓ ⇒⇒ ⇒⇒
    fn png_bytes() -> Vec<u8> {
        let image = image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(
            8,
            8,
            image::Rgb([12, 34, 56]),
        ));
        let mut out = Vec::new();
        image
            .write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png)
            .expect("写 PNG");
        out
    }

    #[test]
    fn inv_art_avif_1_encodes_png_bytes_into_avif_bytes() {
        let avif = encode_avif_bytes(&png_bytes(), 80).expect("编 AVIF");
        // **AVIF 文件的头** ⇒⇒ `ftyp` 盒 ✓ ⇒⇒ 品牌是 `avif` ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ 契约 `INV-ART-AVIF-1` ✓ ⇒⇒ 出处：`docs/contracts/export-artifacts.json` ✓ ⇒⇒
        // ⇒⇒ ⇒④ 判的是**前 64 字节** ⇒⇒ 与 web 根那一份**同一句契约** ✓ ⇒⇒ ⇒④
        assert!(avif.len() > 12, "编出来太短");
        assert_eq!(&avif[4..8], b"ftyp");
        let head = &avif[..64.min(avif.len())];
        assert!(
            head.windows(4).any(|window| window == b"avif"),
            "前 64 字节里没有 avif 品牌"
        );
    }

    #[test]
    fn inv_art_avif_2_refuses_bytes_that_are_not_a_png() {
        // **不是 PNG 就报错** ⇒⇒ **不退回** ✓ ⇒⇒ ⇒⇒
        // ⇒⇒ 契约 `INV-ART-AVIF-2` ✓ ⇒⇒ 出处：`docs/contracts/export-artifacts.json` ✓ ⇒⇒
        assert!(encode_avif_bytes(b"not a png", 80).is_err());
    }
}

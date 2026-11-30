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
    let decoded = image::load_from_memory_with_format(&png, image::ImageFormat::Png)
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

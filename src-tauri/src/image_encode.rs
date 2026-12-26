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

use std::io::Cursor;

use image::codecs::avif::AvifEncoder;
use image::codecs::png::PngDecoder;
use image::{DynamicImage, ExtendedColorType, ImageDecoder, ImageEncoder};

use crate::commands::WebCommand;
use crate::files::ipc::{in_blocking_command_span, NativeFailure};

/// **编码速度档** ✓ ⇒⇒ 固定 6 ✓ ⇒⇒ 桌面应用里用户等几秒可接受 ✓ ⇒⇒
/// （`image` 的 avif 编码器速度范围 1–10 ✓ ⇒⇒ 1 最慢最好 ✓、10 最快最糙 ✓）
const AVIF_SPEED: u8 = 6;
/// 单页 PNG 输入字节上限（50 MiB，与文件读取上限同量级，防止超大 IPC 载荷）。
const MAX_PNG_INPUT_BYTES: usize = 50 * 1024 * 1024;
/// 单边像素上限与总像素上限（64 MP，在全量解码前按 PNG IHDR 头拦住解压炸弹）。
const MAX_IMAGE_DIMENSION: u32 = 32_768;
const MAX_IMAGE_PIXELS: u64 = 64_000_000;

/// **把 PNG 字节编成 AVIF 字节**（受来源守卫保护，并在阻塞线程池中执行，避免占住异步 worker）。
/// 质量 0–100，越大越清晰、文件越大，默认 80。
#[tauri::command]
pub async fn encode_avif(
    webview: tauri::Webview,
    call_id: Option<String>,
    png: Vec<u8>,
    quality: u8,
) -> Result<Vec<u8>, NativeFailure> {
    in_blocking_command_span(
        WebCommand::EncodeAvif,
        &webview,
        call_id,
        move |started, cmd| {
            let input_bytes = png.len();
            let outcome = encode_avif_bytes(&png, quality);
            let elapsed = started.elapsed().as_millis();
            match outcome {
                Ok(encoded) => {
                    tracing::info!(
                        event = "operation_result",
                        result = "ok",
                        command = cmd,
                        input_bytes = input_bytes,
                        output_bytes = encoded.len(),
                        elapsed_ms = elapsed,
                    );
                    Ok(encoded)
                }
                Err(code) => {
                    tracing::warn!(
                        event = "operation_result",
                        result = "error",
                        command = cmd,
                        reason_code = code.as_str(),
                        input_bytes = input_bytes,
                        elapsed_ms = elapsed,
                    );
                    Err(code)
                }
            }
        },
    )
    .await
}

fn validate_png_dimensions(width: u32, height: u32) -> Result<(), String> {
    if width == 0 || height == 0 {
        return Err("image-invalid".to_owned());
    }
    let pixels = u64::from(width) * u64::from(height);
    if width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || pixels > MAX_IMAGE_PIXELS {
        return Err("image-too-large".to_owned());
    }
    Ok(())
}

/// **编码本体**：纯同步执行逻辑，与命令入口层解耦，便于单测直接验证。
fn encode_avif_bytes(png: &[u8], quality: u8) -> Result<Vec<u8>, String> {
    if png.is_empty() {
        return Err("image-invalid".to_owned());
    }
    if png.len() > MAX_PNG_INPUT_BYTES {
        return Err("image-too-large".to_owned());
    }
    let decoder = PngDecoder::new(Cursor::new(png)).map_err(|_| "image-invalid".to_owned())?;
    let (width, height) = decoder.dimensions();
    validate_png_dimensions(width, height)?;
    let decoded =
        DynamicImage::from_decoder(decoder).map_err(|_| "image-invalid".to_owned())?;
    let rgb = decoded.to_rgb8();
    let mut encoded = Vec::new();
    AvifEncoder::new_with_speed_quality(&mut encoded, AVIF_SPEED, quality.min(100))
        .write_image(
            rgb.as_raw(),
            rgb.width(),
            rgb.height(),
            ExtendedColorType::Rgb8,
        )
        .map_err(|_| "image-encode-failed".to_owned())?;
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
        // ⇒⇒ 契约 `INV-ART-AVIF-1` ✓ ⇒⇒ 出处：`scripts/check-export-artifacts.ts` ✓ ⇒⇒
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
        // ⇒⇒ 契约 `INV-ART-AVIF-2` ✓ ⇒⇒ 出处：`scripts/check-export-artifacts.ts` ✓ ⇒⇒
        assert_eq!(
            encode_avif_bytes(b"not a png", 80),
            Err("image-invalid".to_owned())
        );
    }

    #[test]
    fn rejects_empty_payload_and_oversized_dimensions() {
        assert_eq!(encode_avif_bytes(&[], 80), Err("image-invalid".to_owned()));
        assert_eq!(
            validate_png_dimensions(0, 8),
            Err("image-invalid".to_owned())
        );
        assert_eq!(
            validate_png_dimensions(MAX_IMAGE_DIMENSION + 1, 8),
            Err("image-too-large".to_owned())
        );
        assert_eq!(
            validate_png_dimensions(10_000, 10_000),
            Err("image-too-large".to_owned())
        );
        assert!(validate_png_dimensions(4_000, 16_000).is_ok());
    }
}

//! 纯 Rust 流式 ZIP 归档写入器（PKZIP 2.0 STORED + UTF-8 标志 + IEEE CRC-32）。
//!
//! **模型**：只管两件事 ✓——归档相对路径安全校验 ✓、把条目逐项流式写入任意 `Write` 并收尾
//! 中央目录 ✓；不把整份归档缓存在内存，不依赖 Tauri 或外部压缩 crate（零新依赖 ✓）。
//! **不归它管**：文件授权句柄、本地资源读盘、临时文件原子替换（那些在 `files::archive` ✓）。

use std::collections::HashSet;
use std::io::Write;

/// 单个归档路径的最大 UTF-8 字节长度（与引擎 `ARCHIVE_PATH_MAX_BYTES` 同口径）。
pub(crate) const MAX_ARCHIVE_PATH_BYTES: usize = 1024;
/// 单次归档允许的最大条目数（与引擎 `ARCHIVE_MAX_ENTRIES` 同口径，恒小于 `u16::MAX`）。
pub(crate) const MAX_ARCHIVE_ENTRIES: usize = 4096;

const LOCAL_FILE_HEADER_SIGNATURE: u32 = 0x0403_4b50;
const CENTRAL_DIR_HEADER_SIGNATURE: u32 = 0x0201_4b50;
const END_OF_CENTRAL_DIR_SIGNATURE: u32 = 0x0605_4b50;
const VERSION_NEEDED_PKZIP_20: u16 = 20;
const UTF8_FILENAME_FLAG: u16 = 0x0800;
const COMPRESSION_METHOD_STORED: u16 = 0;
/// 固定 DOS 时间戳（1980-01-01 00:00:00），保证同输入归档字节确定性可复现。
const DETERMINISTIC_DOS_TIME: u16 = 0;
const DETERMINISTIC_DOS_DATE: u16 = 0x0021;
const LOCAL_HEADER_FIXED_LEN: u64 = 30;
const CENTRAL_HEADER_FIXED_LEN: u64 = 46;
const EOCD_FIXED_LEN: u64 = 22;

/// 流式 ZIP 写入失败分类（映射为稳定的原生机器码由 `files::archive` 负责）。
#[derive(Debug)]
pub(crate) enum ZipWriteError {
    InvalidPayload,
    TooLarge,
    Io(std::io::Error),
}

impl From<std::io::Error> for ZipWriteError {
    fn from(error: std::io::Error) -> Self {
        ZipWriteError::Io(error)
    }
}

/// 独立复核归档相对路径（拒绝绝对路径、反斜杠、盘符、空段、`.`/`..` 与控制字符）。
/// 与引擎 `validateArchivePath` 保持 1:1 规则对齐。
pub(crate) fn validate_archive_path(path: &str) -> Result<(), &'static str> {
    if path.is_empty() || path.len() > MAX_ARCHIVE_PATH_BYTES {
        return Err("invalid-archive-path");
    }
    if path.starts_with('/') || path.ends_with('/') || path.contains('\\') {
        return Err("invalid-archive-path");
    }
    if path.bytes().any(|byte| byte <= 0x1f || byte == 0x7f) {
        return Err("invalid-archive-path");
    }
    let mut segments = path.split('/');
    let Some(first) = segments.next() else {
        return Err("invalid-archive-path");
    };
    if first.is_empty() || first == "." || first == ".." || first.contains(':') {
        return Err("invalid-archive-path");
    }
    for segment in segments {
        if segment.is_empty() || segment == "." || segment == ".." {
            return Err("invalid-archive-path");
        }
    }
    Ok(())
}

/// IEEE 802.3 CRC-32 查找表（编译期常量生成，零堆分配）。
const fn build_crc32_table() -> [u32; 256] {
    let mut table = [0u32; 256];
    let mut index = 0usize;
    while index < 256 {
        #[expect(
            clippy::cast_possible_truncation,
            reason = "循环边界严格限制在 0..256，恒可安全转换为 u32"
        )]
        let mut crc = index as u32;
        let mut bit = 0u8;
        while bit < 8 {
            if crc & 1 != 0 {
                crc = (crc >> 1) ^ 0xedb8_8320;
            } else {
                crc >>= 1;
            }
            bit += 1;
        }
        table[index] = crc;
        index += 1;
    }
    table
}

const CRC32_TABLE: [u32; 256] = build_crc32_table();

/// 计算字节切片的 IEEE 802.3 CRC-32 校验和。
pub(crate) fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &byte in bytes {
        let lookup = usize::from(crc.to_le_bytes()[0] ^ byte);
        crc = (crc >> 8) ^ CRC32_TABLE[lookup];
    }
    !crc
}

struct CentralEntry {
    name: Vec<u8>,
    crc32: u32,
    size: u32,
    local_header_offset: u32,
}

/// 流式 ZIP 写入器：每条数据写完即落盘，仅在内存中保留中央目录元数据。
pub(crate) struct StreamingZipWriter<W: Write> {
    writer: W,
    offset: u64,
    central_dir_bytes: u64,
    max_bytes: u64,
    entries: Vec<CentralEntry>,
    seen_paths: HashSet<String>,
}

impl<W: Write> StreamingZipWriter<W> {
    pub(crate) fn new(writer: W, max_bytes: u64) -> Self {
        Self {
            writer,
            offset: 0,
            central_dir_bytes: 0,
            max_bytes,
            entries: Vec::new(),
            seen_paths: HashSet::new(),
        }
    }

    /// 预算剩余可用负载字节数（扣除本条头尾与中央目录固定开销）。
    pub(crate) fn remaining_payload_budget(&self, archive_path: &str) -> u64 {
        let name_len = u64::try_from(archive_path.len()).unwrap_or(u64::MAX);
        let overhead = self
            .offset
            .saturating_add(LOCAL_HEADER_FIXED_LEN)
            .saturating_add(name_len)
            .saturating_add(self.central_dir_bytes)
            .saturating_add(CENTRAL_HEADER_FIXED_LEN)
            .saturating_add(name_len)
            .saturating_add(EOCD_FIXED_LEN);
        self.max_bytes.saturating_sub(overhead)
    }

    /// 校验归档路径、防重名并检查总大小上限，随后将条目直接写入底层输出流。
    pub(crate) fn add_entry(
        &mut self,
        archive_path: &str,
        data: &[u8],
    ) -> Result<(), ZipWriteError> {
        if self.entries.len() >= MAX_ARCHIVE_ENTRIES {
            return Err(ZipWriteError::InvalidPayload);
        }
        validate_archive_path(archive_path).map_err(|_| ZipWriteError::InvalidPayload)?;
        let normalized_key = archive_path.to_ascii_lowercase();
        if !self.seen_paths.insert(normalized_key) {
            return Err(ZipWriteError::InvalidPayload);
        }

        let name_bytes = archive_path.as_bytes();
        let name_len_u16 =
            u16::try_from(name_bytes.len()).map_err(|_| ZipWriteError::InvalidPayload)?;
        let name_len_u64 = u64::from(name_len_u16);
        let data_len_u32 = u32::try_from(data.len()).map_err(|_| ZipWriteError::TooLarge)?;
        let data_len_u64 = u64::from(data_len_u32);
        let local_header_offset =
            u32::try_from(self.offset).map_err(|_| ZipWriteError::TooLarge)?;

        let next_offset = self
            .offset
            .checked_add(LOCAL_HEADER_FIXED_LEN)
            .and_then(|v| v.checked_add(name_len_u64))
            .and_then(|v| v.checked_add(data_len_u64))
            .ok_or(ZipWriteError::TooLarge)?;
        let next_cd_bytes = self
            .central_dir_bytes
            .checked_add(CENTRAL_HEADER_FIXED_LEN)
            .and_then(|v| v.checked_add(name_len_u64))
            .ok_or(ZipWriteError::TooLarge)?;
        let projected_total = next_offset
            .checked_add(next_cd_bytes)
            .and_then(|v| v.checked_add(EOCD_FIXED_LEN))
            .ok_or(ZipWriteError::TooLarge)?;
        if projected_total > self.max_bytes {
            return Err(ZipWriteError::TooLarge);
        }

        let checksum = crc32(data);
        self.writer
            .write_all(&LOCAL_FILE_HEADER_SIGNATURE.to_le_bytes())?;
        self.writer
            .write_all(&VERSION_NEEDED_PKZIP_20.to_le_bytes())?;
        self.writer.write_all(&UTF8_FILENAME_FLAG.to_le_bytes())?;
        self.writer
            .write_all(&COMPRESSION_METHOD_STORED.to_le_bytes())?;
        self.writer
            .write_all(&DETERMINISTIC_DOS_TIME.to_le_bytes())?;
        self.writer
            .write_all(&DETERMINISTIC_DOS_DATE.to_le_bytes())?;
        self.writer.write_all(&checksum.to_le_bytes())?;
        self.writer.write_all(&data_len_u32.to_le_bytes())?;
        self.writer.write_all(&data_len_u32.to_le_bytes())?;
        self.writer.write_all(&name_len_u16.to_le_bytes())?;
        self.writer.write_all(&0u16.to_le_bytes())?;
        self.writer.write_all(name_bytes)?;
        self.writer.write_all(data)?;

        self.offset = next_offset;
        self.central_dir_bytes = next_cd_bytes;
        self.entries.push(CentralEntry {
            name: name_bytes.to_vec(),
            crc32: checksum,
            size: data_len_u32,
            local_header_offset,
        });
        Ok(())
    }

    /// 写出中央目录与 EOCD 记录并刷盘，返回归档总字节数。
    pub(crate) fn finish(mut self) -> Result<u64, ZipWriteError> {
        if self.entries.is_empty() {
            return Err(ZipWriteError::InvalidPayload);
        }
        let cd_offset = u32::try_from(self.offset).map_err(|_| ZipWriteError::TooLarge)?;
        let cd_size = u32::try_from(self.central_dir_bytes).map_err(|_| ZipWriteError::TooLarge)?;
        let entry_count =
            u16::try_from(self.entries.len()).map_err(|_| ZipWriteError::InvalidPayload)?;
        let total_size = self
            .offset
            .checked_add(self.central_dir_bytes)
            .and_then(|v| v.checked_add(EOCD_FIXED_LEN))
            .ok_or(ZipWriteError::TooLarge)?;
        if total_size > self.max_bytes {
            return Err(ZipWriteError::TooLarge);
        }

        for entry in &self.entries {
            let name_len =
                u16::try_from(entry.name.len()).map_err(|_| ZipWriteError::InvalidPayload)?;
            self.writer
                .write_all(&CENTRAL_DIR_HEADER_SIGNATURE.to_le_bytes())?;
            self.writer
                .write_all(&VERSION_NEEDED_PKZIP_20.to_le_bytes())?;
            self.writer
                .write_all(&VERSION_NEEDED_PKZIP_20.to_le_bytes())?;
            self.writer.write_all(&UTF8_FILENAME_FLAG.to_le_bytes())?;
            self.writer
                .write_all(&COMPRESSION_METHOD_STORED.to_le_bytes())?;
            self.writer
                .write_all(&DETERMINISTIC_DOS_TIME.to_le_bytes())?;
            self.writer
                .write_all(&DETERMINISTIC_DOS_DATE.to_le_bytes())?;
            self.writer.write_all(&entry.crc32.to_le_bytes())?;
            self.writer.write_all(&entry.size.to_le_bytes())?;
            self.writer.write_all(&entry.size.to_le_bytes())?;
            self.writer.write_all(&name_len.to_le_bytes())?;
            self.writer.write_all(&0u16.to_le_bytes())?;
            self.writer.write_all(&0u16.to_le_bytes())?;
            self.writer.write_all(&0u16.to_le_bytes())?;
            self.writer.write_all(&0u16.to_le_bytes())?;
            self.writer.write_all(&0u32.to_le_bytes())?;
            self.writer
                .write_all(&entry.local_header_offset.to_le_bytes())?;
            self.writer.write_all(&entry.name)?;
        }

        self.writer
            .write_all(&END_OF_CENTRAL_DIR_SIGNATURE.to_le_bytes())?;
        self.writer.write_all(&0u16.to_le_bytes())?;
        self.writer.write_all(&0u16.to_le_bytes())?;
        self.writer.write_all(&entry_count.to_le_bytes())?;
        self.writer.write_all(&entry_count.to_le_bytes())?;
        self.writer.write_all(&cd_size.to_le_bytes())?;
        self.writer.write_all(&cd_offset.to_le_bytes())?;
        self.writer.write_all(&0u16.to_le_bytes())?;
        self.writer.flush()?;
        Ok(total_size)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crc32_matches_standard_ieee_vector() {
        assert_eq!(crc32(b"123456789"), 0xcbf4_3926);
        assert_eq!(crc32(b""), 0x0000_0000);
    }

    #[test]
    fn validate_archive_path_accepts_posix_relative_and_rejects_traversal() {
        assert!(validate_archive_path("document.md").is_ok());
        assert!(validate_archive_path("assets/abc123.png").is_ok());
        assert!(validate_archive_path("文档_001.png").is_ok());

        for bad in [
            "",
            "/etc/passwd",
            "assets/",
            "../secret.txt",
            "assets/../secret.txt",
            "./document.md",
            "assets//a.png",
            "assets\\a.png",
            "C:foo.txt",
            "C:/foo.txt",
            "bad\0name.txt",
            "bad\nname.txt",
        ] {
            assert!(
                validate_archive_path(bad).is_err(),
                "expected invalid path to be rejected: {bad:?}"
            );
        }
    }

    #[test]
    fn writer_emits_valid_pkzip_structure_with_utf8_flag_and_rejects_duplicates() {
        let mut out = Vec::new();
        let mut writer = StreamingZipWriter::new(&mut out, 1024 * 1024);
        writer.add_entry("document.md", b"# Hello").unwrap();
        writer
            .add_entry("assets/图表_001.png", &[0x89, b'P', b'N', b'G'])
            .unwrap();
        // 大小写折叠重名拒绝。
        assert!(matches!(
            writer.add_entry("Document.md", b"dup"),
            Err(ZipWriteError::InvalidPayload)
        ));
        let total = writer.finish().unwrap();
        assert_eq!(total, u64::try_from(out.len()).unwrap());
        // Local File Header 签名与 UTF-8 标志位。
        assert_eq!(&out[0..4], &LOCAL_FILE_HEADER_SIGNATURE.to_le_bytes());
        assert_eq!(&out[6..8], &UTF8_FILENAME_FLAG.to_le_bytes());
        // End of Central Directory 签名与条目数 = 2。
        let eocd_start = out.len() - 22;
        assert_eq!(
            &out[eocd_start..eocd_start + 4],
            &END_OF_CENTRAL_DIR_SIGNATURE.to_le_bytes()
        );
        assert_eq!(&out[eocd_start + 8..eocd_start + 10], &2u16.to_le_bytes());
        assert_eq!(&out[eocd_start + 10..eocd_start + 12], &2u16.to_le_bytes());
    }

    #[test]
    fn writer_enforces_total_byte_cap_and_rejects_empty_archive() {
        let mut empty_out = Vec::new();
        let empty_writer = StreamingZipWriter::new(&mut empty_out, 1024);
        assert!(matches!(
            empty_writer.finish(),
            Err(ZipWriteError::InvalidPayload)
        ));

        let mut capped_out = Vec::new();
        let mut capped_writer = StreamingZipWriter::new(&mut capped_out, 128);
        assert!(matches!(
            capped_writer.add_entry("big.bin", &[0u8; 200]),
            Err(ZipWriteError::TooLarge)
        ));
    }
}

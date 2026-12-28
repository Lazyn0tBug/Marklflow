//! 文件通道：门面。
//!
//! **模型**：这一层**把子模块的东西按既有路径重新导出** ✓ ⇒ ⇒ **外部那条路径不变** ✓；
//! **留着两端共用的限额** ✓ ⇒ ⇒ 那是与前端共用的那份契约 ✓。
//! **依赖方向**：门面 → access / io / ipc / pdf ✓ ⇒ ⇒ 那四层不反过来依赖门面 ✓。
//! **不归它管**：授权怎么记 ✓、字节怎么读写 ✓、命令怎么接线 ✓ ⇒ ⇒ 那些在子模块里 ✓。

mod access;
mod bindings;
mod io;
mod resource;
// **命令模块对 crate 根可见** ✓ ⇒ ⇒ `generate_handler!` 要在**命令自己那一层**
// **找到宏生成的隐藏符号** ✓ ⇒ ⇒ 那条路径不能藏在门面后面 ✓ ⇒⇒
// ⇒ ⇒ **这两个模块是 crate 可见的** ✓ ⇒ ⇒ access 与 io 不需要 ✓ ⇒ ⇒ 它们仍是私有的 ✓。
pub(crate) mod archive;
pub(crate) mod ipc;
pub(crate) mod pdf;

// **重导出只留真有人用的** ✓ ⇒ ⇒ 没有用的那一半**不留** ✓ ⇒⇒
// ⇒ ⇒ **编译器会指着没用的那个说** ✓ ⇒ ⇒ 留着就得压掉一条告警 ✓ ⇒ ⇒ 不压 ✓。
// **命令函数不在这里** ✓ ⇒ ⇒ `generate_handler!` 要在**命令自己那一层**找宏生成的隐藏符号 ✓
// ⇒ ⇒ 那条路径**过不了重导出** ✓ ⇒ ⇒ 注册表直接写 `files::ipc::…` ✓ ⇒ ⇒ **命令名一个字没变** ✓。
pub use access::FileAccess;
pub use ipc::{grant_dropped, DroppedFiles};

pub const READ_LIMIT: u64 = 50 * 1024 * 1024;
pub const WRITE_LIMIT: usize = 100 * 1024 * 1024;
/// **单次引用资源读取的上限** ✓：与资产管线"单项 10MiB"是同一个数 ✓
/// （设计《本地资源支持》§5 的预算 ✓）⇒⇒ 契约里也有它 ✓ ⇒⇒ 测试盯住相等 ✓。
pub const RESOURCE_READ_LIMIT: u64 = 10 * 1024 * 1024;

/// 两端共用的 UTF-8 / BOM 测试样本夹具（`tests/fixtures/file-read-cases.json`）。
#[cfg(test)]
pub(super) fn shared_file_read_cases() -> serde_json::Value {
    let raw = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../tests/fixtures/file-read-cases.json"
    ))
    .expect("the shared file-read test fixture must be readable");
    serde_json::from_str(&raw).expect("the shared file-read test fixture must be valid json")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 原生侧读写字节上限保持明确常量（与前端 `limits.ts` 的双向对账由 `tests/unit/file-read-cases.test.ts` 守卫）。
    #[test]
    fn the_limits_match_the_expected_byte_caps() {
        assert_eq!(READ_LIMIT, 50 * 1024 * 1024);
        assert_eq!(WRITE_LIMIT, 100 * 1024 * 1024);
        assert_eq!(RESOURCE_READ_LIMIT, 10 * 1024 * 1024);
    }
}

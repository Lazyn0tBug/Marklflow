//! 文件通道：门面。
//!
//! **模型**：这一层**把子模块的东西按既有路径重新导出** ✓ ⇒ ⇒ **外部那条路径不变** ✓；
//! **留着两端共用的限额** ✓ ⇒ ⇒ 那是与前端共用的那份契约 ✓。
//! **依赖方向**：门面 → access / io / ipc / pdf ✓ ⇒ ⇒ 那四层不反过来依赖门面 ✓。
//! **不归它管**：授权怎么记 ✓、字节怎么读写 ✓、命令怎么接线 ✓ ⇒ ⇒ 那些在子模块里 ✓。

mod access;
mod io;
mod resource;
// **命令模块对 crate 根可见** ✓ ⇒ ⇒ `generate_handler!` 要在**命令自己那一层**
// **找到宏生成的隐藏符号** ✓ ⇒ ⇒ 那条路径不能藏在门面后面 ✓ ⇒⇒
// ⇒ ⇒ **这两个模块是 crate 可见的** ✓ ⇒ ⇒ access 与 io 不需要 ✓ ⇒ ⇒ 它们仍是私有的 ✓。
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

/// **两端共用的那份契约** ✓（`docs/contracts/file-read.json` ✓）。
#[cfg(test)]
pub(super) fn shared_contract() -> serde_json::Value {
    let raw = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../docs/contracts/file-read.json"
    ))
    .expect("the shared file-read contract must be readable");
    serde_json::from_str(&raw).expect("the shared file-read contract must be valid json")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **两个上限与契约相等** ✓。
    ///
    /// **原生侧各有一份常量** ✓ ⇒ ⇒ 契约是那一份事实 ✓ ⇒ ⇒ 这里盯住它 ✓
    /// ⇒ ⇒ 改契约而忘了改这边 ⇒ ⇒ **红** ✓（§5.1 ✓：两端不会给出不同的可导入集合 ✓）。
    #[test]
    fn the_limits_match_the_shared_contract() {
        let contract = shared_contract();
        assert_eq!(
            contract["limits"]["importBytes"].as_u64(),
            Some(READ_LIMIT),
            "the import limit must match the shared contract"
        );
        assert_eq!(
            contract["limits"]["nativeWriteBytes"].as_u64(),
            Some(WRITE_LIMIT as u64),
            "the native write limit must match the shared contract"
        );
        assert_eq!(
            contract["limits"]["resourceReadBytes"].as_u64(),
            Some(RESOURCE_READ_LIMIT),
            "the resource read limit must match the shared contract"
        );
    }
}

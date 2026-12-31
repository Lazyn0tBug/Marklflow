//! 授权层：授权、文件引用、摘要与绑定状态。
//!
//! **模型**：这里拥有三条事实 ✓——**应用手上是哪个文件** ✓、**那一版是什么** ✓、**能做什么** ✓；
//! 路径只在这一层可见 ✓ ⇒ ⇒ 前端只拿得到不透明的 key ✓。
//! **依赖方向**：这一层 → `io`（写回要落字节）✓ ⇒ ⇒ `io` 不反过来依赖这一层 ✓。
//! **不归它管**：命令怎么接线 ✓、字节怎么解码 ✓ ⇒ ⇒ 那些在 mod 与 io 里 ✓。
//!
//! **暂缓项终态（2026-12-23 决议）** ✓：**文件引用映射回收**与**跨进程锁协议**决定不做 ✓
//! ⇒ ⇒ 映射每会话几十条封顶、进程退出即清零 ✓；写授权消费式（用一次即焚 ✓）⇒⇒
//! ⇒ ⇒ 并发写同一文件的风险由**写前重检的乐观协议**兜住 ✓（refuse/conflict 那一族测试 ✓）
//! ⇒ ⇒ 锁反而引入孤儿锁与网络文件系统的故障面 ✓ ⇒⇒④
//! **重启条件**：长会话批量文件处理或安全评审点名 stale grant（回收 ✓）；
//! 出现共享同一批文件的第二进程，如后台同步守护（锁 ✓）。

use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use super::bindings::{self, PersistedBinding};
use super::io::{commit_bytes_with_limit, io_error, target_fingerprint_with_limit};
use super::READ_LIMIT;

/// **规范名** ✓：canonicalize 解析符号链接与相对分量 ✓（§3.3 ✓）。
///
/// **文件还不存在时**（另存为选中的目标 ✓）⇒ ⇒ canonicalize 整个路径会失败 ✓
/// ⇒ ⇒ 那就**规范化它的父目录**再接上文件名 ✓ ⇒ ⇒ 与它稍后存在时得到的是同一个名字 ✓
/// ⇒ ⇒ **同一个文件始终是同一个引用** ✓ ⇒ ⇒ 再次打开它聚焦那个文档 ✓（M5-5 ✓）。
pub(super) fn canonical_name(path: &Path) -> PathBuf {
    match std::fs::canonicalize(path) {
        Ok(canonical) => canonical,
        Err(_) => match (path.parent(), path.file_name()) {
            (Some(parent), Some(name)) => match std::fs::canonicalize(parent) {
                Ok(parent) => parent.join(name),
                Err(_) => path.to_path_buf(),
            },
            _ => path.to_path_buf(),
        },
    }
}

/// **一个路径所在的目录** ✓：规范化它 ✓ ⇒ ⇒ 两边都规范化过 ⇒ ⇒ 比的是同一个目录 ✓。
///
/// 引用资源读取也拿它做**基准目录** ✓（设计《本地资源支持》§5 ✓）：
/// 目录授权从文件授权派生 ✓ ⇒⇒ 随文件授权生灭 ✓。
pub(super) fn directory_of(path: &Path) -> PathBuf {
    match path.parent() {
        Some(parent) => std::fs::canonicalize(parent).unwrap_or_else(|_| parent.to_path_buf()),
        None => PathBuf::new(),
    }
}

#[derive(Default)]
pub struct FileAccess {
    grants: Mutex<HashMap<String, Grant>>,
    /// 规范名 → 随机 token（§3.3）：同一文件在本次进程内被多次选中，token 相同 ✓。
    references: Mutex<HashMap<PathBuf, String>>,
    /// 持久化绑定账本路径（桌面运行期在 setup 装配；默认 None 为纯内存，不触碰用户目录）。
    ledger_path: Mutex<Option<PathBuf>>,
}
struct Grant {
    path: PathBuf,
    writable: bool,
    /// **应用手上是哪个版本** ✓：读进来或写出去那一刻的字节摘要 ✓（§3.4 ✓）。
    ///
    /// **摘要只存在原生侧** ✓ ⇒ ⇒ 应用侧拿不到值 ✓ ⇒ ⇒ 只问一句 ✓
    /// ⇒ ⇒ 这就是 `detect_native_target` 回答的那句 ✓。
    digest: Option<String>,
    /// **用户看到的那一版** ✓：原生侧在**报告冲突那一刻**看到的摘要 ✓（§6.1 ✓）。
    ///
    /// **覆盖写回拿它当基准** ✓ ⇒ ⇒ 用户点确认之后目标又变了 ⇒ ⇒ 不写它 ⇒ ⇒ 重新提示 ✓。
    ///
    /// **这不是令牌** ✓ ⇒ ⇒ 没有签发、消费、失效 ✓ ⇒ ⇒ 只是"上次看到的那一版"这一条事实 ✓
    /// ⇒ ⇒ 下次报告冲突就把它覆盖掉 ✓ ⇒ ⇒ 用户取消与重新关联都不必单独撤销 ✓。
    seen_digest: Option<String>,
    /// 已持久化的工作区文档 id：读写刷新摘要时同步落盘，不让摘要与账本漂移。
    document_id: Option<String>,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectedFile {
    /// 授权的标识 ✓：**路径不在这里** ✓（前端只拿得到 key ✓）。
    pub(crate) key: String,
    /// 选中的文件名 ✓（展示用 ✓；不是完整路径 ✓）。
    ///
    /// **门面这一层要读它** ✓ ⇒ ⇒ 命令层的用例要核对展示的名字 ✓ ⇒ ⇒
    /// ⇒ ⇒ **它在本模块外可见** ✓ ⇒ ⇒ **但完整路径仍只在这里** ✓。
    pub(super) name: String,
    /// 选中文件的字节数 ✓（打开时读的文件大小 ✓；新建的文件是 0 ✓）。
    size: u64,
    /// 文件引用（会话内）✓：同一文件在本次进程内被多次选中，token 相同 ✓（§3.3）。
    /// 只用于**归属与聚焦** ✓；同步永远按授权里的实际路径执行 ✓。
    pub(crate) reference: String,
}

/// 启动或重开侧栏文档时恢复出的本地文件关联。
///
/// 仅包含不透明句柄、文件引用与展示元数据；**绝不暴露真实路径与磁盘摘要**。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoredBinding {
    pub document_id: String,
    pub key: String,
    pub name: String,
    pub size: u64,
    pub reference: String,
    pub source_format: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_synced_revision: Option<u64>,
    pub target_present: bool,
}

/// **目标现在是什么状态** ✓：**一个封闭的小集合** ✓（§6.1 ✓）。
///
/// **原生侧只做检测与归类** ✓ ⇒ ⇒ **处理在应用侧按状态选** ✓ ⇒ ⇒
/// **两件事分开** ✓ ⇒ ⇒ **不是每个状态各写一堆逻辑** ✓ ⇒ ⇒
/// **一处分类，一处处理** ✓。
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TargetStatus {
    /// **在、还是那一版、写进去了** ✓ ⇒ ⇒ 这一次成了 ✓。
    Ready,
    /// **在、但被外部改过** ✓ ⇒ ⇒ **冲突** ✓ ⇒ ⇒ 交给用户决定 ✓（§6.1 ✓）。
    Changed,
    /// **不在了** ✓ ⇒ ⇒ **提示是否继续** ✓（§6.1 ✓）。
    Missing,
    /// **在、但写不进去** ✓（没权限 ✓ / 被占用 ✓）⇒ ⇒ **提示是否另存** ✓（§6.1 ✓）。
    Unwritable,
    /// **授权没了** ✓（句柄失效 ✓）⇒ ⇒ **与不可写同一支** ✓ ⇒ ⇒ 提示是否另存 ✓。
    Invalid,
}

impl TargetStatus {
    /// **这个名字** ✓：**线上只有一处事实** ✓ ⇒ ⇒ 日志与页面回传的名字必然一致 ✓。
    pub fn name(self) -> &'static str {
        match self {
            TargetStatus::Ready => "ready",
            TargetStatus::Changed => "changed",
            TargetStatus::Missing => "missing",
            TargetStatus::Unwritable => "unwritable",
            TargetStatus::Invalid => "invalid",
        }
    }
}

/// **这个失败码归到哪个状态** ✓ ⇒ ⇒ **检测在这里归类一次** ✓ ⇒ ⇒
/// 应用侧只按状态选处理 ✓ ⇒ ⇒ **归类与处理分开** ✓。
///
/// **归不进状态的 ⇒ ⇒ 那是真的失败** ✓ ⇒ ⇒ 走失败那条路 ✓ ⇒ ⇒
/// **上限这类要带参数的事实仍然是失败** ✓（§9 ✓）。
fn status_of(code: &str) -> Option<TargetStatus> {
    match code {
        "write-target-changed" => Some(TargetStatus::Changed),
        "native-target-missing" => Some(TargetStatus::Missing),
        "native-permission-denied" => Some(TargetStatus::Unwritable),
        "unknown-file-key" | "file-capability-mismatch" => Some(TargetStatus::Invalid),
        _ => None,
    }
}

/// 内部状态不可用（互斥锁中毒）——不是 IO 失败 ✓。
pub(super) fn internal_error(_: impl std::fmt::Display) -> String {
    "native-internal-failed".into()
}

impl FileAccess {
    /// 装配持久化绑定账本路径（桌面端在 `setup` 中调用一次）。
    pub(crate) fn attach_binding_store(&self, path: PathBuf) {
        if let Ok(mut ledger) = self.ledger_path.lock() {
            *ledger = Some(path);
        }
    }

    #[cfg(test)]
    pub(crate) fn with_binding_store(path: PathBuf) -> Self {
        Self {
            grants: Mutex::new(HashMap::new()),
            references: Mutex::new(HashMap::new()),
            ledger_path: Mutex::new(Some(path)),
        }
    }

    /// **只往账本里种一条关联** ✓（测试专用 ✓）：不经授权表 ✓
    /// ⇒⇒ 精确模拟"关掉标签页之后"的状态 ✓（上下文与授权已放 ✓ 账本条目还在 ✓）。
    #[cfg(test)]
    pub(crate) fn seed_ledger_binding(&self, document_id: &str, path: PathBuf) {
        let ledger_guard = self.ledger_path.lock().map_err(internal_error).unwrap();
        let Some(ledger) = ledger_guard.as_ref() else {
            return;
        };
        let mut entries = bindings::load_bindings(ledger);
        entries.push(PersistedBinding {
            document_id: document_id.to_owned(),
            path,
            source_format: "markdown".to_owned(),
            digest: None,
            last_synced_revision: None,
        });
        bindings::save_bindings(ledger, &entries).unwrap();
    }

    /// 删除文档移入回收站时按文档 ID 解析关联源文件的路径 ✓：
    /// **先授权表、后账本** ✓ ⇒⇒ 活着的绑定与关掉标签页后的绑定给出**同一路径事实** ✓
    /// ⇒⇒ 前端不必持有上下文也能回收 ✓（绑定的事实归账本管 ✓ 不归前端上下文的有无管 ✓）。
    /// **路径不出原生侧** ✓（INV-SYNC-8 ✓）；**没有关联就是 None** ✓
    /// ⇒⇒ 回收站那步无事可做 ✓ 不是失败 ✓（从未关联文件的文档没有回收站预期 ✓）。
    pub(crate) fn bound_document_path(&self, document_id: &str) -> Result<Option<PathBuf>, String> {
        {
            let grants = self.grants.lock().map_err(internal_error)?;
            if let Some(grant) = grants
                .values()
                .find(|grant| grant.document_id.as_deref() == Some(document_id))
            {
                return Ok(Some(grant.path.clone()));
            }
        }
        let ledger_guard = self.ledger_path.lock().map_err(internal_error)?;
        let Some(ledger) = ledger_guard.as_ref() else {
            return Ok(None);
        };
        Ok(bindings::load_bindings(ledger)
            .into_iter()
            .find(|entry| entry.document_id == document_id)
            .map(|entry| entry.path))
    }

    /// 签发授权。生产入口只经由受保护命令；探针在受控初始化里直接调用它铸造受控授权。
    pub(crate) fn grant(&self, path: PathBuf, writable: bool) -> Result<SelectedFile, String> {
        // A name that is not valid UTF-8 is still a usable path: show it lossily
        // instead of failing the whole selection.
        let name = path
            .file_name()
            .map(|s| s.to_string_lossy().into_owned())
            .ok_or("invalid-file-name")?;
        let size = match path.metadata() {
            Ok(meta) if meta.is_file() => meta.len(),
            Ok(_) => return Err("not-a-file".into()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => 0,
            Err(e) => return Err(io_error(&e)),
        };
        let key = uuid::Uuid::new_v4().to_string();
        let reference = self.reference_of(&path)?;
        self.grants.lock().map_err(internal_error)?.insert(
            key.clone(),
            Grant {
                path,
                writable,
                digest: None,
                seen_digest: None,
                document_id: None,
            },
        );
        Ok(SelectedFile {
            key,
            name,
            size,
            reference,
        })
    }
    /// 取授权里的路径。**写必须可写；读时可写蕴含可读** ✓：
    /// 打开用户选中的文件时签发的授权读、写都有 ✓，写回原文件走同一次打开的 key ✓；
    /// 反过来，只读授权不能被当写授权用 ✓（"用错了"不是"没碰它" ✓）。
    pub(super) fn path(&self, key: &str, writable: bool) -> Result<PathBuf, String> {
        let grants = self.grants.lock().map_err(internal_error)?;
        let grant = grants.get(key).ok_or("unknown-file-key")?;
        if writable && !grant.writable {
            return Err("file-capability-mismatch".into());
        }
        Ok(grant.path.clone())
    }
    /// 取授权里的路径并**消费**它 ✓：**所有写路径都走这一处** ✓。
    ///
    /// **能力误用 ⇒ 该授权作废** ✓ ⇒ ⇒ 这条规则**与平台无关** ✓ ⇒ ⇒
    /// 通用写、原文件写回与打印三条路径给出**同一个结果** ✓ ⇒ ⇒
    /// 不因入口或平台不同而不同 ✓（此前只有打印路径作废、另两条不作废 ⇒ ⇒
    /// 同一件事在两个平台上结果不同 ⇒ ⇒ 规则被放在了平台特定的实现下面 ⇒ ⇒
    /// 那是"平台机制与功能语义分层"上的错位 ✓ ⇒ ⇒ 规则搬到共享层 ✓）。
    ///
    /// **为什么误用即作废** ✓：用户选中的文件签发的是**可写**授权 ✓ ⇒ ⇒
    /// 能力不匹配只可能来自**误用** ✓ ⇒ ⇒ 用错就作废 ⇒ ⇒ 不给半有效的授权留位置 ✓。
    ///
    /// **key 不存在时作废是空操作** ✓ ⇒ ⇒ 两种失败可以合在一起处理 ✓。
    /// **与"放掉"不是一回事** ✓：放掉是显式动作 ✓（`release_native_file` ✓）⇒ ⇒
    /// 作废是误用的后果 ✓ ⇒ ⇒ 原因不同、结果相同 ✓（该授权不再可用 ✓）。
    pub(super) fn path_for_write(&self, key: &str) -> Result<PathBuf, String> {
        match self.path(key, true) {
            Ok(path) => Ok(path),
            Err(code) => {
                // **能力误用 ⇒ 该授权不再可用** ✓ ⇒ ⇒ 之后用它做任何操作都得到
                // `unknown-file-key` ✓ ⇒ ⇒ 一个半有效的授权不留 ✓。
                self.revoke(key);
                Err(code)
            }
        }
    }
    /// 文件引用（会话内）：**规范名 → 随机 token** ✓（§3.3）。
    ///
    /// token 是随机的 ✓，不是路径的摘要 ✓：路径熵低 ✓，摘要可被字典枚举还原 ✓，
    /// 等于把"路径不出原生侧"削弱成"需要暴力枚举才能反推" ✓。
    /// 规范化只做操作系统层面的 canonicalize ✓（解析符号链接与相对分量 ✓），
    /// **不做大小写折叠** ✓：大小写不敏感的文件系统上 `A.md` 与 `a.md` 常常是同一个文件 ✓，
    /// 而跨平台的字符串规范化规则本设计明确拒绝制定 ✓。
    fn reference_of(&self, path: &Path) -> Result<String, String> {
        let canonical = canonical_name(path);
        let mut references = self.references.lock().map_err(internal_error)?;
        if let Some(token) = references.get(&canonical) {
            return Ok(token.clone());
        }
        let token = uuid::Uuid::new_v4().to_string();
        references.insert(canonical, token.clone());
        Ok(token)
    }
    /// **这两个授权指向的文件在同一个目录里吗** ✓（§6.2 ✓）。
    ///
    /// **只答是或不是** ✓ ⇒ ⇒ 路径不出原生侧 ✓ ⇒ ⇒ 应用侧不持有路径 ✓（§1.3 ✓、§3.4 ✓）。
    pub(super) fn same_directory(&self, first: &str, second: &str) -> Result<bool, String> {
        let first = self.path(first, false)?;
        let second = self.path(second, false)?;
        Ok(directory_of(&first) == directory_of(&second))
    }
    /// **那个目标还在吗** ✓（§3.1 ✓、§8.2 ✓）。
    ///
    /// **只答是或不是** ✓ ⇒ ⇒ **目标没了 ⇒ ⇒ 回"否"** ✓ ⇒ ⇒ **不是报错** ✓
    /// ⇒ ⇒ 那是**关联还有效吗**的答案 ✓ ⇒ ⇒ **不是写失败的结果** ✓（§8.2 ✓）。
    ///
    /// **别的 IO 失败仍然报错** ✓ ⇒ ⇒ 答不了就答不了 ✓ ⇒ ⇒ **不拿一个猜出来的"否"吓人** ✓。
    pub(super) fn target_present(&self, key: &str) -> Result<bool, String> {
        let path = self.path(key, false)?;
        match std::fs::metadata(&path) {
            Ok(_) => Ok(true),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(io_error(&e)),
        }
    }
    /// 撤销授权。探针用它在受控初始化结束时回收自己的授权；
    /// 正常的 release_native_file 业务清理不受影响。
    pub(crate) fn revoke(&self, key: &str) {
        if let Ok(mut grants) = self.grants.lock() {
            grants.remove(key);
        }
    }
    /// **放掉一个授权** ✓：**显式动作** ✓（`release_native_file` ✓）。
    ///
    /// **与"撤销"不是一回事** ✓：撤销是误用的后果 ✓ ⇒ ⇒ 尽力而为 ✓；
    /// 放掉是调用方的决定 ✓ ⇒ ⇒ **锁中毒要报出来** ✓ ⇒ ⇒ 那不是"授权本来就不存在" ✓。
    pub(super) fn release(&self, key: &str) -> Result<(), String> {
        self.release_keys([key])
    }
    /// **收回一批授权** ✓：某一项失败时把先前签发的那些收回去 ✓。
    ///
    /// **一次锁** ✓ ⇒ ⇒ 与先前那段内联代码一样短 ✓ ⇒ ⇒ 不多几次加锁 ✓。
    pub(super) fn release_all(&self, keys: &[String]) -> Result<(), String> {
        self.release_keys(keys.iter().map(String::as_str))
    }
    /// **收掉这些授权** ✓：**一处实现** ✓ ⇒ ⇒ 一次锁 ✓ ⇒ ⇒ 锁的范围不因批数而变 ✓。
    fn release_keys<'a>(&self, keys: impl IntoIterator<Item = &'a str>) -> Result<(), String> {
        let mut grants = self.grants.lock().map_err(internal_error)?;
        for key in keys {
            grants.remove(key);
        }
        Ok(())
    }
    /// 记下"应用手上是哪个版本" ✓：读进来或写出去那一刻的字节摘要 ✓（§3.4 ✓）。
    ///
    /// **记的是磁盘上那份的摘要** ✓ ⇒ ⇒ 回答"还是那一版吗"时比的是同一件事 ✓。
    ///
    /// **它不动"用户看到的那一版"** ✓ ⇒ ⇒ 那一份只在**报告冲突**时记 ✓
    /// ⇒ ⇒ 没有冲突 ⇒ ⇒ 没有可比的基准 ⇒ ⇒ 覆盖写回复核不了 ⇒ ⇒ 那是内部状态不可用 ✓。
    pub(super) fn record_digest(&self, key: &str, digest: &str) -> Result<(), String> {
        let document_id = {
            let mut grants = self.grants.lock().map_err(internal_error)?;
            let grant = grants.get_mut(key).ok_or("unknown-file-key")?;
            grant.digest = Some(digest.to_owned());
            grant.document_id.clone()
        };
        if let Some(doc_id) = document_id {
            self.sync_persisted_digest(&doc_id, digest);
        }
        Ok(())
    }

    /// 持久化一条文档-本地文件关联（路径与摘要从原生授权取，前端不传路径与摘要）。
    pub(crate) fn persist_binding(
        &self,
        key: &str,
        document_id: &str,
        source_format: &str,
        last_synced_revision: Option<u64>,
    ) -> Result<(), String> {
        if document_id.is_empty() || !bindings::is_valid_source_format(source_format) {
            return Err("native-internal-failed".into());
        }
        let (path, digest) = {
            let mut grants = self.grants.lock().map_err(internal_error)?;
            let grant = grants.get_mut(key).ok_or("unknown-file-key")?;
            grant.document_id = Some(document_id.to_owned());
            (grant.path.clone(), grant.digest.clone())
        };
        let ledger_guard = self.ledger_path.lock().map_err(internal_error)?;
        let Some(ledger) = ledger_guard.as_ref() else {
            return Ok(());
        };
        let target_canonical = canonical_name(&path);
        let mut entries = bindings::load_bindings(ledger);
        entries.retain(|entry| {
            entry.document_id != document_id && canonical_name(&entry.path) != target_canonical
        });
        entries.push(PersistedBinding {
            document_id: document_id.to_owned(),
            path,
            source_format: source_format.to_owned(),
            digest,
            last_synced_revision,
        });
        bindings::save_bindings(ledger, &entries)
    }

    /// 永久移除指定文档的持久化文件关联（删除文档时调用；关闭标签不删账本）。
    pub(crate) fn remove_binding(&self, document_id: &str) -> Result<(), String> {
        {
            let mut grants = self.grants.lock().map_err(internal_error)?;
            for grant in grants.values_mut() {
                if grant.document_id.as_deref() == Some(document_id) {
                    grant.document_id = None;
                }
            }
        }
        let ledger_guard = self.ledger_path.lock().map_err(internal_error)?;
        let Some(ledger) = ledger_guard.as_ref() else {
            return Ok(());
        };
        let mut entries = bindings::load_bindings(ledger);
        let before = entries.len();
        entries.retain(|entry| entry.document_id != document_id);
        if entries.len() != before {
            bindings::save_bindings(ledger, &entries)?;
        }
        Ok(())
    }

    /// 读/写刷新授权摘要时，同步刷新持久化账本中的基线摘要（尽力而为，不阻断用户读写）。
    fn sync_persisted_digest(&self, document_id: &str, digest: &str) {
        let Ok(ledger_guard) = self.ledger_path.lock() else {
            return;
        };
        let Some(ledger) = ledger_guard.as_ref() else {
            return;
        };
        let mut entries = bindings::load_bindings(ledger);
        let mut changed = false;
        for entry in &mut entries {
            if entry.document_id == document_id && entry.digest.as_deref() != Some(digest) {
                entry.digest = Some(digest.to_owned());
                changed = true;
            }
        }
        if !changed {
            return;
        }
        if let Err(code) = bindings::save_bindings(ledger, &entries) {
            tracing::warn!(
                event = "binding_ledger_sync_failed",
                reason_code = code.as_str(),
            );
        }
    }

    /// 启动或重开侧栏文档时，从原生账本恢复匹配文档的文件授权（仅返回不透明句柄与引用）。
    pub(super) fn restore_bindings(
        &self,
        document_ids: &[String],
        prune_missing: bool,
    ) -> Result<Vec<RestoredBinding>, String> {
        let requested: HashSet<&str> = document_ids.iter().map(String::as_str).collect();
        let matched = {
            let ledger_guard = self.ledger_path.lock().map_err(internal_error)?;
            let Some(ledger) = ledger_guard.as_ref() else {
                return Ok(Vec::new());
            };
            let mut entries = bindings::load_bindings(ledger);
            if prune_missing {
                let before = entries.len();
                entries.retain(|entry| requested.contains(entry.document_id.as_str()));
                if entries.len() != before {
                    let saved = bindings::save_bindings(ledger, &entries);
                    if let Err(code) = saved {
                        tracing::warn!(
                            event = "binding_ledger_prune_failed",
                            reason_code = code.as_str(),
                        );
                    }
                }
                entries
            } else {
                entries
                    .into_iter()
                    .filter(|entry| requested.contains(entry.document_id.as_str()))
                    .collect()
            }
        };

        let mut restored = Vec::with_capacity(matched.len());
        for entry in matched {
            let Some(file_name) = entry.path.file_name() else {
                continue;
            };
            let name = file_name.to_string_lossy().into_owned();
            let (target_present, size) = match entry.path.metadata() {
                Ok(meta) if meta.is_file() => (true, meta.len()),
                _ => (false, 0),
            };
            let reference = self.reference_of(&entry.path)?;
            let canonical = canonical_name(&entry.path);
            let key = {
                let mut grants = self.grants.lock().map_err(internal_error)?;
                let existing_key = grants
                    .iter()
                    .find(|(_, grant)| {
                        grant.document_id.as_deref() == Some(entry.document_id.as_str())
                            && canonical_name(&grant.path) == canonical
                    })
                    .map(|(k, _)| k.clone());
                if let Some(existing) = existing_key {
                    existing
                } else {
                    let key = uuid::Uuid::new_v4().to_string();
                    grants.insert(
                        key.clone(),
                        Grant {
                            path: entry.path,
                            writable: true,
                            digest: entry.digest,
                            seen_digest: None,
                            document_id: Some(entry.document_id.clone()),
                        },
                    );
                    key
                }
            };
            restored.push(RestoredBinding {
                document_id: entry.document_id,
                key,
                name,
                size,
                reference,
                source_format: entry.source_format,
                last_synced_revision: entry.last_synced_revision,
                target_present,
            });
        }
        Ok(restored)
    }
    /// **写回去** ✓：**命令体的那一半** ✓ ⇒ ⇒ **能被单测盯住** ✓ ⇒ ⇒
    /// **"写回落到磁盘"这一条因此有自动证据** ✓ ⇒ ⇒ 真机那一次只补剩下的那半 ✓（M5-b4 ✓）。
    ///
    /// **要复核的那一份** ✓：普通写回比"应用手上那一版" ✓、覆盖写回比"用户看到的那一版" ✓
    /// ⇒ ⇒ **原生侧自己取** ✓ ⇒ ⇒ 前端不传期望摘要 ✓（§6.1 ✓）。
    ///
    /// **它答一个状态** ✓ ⇒ ⇒ **归类只有一处** ✓ ⇒ ⇒ 应用侧按状态选处理 ✓（§6.1 ✓）。
    pub(crate) fn write(
        &self,
        key: &str,
        bytes: &[u8],
        overwrite: bool,
        allow_missing: bool,
    ) -> Result<TargetStatus, String> {
        self.write_with_limit(key, bytes, overwrite, allow_missing, READ_LIMIT)
    }

    fn write_with_limit(
        &self,
        key: &str,
        bytes: &[u8],
        overwrite: bool,
        allow_missing: bool,
        fingerprint_limit: u64,
    ) -> Result<TargetStatus, String> {
        self.path_for_write(key)
            .and_then(|path| {
                let expected = self.expected_digest(key, overwrite)?;
                match commit_bytes_with_limit(
                    &path,
                    bytes,
                    Some(&expected),
                    allow_missing,
                    fingerprint_limit,
                ) {
                    Ok(()) => {
                        // **写出去的那份就是应用手上那一版** ✓ ⇒ ⇒ 记下来 ✓ ⇒ ⇒ 之后答"就绪" ✓。
                        self.record_digest(key, &crate::hash::sha256_hex(bytes))?;
                        // **写完了就没有未决的冲突了** ✓ ⇒ ⇒ 丢掉"上次看到的那一版" ✓ ⇒ ⇒ 下次冲突重新记 ✓。
                        self.forget_seen(key)?;
                        Ok(TargetStatus::Ready)
                    }
                    Err(code) => {
                        // **报告冲突的那一刻** ✓ ⇒ ⇒ **把当时看到的那一份记下来** ✓（§6.1 ✓）
                        // ⇒ ⇒ 覆盖写回拿它当基准 ✓ ⇒ ⇒ **这不是令牌** ✓ ⇒ ⇒ 没有签发、消费、失效 ✓
                        // ⇒ ⇒ 只是"上次看到的那一版"这一条事实 ✓ ⇒ ⇒ 下次报告冲突就覆盖它 ✓。
                        if code == "write-target-changed" {
                            if let Ok(observed) =
                                target_fingerprint_with_limit(&path, fingerprint_limit)
                            {
                                let _ = self.remember_seen(key, &observed);
                            }
                        }
                        Err(code)
                    }
                }
            })
            // **归类只有一处** ✓ ⇒ ⇒ 授权没了、目标缺失、权限不足或内容变化统一转为状态 ✓，
            // 其余真失败码原样上抛（§6.1 ✓、§8.2 ✓）。
            .or_else(|code| status_of(&code).ok_or(code))
    }

    /// **这个目标现在是什么状态** ✓（§3.1 ✓、§6.1 ✓）。
    ///
    /// **答案在原生侧给** ✓ ⇒ ⇒ 应用侧既拿不到摘要、也不需要自己比 ✓（§3.4 ✓）。
    /// **它答的是那个集合里的一个** ✓ ⇒ ⇒ **不在了与写不进去也在里面** ✓ ⇒ ⇒
    /// **应用侧按状态选处理** ✓ ⇒ ⇒ **检测与处理分开** ✓ ⇒ ⇒
    /// **那两条分支因此走得到** ✓（§6.1 ✓）。
    ///
    /// **没有记过版本 ⇒ ⇒ 回答不了** ✓ ⇒ ⇒ 那是内部状态不可用 ✓ ⇒ ⇒ 不是"变了" ✓。
    pub(super) fn detect(&self, key: &str) -> Result<TargetStatus, String> {
        self.detect_with_limit(key, READ_LIMIT)
    }

    fn detect_with_limit(&self, key: &str, fingerprint_limit: u64) -> Result<TargetStatus, String> {
        // **归类只有一处** ✓ ⇒ ⇒ 授权没了与写不进去了**也是状态** ✓ ⇒ ⇒ **不是报错** ✓ ⇒ ⇒
        // **应用侧因此走得到那两条分支** ✓（§6.1 ✓、§8.2 ✓）。
        self.detect_target_with_limit(key, fingerprint_limit)
            .or_else(|code| status_of(&code).ok_or(code))
    }

    /// **检测的那一半** ✓：**只回答事实** ✓ ⇒ ⇒ **归类在外面那一层** ✓。
    fn detect_target_with_limit(
        &self,
        key: &str,
        fingerprint_limit: u64,
    ) -> Result<TargetStatus, String> {
        let (path, digest) = {
            let grants = self.grants.lock().map_err(internal_error)?;
            let grant = grants.get(key).ok_or("unknown-file-key")?;
            let digest = grant
                .digest
                .clone()
                .ok_or_else(|| "native-internal-failed".to_string())?;
            (grant.path.clone(), digest)
        };
        // 超出读上限的文件不会整文件读入内存，而是生成有界指纹并记入 seen_digest，
        // 让用户在冲突确认后可以继续覆盖写回，且仍能拦截确认后的二次外部改动。
        let observed = target_fingerprint_with_limit(&path, fingerprint_limit)?;
        if observed == digest {
            // **还是那一版** ⇒ ⇒ **没有未决的冲突** ✓ ⇒ ⇒ 丢掉上次看到的那一版 ✓。
            self.forget_seen(key)?;
            return Ok(TargetStatus::Ready);
        }
        // **报告冲突的那一刻** ✓ ⇒ ⇒ **把当时看到的指纹记下来** ✓（§6.1 ✓）
        // ⇒ ⇒ 覆盖写回拿它当基准 ✓ ⇒ ⇒ **这不是令牌** ✓ ⇒ ⇒ 没有签发、消费、失效 ✓
        // ⇒ ⇒ 只是"上次看到的那一版"这一条事实 ✓ ⇒ ⇒ 下次报告冲突就覆盖它 ✓。
        self.remember_seen(key, &observed)?;
        Ok(TargetStatus::Changed)
    }
    /// **记下"用户看到的那一版"** ✓：报告冲突时看到的那份 ✓（§6.1 ✓）。
    fn remember_seen(&self, key: &str, digest: &str) -> Result<(), String> {
        let mut grants = self.grants.lock().map_err(internal_error)?;
        let grant = grants.get_mut(key).ok_or("unknown-file-key")?;
        grant.seen_digest = Some(digest.to_owned());
        Ok(())
    }
    /// **丢掉"上次看到的那一版"** ✓：冲突已经不存在了 ✓（§6.1 ✓）。
    fn forget_seen(&self, key: &str) -> Result<(), String> {
        let mut grants = self.grants.lock().map_err(internal_error)?;
        let grant = grants.get_mut(key).ok_or("unknown-file-key")?;
        grant.seen_digest = None;
        Ok(())
    }
    /// **写回要复核的那一份** ✓：**两种写回，两个基准** ✓（§6.1 ✓）。
    ///
    /// - **普通写回** ⇒ ⇒ 授权里记的**"应用手上那一版"** ✓ ⇒ ⇒ 拦的是"读进来之后被外部改了" ✓；
    /// - **覆盖写回** ⇒ ⇒ **"用户看到的那一版"** ✓ ⇒ ⇒ 拦的是"用户点确认之后又被改了" ✓。
    ///
    /// **原生侧自己取** ✓ ⇒ ⇒ 前端不传期望摘要 ✓ ⇒ ⇒ 应用侧没有第二份事实会漂 ✓（§3.4 ✓）。
    /// **前端只说"这次是覆盖"** ✓ ⇒ ⇒ **不能选择不复核** ✓ ⇒ ⇒ 两条路都复核 ✓。
    /// **没有记过版本 ⇒ ⇒ 复核不了** ✓ ⇒ ⇒ 那是内部状态不可用 ✓ ⇒ ⇒ 不是"变了" ✓。
    fn expected_digest(&self, key: &str, overwrite: bool) -> Result<String, String> {
        let grants = self.grants.lock().map_err(internal_error)?;
        let grant = grants.get(key).ok_or("unknown-file-key")?;
        let digest = if overwrite {
            // **覆盖写回比"用户看到的那一版"** ✓ ⇒ ⇒ 那是报告冲突时记下的那一份 ✓。
            grant.seen_digest.clone()
        } else {
            // **普通写回比"应用手上那一版"** ✓ ⇒ ⇒ 那是授权里记着的那一份 ✓。
            grant.digest.clone()
        };
        digest.ok_or_else(|| "native-internal-failed".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::super::io::{commit_bytes, read_content};
    use super::*;

    /// **选择载荷的字段两边一致** ✓ ⇒⇒ 跨语言一份事实 ⇒⇒ 两侧各跑一遍 ⇒⇒ ⇒④
    ///
    /// **为什么这条要紧** ⇒⇒ 页面侧是 **严格解析** ⇒⇒ 原生这边多一个字段
    /// ⇒⇒ 页面**整条拒收** ⇒⇒ 导入在真机上坏掉 ⇒⇒ 而那不会在编译期发现 ⇒⇒ ⇒④
    ///
    /// **出处**：`册A A1 契约表（selection-payload）` ✓ ⇒⇒ ⇒④
    /// ⇒⇒ 契约 `INV-SELECT-1` ✓ ⇒⇒ ⇒④
    #[test]
    fn inv_select_1_the_selection_payload_matches_the_shared_contract() {
        // **期望值内联**（2026-12-20 骨架 JSON 终态删除；规则正文见册A A1 契约表）
        let expected: Vec<&str> = vec!["key", "name", "size", "reference"];
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("chosen.md");
        std::fs::write(&path, b"source").unwrap();
        let access = FileAccess::default();
        let selected = access.grant(path, true).expect("签发授权");
        let value = serde_json::to_value(&selected).expect("序列化");
        let actual: Vec<String> = value
            .as_object()
            .expect("载荷是一个对象")
            .keys()
            .cloned()
            .collect();
        let mut expected_sorted = expected.clone();
        expected_sorted.sort();
        let mut actual_sorted = actual.clone();
        actual_sorted.sort();
        assert_eq!(actual_sorted, expected_sorted, "选择载荷的字段两边对不上");
    }

    /// **写回目标的五种状态** ✓ ⇒⇒ 跨语言一份事实 ⇒⇒ 两侧各跑一遍 ⇒⇒ ⇒④
    ///
    /// **为什么要有这道对账** ⇒⇒ 那是**三份手抄的同一件事**（Rust 枚举 ✓、应用侧的类型 ✓、
    /// 应用侧的 zod ✓）⇒⇒ 少改一处不会有人知道 ⇒⇒ ⇒④
    /// ⇒⇒ ⇒④ 这道对账就是那个"有人知道" ✓ ⇒⇒ ⇒④
    ///
    /// **出处**：`册A A3.11（write-back-status）` ✓ ⇒⇒ ⇒④
    #[test]
    fn the_target_statuses_match_the_shared_contract() {
        // **期望值内联**（2026-12-20 骨架 JSON 终态删除；规则正文见册A A3.11）
        let expected: Vec<&str> = vec!["ready", "changed", "missing", "unwritable", "invalid"];
        let actual: Vec<&str> = [
            TargetStatus::Ready,
            TargetStatus::Changed,
            TargetStatus::Missing,
            TargetStatus::Unwritable,
            TargetStatus::Invalid,
        ]
        .iter()
        .map(|status| status.name())
        .collect();
        assert_eq!(actual, expected, "写回状态的两侧名单对不上");
    }

    #[test]
    fn file_keys_enforce_read_write_roles_and_release_revokes_access() {
        let dir = tempfile::tempdir().unwrap();
        let read_path = dir.path().join("read.md");
        let write_path = dir.path().join("write.md");
        std::fs::write(&read_path, b"source").unwrap();
        let access = FileAccess::default();
        // 只读授权：能读，不能写。
        let read = access.grant(read_path.clone(), false).unwrap();
        assert_eq!(access.path(&read.key, false).unwrap(), read_path);
        assert_eq!(
            access.path(&read.key, true).unwrap_err(),
            "file-capability-mismatch"
        );
        // 可写授权：能写，也能读——写回原文件走同一次打开的 key，不必再选一次。
        let write = access.grant(write_path.clone(), true).unwrap();
        assert_eq!(access.path(&write.key, true).unwrap(), write_path);
        assert_eq!(access.path(&write.key, false).unwrap(), write_path);
        access.grants.lock().unwrap().remove(&read.key);
        assert_eq!(
            access.path(&read.key, false).unwrap_err(),
            "unknown-file-key"
        );
    }

    #[test]
    fn detect_answers_ready_until_the_file_changes_underneath() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("version.md");
        std::fs::write(&path, b"first").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        // **没读过 ⇒ ⇒ 答不了** ✓ ⇒ ⇒ 那不是"变了" ✓ ⇒ ⇒ 是内部状态不可用 ✓。
        assert_eq!(
            access.detect(&grant.key).unwrap_err(),
            "native-internal-failed"
        );
        // 读过一次 ⇒ ⇒ 应用手上有了那一版 ✓ ⇒ ⇒ 答"就绪" ✓。
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Ready);
        // **应用外改过** ⇒ ⇒ 答"变了" ✓ ⇒ ⇒ 应用据此提示"已变化" ✓（§5.2 ✓）。
        std::fs::write(&path, b"second").unwrap();
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Changed);
        // **写出去的那份就是应用手上那一版** ✓ ⇒ ⇒ 记下来 ⇒ ⇒ 之后答"就绪" ✓。
        commit_bytes(&path, b"third", None, false).unwrap();
        access
            .record_digest(&grant.key, &crate::hash::sha256_hex(b"third"))
            .unwrap();
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Ready);
        // **不认识的 key** ✓ ⇒ ⇒ **授权没了 ⇒ ⇒ 那是状态** ✓ ⇒ ⇒ **不是报错** ✓ ⇒ ⇒
        // **应用侧因此走得到"提示是否另存"** ✓（§6.1 ✓、§8.2 ✓）。
        assert_eq!(access.detect("not-a-key").unwrap(), TargetStatus::Invalid);
    }

    #[test]
    fn a_missing_target_is_answered_as_a_status_not_as_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("gone.md");
        std::fs::write(&path, b"here").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        std::fs::remove_file(&path).unwrap();
        // **文件没了** ⇒ ⇒ **那是状态** ✓ ⇒ ⇒ **不是报错** ✓ ⇒ ⇒
        // **应用侧因此走得到"目标没了"那一条** ✓ ⇒ ⇒ **不靠失败来表达它** ✓（§6.1 ✓）。
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Missing);
    }

    #[test]
    fn target_present_answers_yes_and_says_no_when_the_file_is_gone() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("there.md");
        std::fs::write(&path, b"here").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        // **在** ⇒ ⇒ 答"是" ✓ ⇒ ⇒ 那是"关联还有效吗"的答案 ✓（§8.2 ✓）。
        assert!(access.target_present(&grant.key).unwrap());
        // **没了** ⇒ ⇒ 答"否" ✓ ⇒ ⇒ **不是报错** ✓ ⇒ ⇒ 那是答案，不是失败 ✓。
        std::fs::remove_file(&path).unwrap();
        assert!(!access.target_present(&grant.key).unwrap());
        // **不认识的 key** ✓ ⇒ ⇒ 稳定码 ✓ ⇒ ⇒ 答不了就答不了 ✓。
        assert_eq!(
            access.target_present("not-a-key").unwrap_err(),
            "unknown-file-key"
        );
    }

    /// **写回前复核** ✓：目标没变 ⇒ ⇒ 写进去 ✓；变了 ⇒ ⇒ **不写它** ✓（§6.1 ✓）。
    #[test]
    fn a_write_is_refused_when_the_target_changed_underneath() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sync.md");
        std::fs::write(&path, b"base").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();

        // **目标还是那一版** ⇒ ⇒ 复核通过 ⇒ ⇒ 写进去 ✓ ⇒ ⇒ 基线跟着更新 ✓。
        let expected = access.expected_digest(&grant.key, false).unwrap();
        commit_bytes(&path, b"draft", Some(&expected), false).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"draft");

        // **应用外改过** ⇒ ⇒ 复核不匹配 ⇒ ⇒ **不写它** ✓ ⇒ ⇒ 文件内容原样 ✓。
        std::fs::write(&path, b"external").unwrap();
        let stale = access.expected_digest(&grant.key, false).unwrap();
        assert_eq!(
            commit_bytes(&path, b"draft again", Some(&stale), false).unwrap_err(),
            "write-target-changed"
        );
        assert_eq!(std::fs::read(&path).unwrap(), b"external");
        // **临时文件不留残骸** ✓ ⇒ ⇒ 目录干净 ✓。
        let leftovers = std::fs::read_dir(dir.path())
            .unwrap()
            .filter_map(Result::ok)
            .filter(|entry| entry.file_name() != "sync.md")
            .count();
        assert_eq!(leftovers, 0);
    }

    /// **目标没了 ⇒ ⇒ 归到"不在"那个状态** ✓ ⇒ ⇒ **不是失败** ✓ ⇒ ⇒ 应用侧按状态选处理 ✓。
    #[test]
    fn a_missing_target_is_a_status_not_a_failure() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("gone.md");
        std::fs::write(&path, b"here").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        std::fs::remove_file(&path).unwrap();
        let expected = access.expected_digest(&grant.key, false).unwrap();
        // **目标没了** ⇒ ⇒ 那个码归到 `missing` ✓ ⇒ ⇒ **不是真失败** ✓。
        let code = commit_bytes(&path, b"draft", Some(&expected), false).unwrap_err();
        assert_eq!(code, "native-target-missing");
        assert_eq!(status_of(&code), Some(TargetStatus::Missing));
        // **真失败归不进状态** ✓ ⇒ ⇒ 上限那一类仍然是失败 ✓（§9 ✓）。
        assert_eq!(status_of("file-too-large"), None);
        assert_eq!(status_of("native-io-failed"), None);
    }

    /// **用户说了继续 ⇒ ⇒ 目标允许不存在** ✓ ⇒ ⇒ **创建它** ✓ ⇒ ⇒ **其余复核照旧** ✓。
    #[test]
    fn an_allowed_missing_target_is_created_and_written() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("recreated.md");
        std::fs::write(&path, b"here").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        // **应用手上是那一版** ✓ ⇒ ⇒ 授权里记着它 ✓ ⇒ ⇒ 之后它没了也还有基准 ✓。
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        std::fs::remove_file(&path).unwrap();
        let expected = access.expected_digest(&grant.key, false).unwrap();
        // **目标不在且不允许** ⇒ ⇒ 不写它 ✓。
        assert_eq!(
            commit_bytes(&path, b"draft", Some(&expected), false).unwrap_err(),
            "native-target-missing"
        );
        assert!(!path.exists());
        // **允许了** ⇒ ⇒ 创建它并写进去 ✓。
        commit_bytes(&path, b"draft", Some(&expected), true).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"draft");
    }

    /// **允许目标不存在也不等于放弃复核** ✓ ⇒ ⇒ 目标还在却变了 ⇒ ⇒ 照样不写它 ✓。
    #[test]
    fn allowing_a_missing_target_does_not_loosen_the_recheck() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("changed.md");
        std::fs::write(&path, b"base").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        std::fs::write(&path, b"external").unwrap();
        let expected = access.expected_digest(&grant.key, false).unwrap();
        // **目标还在但变了** ⇒ ⇒ **允许不存在也不放过它** ✓ ⇒ ⇒ 复核没有变松 ✓。
        assert_eq!(
            commit_bytes(&path, b"draft", Some(&expected), true).unwrap_err(),
            "write-target-changed"
        );
        assert_eq!(std::fs::read(&path).unwrap(), b"external");
    }

    /// **写失败 ⇒ ⇒ 磁盘上那个文件一个字没变** ✓（M5-3 ✓）。
    ///
    /// **走命令体的那一半** ✓ ⇒ ⇒ **不是只在提交那一层验过** ✓ ⇒ ⇒ 临时文件也不留 ✓。
    #[test]
    fn a_refused_write_leaves_the_target_exactly_as_it_was() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("原样.md");
        std::fs::write(&path, b"before").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();

        // **应用外改过** ✓ ⇒ ⇒ 复核不通过 ⇒ ⇒ 答"变了" ✓ ⇒ ⇒ **不是失败** ✓。
        std::fs::write(&path, b"external").unwrap();
        let status = access.write(&grant.key, b"draft", false, false).unwrap();
        assert_eq!(status, TargetStatus::Changed);
        // **磁盘上那个文件一个字没变** ✓ ⇒ ⇒ **就是应用外改过的那一份** ✓。
        assert_eq!(std::fs::read(&path).unwrap(), b"external");
        // **临时文件不留残骸** ✓ ⇒ ⇒ 目录干净 ✓。
        let leftovers = std::fs::read_dir(dir.path())
            .unwrap()
            .filter_map(Result::ok)
            .filter(|entry| entry.file_name() != "原样.md")
            .count();
        assert_eq!(leftovers, 0);
    }

    /// **写回落到磁盘** ✓：**命令体的那一半** ✓ ⇒ ⇒ **磁盘上就是那批字节** ✓
    /// ⇒ ⇒ **写出去的那份成为新的基线** ✓ ⇒ ⇒ **下一句检测答"就绪"** ✓（M5-b4 ✓）。
    #[test]
    fn a_write_lands_on_the_disk_and_becomes_the_new_baseline() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("落盘.md");
        std::fs::write(&path, b"old").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();

        // **写回** ✓ ⇒ ⇒ 答"就绪" ✓ ⇒ ⇒ **落盘了** ✓。
        let status = access
            .write(&grant.key, b"new bytes", false, false)
            .unwrap();
        assert_eq!(status, TargetStatus::Ready);
        // **磁盘上就是那批字节** ✓ ⇒ ⇒ **一个字节都不差** ✓（§6.1 ✓）。
        assert_eq!(std::fs::read(&path).unwrap(), b"new bytes");
        // **写出去的那份成了新的基线** ✓ ⇒ ⇒ 下一句检测答"就绪" ✓ ⇒ ⇒ **不误报冲突** ✓。
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Ready);
    }

    /// **写回的是被冻结的那一份** ✓ ⇒ ⇒ 之后编辑不影响这一次 ✓ ⇒ ⇒
    /// **磁盘上就是那一份** ✓ ⇒ ⇒ **草稿与文件不会差一个按键** ✓（§6.1 ✓、M5-b4 ✓）。
    #[test]
    fn what_lands_on_the_disk_is_the_bytes_that_were_handed_over() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("冻结.md");
        std::fs::write(&path, b"old").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();

        let frozen = "冻结的那一份\n\n第二段".as_bytes();
        access.write(&grant.key, frozen, false, false).unwrap();
        // **磁盘上逐字节就是交出去的那一份** ✓ ⇒ ⇒ 别的什么都没有混进去 ✓。
        assert_eq!(std::fs::read(&path).unwrap(), frozen);
        // **没有 BOM、没有多写** ✓ ⇒ ⇒ 内容与源快照一一对应 ✓。
        assert!(!std::fs::read(&path)
            .unwrap()
            .starts_with(&[0xEF, 0xBB, 0xBF]));
    }

    /// **每个状态归到哪一处** ✓ ⇒ ⇒ **归类只有一处** ✓ ⇒ ⇒ 应用侧按状态选处理 ✓。
    #[test]
    fn every_status_has_one_place_that_classifies_it() {
        assert_eq!(
            status_of("write-target-changed"),
            Some(TargetStatus::Changed)
        );
        assert_eq!(
            status_of("native-target-missing"),
            Some(TargetStatus::Missing)
        );
        assert_eq!(
            status_of("native-permission-denied"),
            Some(TargetStatus::Unwritable)
        );
        assert_eq!(status_of("unknown-file-key"), Some(TargetStatus::Invalid));
        assert_eq!(
            status_of("file-capability-mismatch"),
            Some(TargetStatus::Invalid)
        );
    }

    /// **期望摘要由原生侧取** ✓ ⇒ ⇒ 前端不传 ✓ ⇒ ⇒ 没记过版本就复核不了 ✓。
    #[test]
    fn the_expected_digest_comes_from_the_grant() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("expected.md");
        std::fs::write(&path, b"base").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        // **没记过版本 ⇒ ⇒ 复核不了** ✓ ⇒ ⇒ 那是内部状态不可用 ✓ ⇒ ⇒ 不是"变了" ✓。
        assert_eq!(
            access.expected_digest(&grant.key, false).unwrap_err(),
            "native-internal-failed"
        );
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        // **取到的那份就是磁盘上那一版** ✓ ⇒ ⇒ 与问答用的是同一个比较 ✓。
        assert_eq!(
            access.expected_digest(&grant.key, false).unwrap(),
            content.digest
        );
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Ready);
        // **不认识的 key** ✓ ⇒ ⇒ 稳定码 ✓。
        assert_eq!(
            access.expected_digest("not-a-key", false).unwrap_err(),
            "unknown-file-key"
        );
    }

    /// **报告冲突时记下"用户看到的那一版"** ✓（§6.1 ✓）。
    ///
    /// **只有报告冲突那一次才记** ✓ ⇒ ⇒ 覆盖写回拿它当基准 ✓。
    #[test]
    fn a_reported_conflict_records_the_version_the_user_saw() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("seen.md");
        std::fs::write(&path, b"base").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        // **还没冲突 ⇒ ⇒ 没有"看到的那一版"** ✓ ⇒ ⇒ 覆盖写回复核不了 ✓。
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Ready);
        assert_eq!(
            access.expected_digest(&grant.key, true).unwrap_err(),
            "native-internal-failed"
        );
        // **应用外改过 ⇒ ⇒ 报告冲突** ✓ ⇒ ⇒ **记下当时看到的那一份** ✓。
        std::fs::write(&path, b"external").unwrap();
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Changed);
        assert_eq!(
            access.expected_digest(&grant.key, true).unwrap(),
            crate::hash::sha256_hex(b"external")
        );
        // **那一份与"应用手上那一版"不同** ✓ ⇒ ⇒ 两个基准确实是两件事 ✓。
        assert_ne!(
            access.expected_digest(&grant.key, true).unwrap(),
            access.expected_digest(&grant.key, false).unwrap()
        );
    }

    /// **覆盖写回拿"用户看到的那一版"当基准** ✓（§6.1 ✓）。
    ///
    /// **用户点确认之后目标又变了 ⇒ ⇒ 不写它** ✓ ⇒ ⇒ 重新提示 ✓。
    #[test]
    fn an_overwrite_is_checked_against_the_version_the_user_saw() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("overwrite.md");
        std::fs::write(&path, b"base").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        // **应用外改过 ⇒ ⇒ 报告冲突 ⇒ ⇒ 记下"看到的那一版"** ✓。
        std::fs::write(&path, b"external").unwrap();
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Changed);
        let seen = access.expected_digest(&grant.key, true).unwrap();
        // **目标还是用户看到的那一版 ⇒ ⇒ 复核通过 ⇒ ⇒ 写进去** ✓。
        commit_bytes(&path, b"draft", Some(&seen), false).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"draft");
        // **再改一次 ⇒ ⇒ 重新报告冲突 ⇒ ⇒ 记下新的那一版** ✓。
        std::fs::write(&path, b"external again").unwrap();
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Changed);
        let seen_again = access.expected_digest(&grant.key, true).unwrap();
        assert_eq!(seen_again, crate::hash::sha256_hex(b"external again"));
        // **用户点确认之后目标又变了 ⇒ ⇒ 与"看到的那一版"不符 ⇒ ⇒ 不写它** ✓。
        std::fs::write(&path, b"external third").unwrap();
        assert_eq!(
            commit_bytes(&path, b"draft again", Some(&seen_again), false).unwrap_err(),
            "write-target-changed"
        );
        assert_eq!(std::fs::read(&path).unwrap(), b"external third");
    }

    /// **写回成功 ⇒ ⇒ 冲突没了 ⇒ ⇒ "看到的那一版"丢掉** ✓（§6.1 ✓）。
    #[test]
    fn a_finished_write_clears_the_seen_version() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("cleared.md");
        std::fs::write(&path, b"base").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();
        std::fs::write(&path, b"external").unwrap();
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Changed);
        assert!(access.expected_digest(&grant.key, true).is_ok());
        // **写回去 ⇒ ⇒ 冲突解决** ✓ ⇒ ⇒ 那一版丢掉 ✓ ⇒ ⇒ 下次冲突重新记 ✓。
        let seen = access.expected_digest(&grant.key, true).unwrap();
        commit_bytes(&path, b"draft", Some(&seen), false).unwrap();
        access
            .record_digest(&grant.key, &crate::hash::sha256_hex(b"draft"))
            .unwrap();
        access.forget_seen(&grant.key).unwrap();
        assert_eq!(
            access.expected_digest(&grant.key, true).unwrap_err(),
            "native-internal-failed"
        );
    }

    #[cfg(unix)]
    #[test]
    fn grant_accepts_names_that_are_not_valid_utf8() {
        use std::os::unix::ffi::OsStrExt;
        let dir = tempfile::tempdir().unwrap();
        // The file need not exist: the name is what must survive the round trip.
        let path = dir
            .path()
            .join(std::ffi::OsStr::from_bytes(b"report-\xff.md"));
        let access = FileAccess::default();
        let granted = access.grant(path.clone(), false).unwrap();
        assert!(granted.name.contains('\u{fffd}'));
        assert_eq!(access.path(&granted.key, false).unwrap(), path);
    }

    #[test]
    fn a_grant_used_as_a_write_grant_is_consumed_too() {
        // 只读授权被当成写授权用 → 这次尝试已经用过它了 → 授权不再活着。
        // 否则"成败都释放"那句话在早退路径上不成立。
        // **这条规则在共享层** ✓ ⇒ ⇒ 每个平台跑的是同一条断言 ✓（平台接口契约 §4.2 ✓）。
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("read-only.md");
        std::fs::write(&path, b"x").unwrap();
        let access = FileAccess::default();
        let granted = access.grant(path.clone(), false).unwrap();
        assert_eq!(
            access.path_for_write(&granted.key).unwrap_err(),
            "file-capability-mismatch".to_owned()
        );
        // 授权已被用掉：再取就是 unknown-file-key。
        assert_eq!(
            access.path(&granted.key, false).unwrap_err(),
            "unknown-file-key".to_owned()
        );
    }

    #[test]
    fn the_generic_write_path_consumes_the_grant_the_same_way() {
        // **通用写路径与打印路径给出同一个结果** ✓ ⇒ ⇒ 规则不再只挂在
        // Windows 专属的那条路径上 ✓ ⇒ ⇒ 这条断言在每个平台上都成立 ✓。
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("read-only.md");
        std::fs::write(&path, b"x").unwrap();
        let access = FileAccess::default();
        let granted = access.grant(path.clone(), false).unwrap();
        // **写回路径对外给的是状态** ✓（授权没了 ⇒ ⇒ 那是状态 ⇒ ⇒ 与写不进去同一支 ✓，
        // §6.1 ✓、§8.2 ✓）⇒ ⇒ 不是错误码 ✓ ⇒ ⇒ 规则统一的是**授权的后果** ✓，
        // 对外的呈现仍按各命令的契约 ✓。
        assert_eq!(
            access.write(&granted.key, b"y", false, false).unwrap(),
            TargetStatus::Invalid
        );
        // 授权已被用掉：再取就是 unknown-file-key。
        assert_eq!(
            access.path(&granted.key, false).unwrap_err(),
            "unknown-file-key".to_owned()
        );
    }

    #[test]
    fn the_same_file_gets_the_same_reference_within_the_session() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("same.md");
        std::fs::write(&path, b"x").unwrap();
        let access = FileAccess::default();
        // 同一文件被多次选中：授权不同 ✓，身份相同 ✓（去重与聚焦靠它 ✓）。
        let first = access.grant(path.clone(), true).unwrap();
        let second = access.grant(path.clone(), true).unwrap();
        assert_ne!(first.key, second.key);
        assert_eq!(first.reference, second.reference);
        // 不同的文件是不同的身份。
        let other = dir.path().join("other.md");
        std::fs::write(&other, b"y").unwrap();
        assert_ne!(
            access.grant(other, true).unwrap().reference,
            first.reference
        );
    }

    #[test]
    fn writing_to_a_target_that_does_not_exist_yet_creates_it_and_becomes_the_baseline() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("new.md");
        let access = FileAccess::default();
        // **另存为选中的目标** ✓ ⇒ ⇒ **那个文件还不存在** ✓ ⇒ ⇒ 授权照样签发 ✓（size 0 ✓）。
        let grant = access.grant(path.clone(), true).unwrap();
        assert!(!path.exists());
        // **通用字节写入不复核** ✓ ⇒ ⇒ 那里没有基线 ✓ ⇒ ⇒ 无从复核 ✓ ⇒ ⇒ 直接写进去 ✓（§6.2 ✓）。
        commit_bytes(&path, b"draft", None, false).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"draft");
        // **写出去的那份就是应用手上那一版** ✓ ⇒ ⇒ 记下来 ✓ ⇒ ⇒ 之后答"是" ✓。
        access
            .record_digest(&grant.key, &crate::hash::sha256_hex(b"draft"))
            .unwrap();
        // **新文档初始即已同步** ✓ ⇒ ⇒ 那个授权答"是" ✓ ⇒ ⇒ 基线 = 写出的修订 ✓（§6.2 ✓、M5-5 ✓）。
        assert_eq!(access.detect(&grant.key).unwrap(), TargetStatus::Ready);
    }

    #[test]
    fn two_files_answer_whether_they_are_in_the_same_directory() {
        let dir = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let access = FileAccess::default();
        let first = access.grant(dir.path().join("a.md"), true).unwrap();
        let second = access.grant(dir.path().join("b.md"), true).unwrap();
        let elsewhere = access.grant(other.path().join("c.md"), true).unwrap();
        // **同一个目录** ✓ ⇒ ⇒ 是或不是那一问答"是" ✓（§6.2 ✓）。
        assert!(access.same_directory(&first.key, &second.key).unwrap());
        // **不同的目录** ✓ ⇒ ⇒ 答"不是" ✓ ⇒ ⇒ 应用层据此提示相对引用会失效 ✓。
        assert!(!access.same_directory(&first.key, &elsewhere.key).unwrap());
        // **答不了的问号就是答不了** ✓ ⇒ ⇒ 报那个码 ✓ ⇒ ⇒ 不猜 ✓。
        assert_eq!(
            access
                .same_directory(&first.key, "unknown-key")
                .unwrap_err(),
            "unknown-file-key"
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_file_that_does_not_exist_yet_gets_the_reference_it_will_have() {
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real");
        std::fs::create_dir(&real).unwrap();
        let link = dir.path().join("link");
        std::os::unix::fs::symlink(&real, &link).unwrap();
        let path = link.join("new.md");
        let access = FileAccess::default();
        // **另存为选中的目标** ✓ ⇒ ⇒ **那个文件还不存在** ✓ ⇒ ⇒ 引用先按这个名字记下 ✓。
        let before = access.grant(path.clone(), true).unwrap();
        std::fs::write(real.join("new.md"), b"x").unwrap();
        // 文件写出来之后再打开它 ✓ ⇒ ⇒ **同一个文件** ✓ ⇒ ⇒ **同一个引用** ✓（M5-5 ✓）。
        let after = access.grant(path, true).unwrap();
        assert_eq!(before.reference, after.reference);
    }

    #[cfg(unix)]
    #[test]
    fn a_symbolic_link_shares_the_reference_of_its_target() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("target.md");
        std::fs::write(&target, b"x").unwrap();
        let link = dir.path().join("link.md");
        std::os::unix::fs::symlink(&target, &link).unwrap();
        let access = FileAccess::default();
        // canonicalize 解析符号链接 ⇒ 两条路径指向同一个文件 ⇒ 同一个身份 ✓。
        assert_eq!(
            access.grant(target, true).unwrap().reference,
            access.grant(link, true).unwrap().reference
        );
    }

    #[test]
    fn a_write_grant_is_still_usable_when_it_matches() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("writable.md");
        std::fs::write(&path, b"x").unwrap();
        let access = FileAccess::default();
        let granted = access.grant(path.clone(), true).unwrap();
        assert_eq!(access.path_for_write(&granted.key).unwrap(), path);
    }

    #[test]
    fn persisted_bindings_survive_restart_with_digest_guard_and_opaque_payload() {
        let dir = tempfile::tempdir().unwrap();
        let ledger = dir.path().join("file-bindings.json");
        let note = dir.path().join("note.md");
        std::fs::write(&note, b"# v1").unwrap();

        // 首次会话：打开、读入摘要、持久化关联。
        let first = FileAccess::with_binding_store(ledger.clone());
        let selected = first.grant(note.clone(), true).unwrap();
        let content = read_content(&note).unwrap();
        first.record_digest(&selected.key, &content.digest).unwrap();
        first
            .persist_binding(&selected.key, "doc-1", "markdown", Some(7))
            .unwrap();

        // 模拟应用重启：全新的 FileAccess 仅凭原生账本恢复。
        let second = FileAccess::with_binding_store(ledger.clone());
        let restored = second
            .restore_bindings(&["doc-1".to_owned()], true)
            .unwrap();
        assert_eq!(restored.len(), 1);
        let item = &restored[0];
        assert_eq!(item.document_id, "doc-1");
        assert_eq!(item.name, "note.md");
        assert_eq!(item.source_format, "markdown");
        assert_eq!(item.last_synced_revision, Some(7));
        assert!(item.target_present);
        // 载荷严格不泄露路径与摘要。
        let json = serde_json::to_value(item).unwrap();
        assert!(json.get("path").is_none());
        assert!(json.get("digest").is_none());

        // 恢复后的句柄具备完整摘要基线：未改时 Ready，外部修改后 Changed 且普通写回被守卫拦住。
        assert_eq!(second.detect(&item.key).unwrap(), TargetStatus::Ready);
        std::fs::write(&note, b"# external").unwrap();
        assert_eq!(second.detect(&item.key).unwrap(), TargetStatus::Changed);
        assert_eq!(
            second.write(&item.key, b"# local", false, false).unwrap(),
            TargetStatus::Changed
        );
        // 写回（覆盖）后账本摘要自动同步，再次重启仍能准确识别。
        assert_eq!(
            second.write(&item.key, b"# local", true, false).unwrap(),
            TargetStatus::Ready
        );
        let third = FileAccess::with_binding_store(ledger);
        let after_write = third.restore_bindings(&["doc-1".to_owned()], true).unwrap();
        assert_eq!(
            third.detect(&after_write[0].key).unwrap(),
            TargetStatus::Ready
        );
    }

    #[test]
    fn restore_marks_deleted_file_missing_and_prunes_only_when_requested() {
        let dir = tempfile::tempdir().unwrap();
        let ledger = dir.path().join("file-bindings.json");
        let a = dir.path().join("a.md");
        let b = dir.path().join("b.md");
        std::fs::write(&a, b"a").unwrap();
        std::fs::write(&b, b"b").unwrap();

        let first = FileAccess::with_binding_store(ledger.clone());
        let ga = first.grant(a.clone(), true).unwrap();
        first
            .record_digest(&ga.key, &crate::hash::sha256_hex(b"a"))
            .unwrap();
        first
            .persist_binding(&ga.key, "doc-a", "markdown", Some(1))
            .unwrap();
        let gb = first.grant(b.clone(), true).unwrap();
        first
            .record_digest(&gb.key, &crate::hash::sha256_hex(b"b"))
            .unwrap();
        first
            .persist_binding(&gb.key, "doc-b", "markdown", Some(2))
            .unwrap();

        // 模拟关闭期间 a.md 被删。
        std::fs::remove_file(&a).unwrap();

        // 按需恢复单个文档（prune_missing = false）不清除其它文档的持久化关联。
        let second = FileAccess::with_binding_store(ledger.clone());
        let only_a = second
            .restore_bindings(&["doc-a".to_owned()], false)
            .unwrap();
        assert_eq!(only_a.len(), 1);
        assert!(!only_a[0].target_present);
        assert_eq!(
            second.detect(&only_a[0].key).unwrap(),
            TargetStatus::Missing
        );

        // 重复恢复同一文档复用现存授权，不泄漏重复 key。
        let again_a = second
            .restore_bindings(&["doc-a".to_owned()], false)
            .unwrap();
        assert_eq!(again_a[0].key, only_a[0].key);

        // 另一个文档仍在账本里，可恢复。
        let only_b = second
            .restore_bindings(&["doc-b".to_owned()], false)
            .unwrap();
        assert_eq!(only_b.len(), 1);
        assert!(only_b[0].target_present);

        // 启动裁剪（prune_missing = true）清理工作区已删除的孤儿文档，remove_binding 移除指定项。
        let third = FileAccess::with_binding_store(ledger);
        let kept = third.restore_bindings(&["doc-b".to_owned()], true).unwrap();
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].document_id, "doc-b");
        third.remove_binding("doc-b").unwrap();
        let remaining = third
            .restore_bindings(&["doc-a".to_owned(), "doc-b".to_owned()], false)
            .unwrap();
        assert!(remaining.is_empty());
    }

    #[test]
    fn oversized_external_edit_records_bounded_seen_fingerprint_so_overwrite_succeeds() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("oversized.md");
        std::fs::write(&path, b"small-v1").unwrap();
        let access = FileAccess::default();
        let grant = access.grant(path.clone(), true).unwrap();
        let content = read_content(&path).unwrap();
        access.record_digest(&grant.key, &content.digest).unwrap();

        // 外部把目标改写成超过指纹阈值的大文件（单测用 32 字节阈值模拟 > READ_LIMIT）。
        let limit = 32;
        std::fs::write(&path, vec![b'A'; 128]).unwrap();
        assert_eq!(
            access.detect_with_limit(&grant.key, limit).unwrap(),
            TargetStatus::Changed
        );
        // 普通写回被拦住。
        assert_eq!(
            access
                .write_with_limit(&grant.key, b"local-v2", false, false, limit)
                .unwrap(),
            TargetStatus::Changed
        );
        // 若确认前目标再次被外部改写，覆盖写回仍能识别二次变化并拒绝覆盖。
        std::fs::write(&path, vec![b'B'; 128]).unwrap();
        assert_eq!(
            access
                .write_with_limit(&grant.key, b"local-v2", true, false, limit)
                .unwrap(),
            TargetStatus::Changed
        );
        // 再次确认后（seen_digest 已刷新为最新有界指纹），覆盖写回成功并恢复 Ready。
        assert_eq!(
            access
                .write_with_limit(&grant.key, b"local-v2", true, false, limit)
                .unwrap(),
            TargetStatus::Ready
        );
        assert_eq!(std::fs::read(&path).unwrap(), b"local-v2");
        assert_eq!(
            access.detect_with_limit(&grant.key, limit).unwrap(),
            TargetStatus::Ready
        );
    }
}

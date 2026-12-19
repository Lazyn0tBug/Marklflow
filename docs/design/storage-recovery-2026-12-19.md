# 存储与恢复（2026-12-19）

职责：存储与恢复 ⇒⇒ 你的文档还在吗、坏了怎么办 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/storage-recovery.json](contracts/storage-recovery.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：存储与恢复 ⇒⇒ 你的文档还在吗、坏了怎么办 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**存与取** ⇒⇒ 写回文件那族在 `write-back-status.json` ✓ ⇒⇒ 草稿落盘在 `draft-persist.json` ✓ ⇒⇒⇒④

## 规则清单

| 编号          | 规则                                                        | 强制点                                                                              |
| ------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `INV-STORE-1` | **坏记录隔离** ⇒⇒ 不静默替换原来的字节 ⇒⇒⇒④                 | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-2` | **重复的文档标识 ⇒⇒ 隔离** ⇒⇒ 不静默丢掉一条 ⇒⇒⇒④           | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-3` | **过期的修订 ⇒⇒ 拒绝写入** ⇒⇒ 不覆盖较新的那份 ⇒⇒⇒④         | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-4` | **同一修订不同内容 ⇒⇒ 拒绝写入** ⇒⇒ 幂等重试照样接受 ✓ ⇒⇒⇒④ | `tests/unit/review-architecture-storage.test.ts`                                    |
| `INV-STORE-5` | **恢复条目 ⇒⇒ 原始字节还在** ⇒⇒ 人能下载 ⇒⇒⇒④               | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-6` | **未知的存储版本 ⇒⇒ 拒绝猜着迁移** ⇒⇒ 不重置它 ⇒⇒⇒④         | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-7` | **隔离区写满 ⇒⇒ 不动原件** ⇒⇒ 临时的备份仍可下载 ✓ ⇒⇒⇒④     | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-8` | **坏的恢复索引 ⇒⇒ 不覆盖它** ⇒⇒ 两份原始来源仍给得出 ✓ ⇒⇒⇒④ | `tests/unit/architecture-storage.test.ts`                                           |

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

## 补充

`version`：

```json
1
```

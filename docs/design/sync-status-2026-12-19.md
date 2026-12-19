# 同步状态（2026-12-19）

职责：那个文件现在是什么状态 ⇒⇒ 同步状态那一族 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/sync-status.json](contracts/sync-status.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：那个文件现在是什么状态 ⇒⇒ 同步状态那一族 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**状态怎么判**与**状态区那几行** ⇒⇒ 关标签要问的那件在 `close-tab.json` ✓ ⇒⇒ 写回那族在 `write-back-status.json` ✓ ⇒⇒ ⇒④

## 规则清单

| 编号          | 规则                                             | 强制点                                                                           |
| ------------- | ------------------------------------------------ | -------------------------------------------------------------------------------- |
| `INV-SYNC-1`  | **刚打开不显示未同步** ⇒⇒ ⇒④                     | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-2`  | **目标不在了就说目标不在了，不说已同步** ⇒⇒ ⇒④   | `tests/unit/document-file-context.test.ts`, `tests/unit/sync-status-row.test.ts` |
| `INV-SYNC-3`  | **写回失败优先于基线** ⇒⇒ 基线相等也说失败 ⇒⇒ ⇒④ | `tests/unit/document-file-context.test.ts`, `tests/unit/sync-status-row.test.ts` |
| `INV-SYNC-4`  | **写回成功或反向同步都把失败清掉** ⇒⇒ ⇒④         | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-5`  | **没有「改绑」这个动作** ⇒⇒ ⇒④                   | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-6`  | **同一个文件再来一次是聚焦，不是新建** ⇒⇒ ⇒④     | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-7`  | **关掉文档，句柄跟着放掉** ⇒⇒ ⇒④                 | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-8`  | **上下文里不留摘要副本** ⇒⇒ ⇒④                   | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-9`  | **没有同步目标时那一行整行不显示** ⇒⇒ ⇒④         | `tests/unit/sync-status-row.test.ts`                                             |
| `INV-SYNC-10` | **已同步与未同步各说各的** ⇒⇒ ⇒④                 | `tests/unit/sync-status-row.test.ts`                                             |

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

## 补充

`version`：

```json
1
```

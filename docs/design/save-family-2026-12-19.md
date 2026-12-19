# 写回保存族（存到本机文件）（2026-12-19）

职责：写回那一族 ⇒⇒ 写回、写到新目标、另存为 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/save-family.json](contracts/save-family.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：写回那一族 ⇒⇒ 写回、写到新目标、另存为 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**存到文件** ⇒⇒ 草稿落盘在 `draft-persist.json` ✓ ⇒⇒ 导出那条路在 `export-artifacts.json` ✓ ⇒⇒⇒④ ⇒⇒ **这一族要有一个本机文件目标** ⇒⇒ 网页端没有 只在桌面端走得到

## 规则清单

| 编号          | 规则                                                      | 强制点                                   |
| ------------- | --------------------------------------------------------- | ---------------------------------------- |
| `INV-SAVE-1`  | **有同步目标 ⇒⇒ 写回那个文件** ⇒⇒⇒④                       | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-2`  | **写回失败 ⇒⇒ 报「保存失败」** ⇒⇒ 原文件未动 ⇒⇒⇒④         | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-3`  | **开始时读的是那一份当下的内容** ⇒⇒ 不是按下时的 ⇒⇒⇒④     | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-4`  | **同名同目标合并 ⇒⇒ 只写一次** ⇒⇒⇒④                       | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-5`  | **写成功就把这一份绑上那个文件** ⇒⇒⇒④                     | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-6`  | **用户取消 ⇒⇒ 不写也不建立关联** ⇒⇒⇒④                     | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-7`  | **那个文件已经开着 ⇒⇒ 不抢** ⇒⇒⇒④                         | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-8`  | **写不进去 ⇒⇒ 不建立关联** ⇒⇒⇒④                           | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-9`  | **跨目录 ⇒⇒ 问一句** ⇒⇒ 同目录不问 ⇒⇒⇒④                   | `tests/unit/write-back-services.test.ts` |
| `INV-SAVE-10` | **另存成功 ⇒⇒ 新建一个文档绑新文件、初始即已同步** ⇒⇒⇒④   | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-11` | **另存取消 ⇒⇒ 不新建文档，旧文档一个字不动** ⇒⇒⇒④         | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-12` | **旧文档继续同步它自己的文件** ⇒⇒ 两边互不相关 ⇒⇒⇒④       | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-13` | **新文档的修订钉在冻结的那一版** ⇒⇒ 不是宿主给的那个 ⇒⇒⇒④ | `tests/unit/document-save-as.test.ts`    |

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

## 补充

`version`：

```json
1
```

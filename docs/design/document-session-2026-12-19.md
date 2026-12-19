# 文档会话（2026-12-19）

职责：会话 ⇒⇒ 每个文档一份 ⇒⇒ 内容、选项、撤销栈、位置 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/document-session.json](contracts/document-session.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：会话 ⇒⇒ 每个文档一份 ⇒⇒ 内容、选项、撤销栈、位置 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**会话这一层** ⇒⇒ 落盘在 `draft-persist.json` ✓ ⇒⇒ 写回在 `write-back-status.json` ✓ ⇒⇒⇒④

## 规则清单

| 编号            | 规则                                                        | 强制点                                                                       |
| --------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `INV-SESSION-1` | **每个文档一份会话** ⇒⇒ 内容、选项、撤销栈、位置都不串 ⇒⇒⇒④ | `tests/unit/document-sessions.test.ts`, `tests/e2e/review-workbench.spec.ts` |
| `INV-SESSION-2` | **编辑之后 redo 清空** ⇒⇒⇒④                                 | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-3` | **修订号单调** ⇒⇒ 历史有上限 ⇒⇒⇒④                           | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-4` | **输入与快照归会话所有** ⇒⇒ 不合法的更新**整条拒收** ⇒⇒⇒④   | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-5` | **编辑之后选区被夹到新长度** ⇒⇒⇒④                           | `tests/unit/document-sessions.test.ts`                                       |

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

## 补充

`version`：

```json
1
```

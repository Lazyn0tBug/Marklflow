# 保存按钮可用性（2026-12-19）

职责：保存那两个按钮 ⇒⇒ 什么时候能按、什么时候灰着 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/save-control.json](contracts/save-control.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：保存那两个按钮 ⇒⇒ 什么时候能按、什么时候灰着 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**那两个按钮的可用性** ⇒⇒ 状态怎么判在 `sync-status.json` ✓ ⇒⇒ 写回那族在 `write-back-status.json` ✓ ⇒⇒ ⇒④

## 规则清单

| 编号            | 规则                                           | 强制点                            |
| --------------- | ---------------------------------------------- | --------------------------------- |
| `INV-SAVEUI-1`  | **没有绑定就是空** ⇒⇒ ⇒④                       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-2`  | **读判断答在就是有效** ⇒⇒ ⇒④                   | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-3`  | **读判断答不在就是无效** ⇒⇒ ⇒④                 | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-4`  | **还没失效过按有效算，它是点时事实** ⇒⇒ ⇒④     | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-5`  | **关联有效时两个都可用** ⇒⇒ ⇒④                 | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-6`  | **关联为空时保存可用，另存为灰掉** ⇒⇒ ⇒④       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-7`  | **关联无效时保存置灰，另存为可用** ⇒⇒ ⇒④       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-8`  | **Web 端整组灰掉** ⇒⇒ ⇒④                       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-9`  | **Web 端即便有关联也整组灰掉** ⇒⇒ ⇒④           | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-10` | **那三种状态都传给界面，提示文案据此给** ⇒⇒ ⇒④ | `tests/unit/save-control.test.ts` |

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

## 补充

`version`：

```json
1
```

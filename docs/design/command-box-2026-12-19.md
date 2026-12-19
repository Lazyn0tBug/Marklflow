# 命令盒（2026-12-19）

职责：命令盒 ⇒⇒ 长度为一的队列 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/command-box.json](contracts/command-box.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：命令盒 ⇒⇒ 长度为一的队列 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**盒子** ⇒⇒ 写回那族在 `write-back-status.json` ✓ ⇒⇒ 导入在 `source-import.json` ✓ ⇒⇒⇒⇒⇒④ ⇒⇒ **一条流程跑完后，盒子里的那条才跑** ⇒⇒⇒⇒⇒④

## 规则清单

| 编号        | 规则                                                          | 强制点                                                                    |
| ----------- | ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `INV-BOX-1` | **同一时刻一条** ⇒⇒ 一条执行 ＋ 至多一条在盒子里等 ⇒⇒⇒⇒⇒④     | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-2` | **盒子满了 ⇒⇒ 新来的那一条被丢弃** ⇒⇒ 盒子里的那条不动 ⇒⇒⇒⇒⇒④ | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-3` | **同名同目标 ⇒⇒ 合并成一条** ⇒⇒ 不入盒、不占位 ⇒⇒⇒⇒⇒④         | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-4` | **盒子里那一条有时限** ⇒⇒ 到点丢弃 ⇒⇒⇒⇒⇒④                     | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-box-timeout.spec.ts` |
| `INV-BOX-5` | **等对话框的时间不算在时限里** ⇒⇒⇒⇒⇒④                         | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-box-timeout.spec.ts` |
| `INV-BOX-6` | **执行超上限 ⇒⇒ 只记诊断、不中止** ⇒⇒⇒⇒⇒④                     | `tests/unit/flow-runner.test.ts`                                          |
| `INV-BOX-7` | **流程里再进 ⇒⇒ 抛错** ⇒⇒⇒⇒⇒④                                 | `tests/unit/flow-runner.test.ts`                                          |
| `INV-BOX-8` | **被丢掉的那一条要告诉用户** ⇒⇒⇒⇒⇒④                           | `tests/e2e/command-channel.spec.ts`                                       |

## 补充

**version**：

```json
1
```

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

# 编辑器快捷键（2026-12-19）

职责：编辑器那几个快捷键 ⇒⇒ 按那个键会发生什么 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/editor-shortcuts.json](contracts/editor-shortcuts.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：编辑器那几个快捷键 ⇒⇒ 按那个键会发生什么 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**快捷键** ⇒⇒ 工具栏那些插入动作在 `toolbar-insertions.json` 里 ⇒⇒ 撤销栈本身在 `document-session.json` 里 ⇒⇒ ⇒④

## 规则清单

| 编号         | 规则                                                                        | 强制点                                                                      |
| ------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `INV-EDIT-1` | **撤销是 Ctrl/Cmd+Z** ⇒⇒ 撤的是**应用自己那份历史** ⇒⇒ 不是浏览器那份 ⇒⇒ ⇒④ | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |
| `INV-EDIT-2` | **按住 Shift 那个键是大写的** ⇒⇒ 重做照样认 ⇒⇒ ⇒④                           | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |
| `INV-EDIT-3` | **Windows 上重做也是 Ctrl+Y** ⇒⇒ 那个键在那儿也要能用 ⇒⇒ ⇒④                 | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |

## 补充

**version**：

```json
1
```

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

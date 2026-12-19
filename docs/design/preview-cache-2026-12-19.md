# 预览缓存与失效（2026-12-19）

职责：预览的缓存 ⇒⇒ 什么时候重算、什么时候不算 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/preview-cache.json](contracts/preview-cache.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（正文同目录下的 `contracts/` 子目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：预览的缓存 ⇒⇒ 什么时候重算、什么时候不算 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**缓存身份与失效** ⇒⇒ 分页产物在 `paginated-pages.json` ✓ ⇒⇒ 预览位置在 `preview-placement.json` ✓ ⇒⇒⇒④

## 规则清单

| 编号           | 规则                                                             | 强制点                                                                                                                          |
| -------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `INV-PCACHE-1` | **缓存的身份 ⇒⇒ 文档 ＋ 模式 ＋ Markdown 哈希 ＋ 配置版本** ⇒⇒⇒④ | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`, `tests/unit/memory-preview-cache.test.ts` |
| `INV-PCACHE-2` | **内容变了 ⇒⇒ 缓存失效** ⇒⇒⇒④                                    | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`                                            |
| `INV-PCACHE-3` | **配置变了 ⇒⇒ 缓存失效** ⇒⇒⇒④                                    | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`                                            |
| `INV-PCACHE-4` | **算完了的那份 ⇒⇒ 直接用缓存引用，不重算** ⇒⇒⇒④                  | `tests/unit/preview-activation.test.ts`, `tests/unit/memory-preview-cache.test.ts`                                              |
| `INV-PCACHE-5` | **切走 ⇒⇒ 还没算完的那条被丢掉** ⇒⇒⇒④                            | `tests/unit/preview-activation.test.ts`                                                                                         |
| `INV-PCACHE-6` | **容量按字节算 ⇒⇒ LRU 淘汰** ⇒⇒⇒④                                | `tests/unit/memory-preview-cache.test.ts`                                                                                       |
| `INV-PCACHE-7` | **认不出的信封、伪造的哈希 ⇒⇒ 拒收** ⇒⇒⇒④                        | `tests/unit/tasks-preview-identity.test.ts`, `tests/unit/memory-preview-cache.test.ts`                                          |

## 补充

**version**：

```json
1
```

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

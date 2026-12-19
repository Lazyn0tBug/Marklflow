# 图片质量（2026-12-19）

职责：图片质量 ⇒⇒ 拖一下滑块会发生什么 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/image-quality.json](contracts/image-quality.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：图片质量 ⇒⇒ 拖一下滑块会发生什么 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**质量这一个选项** ⇒⇒ 文档选项那族在 `document-options` 之前那几份契约里 ⇒⇒⇒④

## 规则清单

| 编号            | 规则                                                                            | 强制点                                                               |
| --------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `INV-QUALITY-1` | **质量夹在 0..100 并取整** ⇒⇒ 界面给什么都要夹 ⇒⇒⇒④                             | `tests/unit/document-options.test.ts`                                |
| `INV-QUALITY-2` | **滑块拖动时只改草稿，不进文档** ⇒⇒ 拖一次经过的那些中间值一个都不写进文档 ⇒⇒⇒④ | `tests/e2e/image-export.spec.ts`                                     |
| `INV-QUALITY-3` | **一次手势提交一次** ⇒⇒ 拖一次算一次 ⇒⇒ 按一次键算一次 ⇒⇒⇒④                     | `tests/e2e/image-export.spec.ts`                                     |
| `INV-QUALITY-4` | **没变就不提交** ⇒⇒⇒④                                                           | `tests/e2e/image-export.spec.ts`, `tests/unit/quality-draft.test.ts` |
| `INV-QUALITY-5` | **质量进导出请求** ⇒⇒ 那一版的质量 ⇒⇒⇒④                                         | `tests/unit/export-service.test.ts`                                  |

## 补充

**version**：

```json
1
```

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

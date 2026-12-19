# 文档主题规格（2026-12-19）

职责：文档的主题 ⇒⇒ 字体、字号、行高、主色、纸张、页边距 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/document-theme.json](contracts/document-theme.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：文档的主题 ⇒⇒ 字体、字号、行高、主色、纸张、页边距 ⇒⇒ 一份事实 ⇒⇒
- 不管：⇒⇒ 只管**主题这份规格** ⇒⇒ 纸张尺寸本身在 `paper-sizes.json` ✓ ⇒⇒⇒④

## 规则清单

| 编号          | 规则                                                         | 强制点                            |
| ------------- | ------------------------------------------------------------ | --------------------------------- |
| `INV-THEME-1` | **值域有界** ⇒⇒ 字号 9..40 ⇒⇒ 行高 1..3 ⇒⇒ 页边距 0..60 ⇒⇒⇒④ | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-2` | **主色只认 HEX/RGB** ⇒⇒⇒④                                    | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-3` | **字体、纸张主题、纸张尺寸是封闭词表** ⇒⇒⇒④                  | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-4` | **纸张尺寸与那份契约一致** ⇒⇒⇒④                              | `tests/unit/theme-schema.test.ts` |

## 补充

**version**：

```json
1
```

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

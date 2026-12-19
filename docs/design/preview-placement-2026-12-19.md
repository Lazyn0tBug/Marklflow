# 预览摆放位置（2026-12-19）

职责：预览放在哪 ⇒⇒ 放不放、谁来放、读者滚了算谁的 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/preview-placement.json](contracts/preview-placement.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：预览放在哪 ⇒⇒ 放不放、谁来放、读者滚了算谁的 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**位置** ⇒⇒ 渲染与分页在 `paginated-pages.json` ✓ ⇒⇒ 同步滚动在 `layout-readings.json` ✓ ⇒⇒⇒④

## 规则清单

| 编号            | 规则                                                                  | 强制点                                                                                |
| --------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `INV-PREVIEW-1` | **排版变了 ⇒⇒ 按事实给的那一行放回** ⇒⇒ 预览自己放自己 ✓ ⇒⇒⇒④         | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-2` | **事实给不出那一行 ⇒⇒ 不放** ⇒⇒ 同步关着时预览待在自己的地方 ✓ ⇒⇒⇒④   | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-3` | **内容变了 ⇒⇒ 不放** ⇒⇒ 那一行已经不是那一行 ⇒⇒ 由事实重新对齐 ✓ ⇒⇒⇒④ | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-4` | **产物还没到（内容身份为空）⇒⇒ 那不是内容变了** ⇒⇒ 放得回去 ✓ ⇒⇒⇒④    | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-5` | **读者动了视口 ⇒⇒ 收手** ⇒⇒ 不跟他抢 ✓ ⇒⇒⇒④                           | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-6` | **浏览器锚定的补偿 ⇒⇒ 不算读者动** ⇒⇒ 与内容同向且不超过它 ✓ ⇒⇒⇒④     | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-7` | **漂了 ⇒⇒ 再放一次** ⇒⇒⇒④                                             | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-8` | **没放过 ⇒⇒ 不再核对** ⇒⇒⇒④                                           | `tests/unit/preview-restoration.test.ts`                                              |

## 补充

**version**：

```json
1
```

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

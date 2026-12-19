# 分页产物（2026-12-19）

职责：分页产物 ⇒⇒ 页数、纸张、行号映射、宿主残骸 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/paginated-pages.json](contracts/paginated-pages.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：分页产物 ⇒⇒ 页数、纸张、行号映射、宿主残骸 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**分页出来的那几页** ⇒⇒ 冻结与资源在导出产物那一份里 ⇒⇒⇒④ 量法与读数在 `docs/contracts/layout-readings.json` ⇒⇒⇒④ 预览怎么摆放是读数的事 ⇒⇒⇒④

## 规则清单

| 编号         | 规则                                                                                                               | 强制点                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| `INV-PAGE-1` | **页数 == 页面里数出来的页数** ⇒⇒ `total` 与 `.pagedjs_page` 的个数相等 ⇒⇒ 少一页就是没分完                        | `tests/e2e/pagination-shared-dom.spec.ts`    |
| `INV-PAGE-2` | 每一页的**纸张尺寸** == 文档设定的那张纸 ⇒⇒ 与打印宿主同一份尺寸 ⇒⇒                                                | `tests/e2e/image-capture.spec.ts`            |
| `INV-PAGE-3` | 页里带着**正文与行号映射** ⇒⇒ `data-line` 的行号合法且覆盖到最后一行 ⇒⇒                                            | `tests/e2e/pagination-shared-dom.spec.ts`    |
| `INV-PAGE-4` | 分页**宿主不留残骸** ⇒⇒ 宿主清空、样式回到基线 ⇒⇒                                                                  | `tests/e2e/pagination-shared-dom.spec.ts`    |
| `INV-PAGE-5` | **预览的页与导出图的页是同一张纸** ⇒⇒ 两处量出来的宽高相等 ⇒⇒⇒④ 三条路（预览 / 导出图 / PDF）因此是同一份分页 ⇒⇒⇒④ | `tests/e2e/paginated-preview-parity.spec.ts` |

## 补充

**version**：

```json
1
```

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

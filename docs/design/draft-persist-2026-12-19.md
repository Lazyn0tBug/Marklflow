# 草稿落盘（2026-12-19）

职责：草稿落盘 ⇒⇒ 你的改动存住了吗 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/draft-persist.json](contracts/draft-persist.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：草稿落盘 ⇒⇒ 你的改动存住了吗 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**草稿这一侧** ⇒⇒ 写回文件那族在 `write-back-status.json` ✓ ⇒⇒⇒④ ⇒⇒ 落盘器在 `src/application/drafts/draftPersister.ts` ✓ ⇒⇒⇒④

## 规则清单

| 编号          | 规则                                                      | 强制点                                                                   |
| ------------- | --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `INV-DRAFT-1` | **编辑停下来才落** ⇒⇒ 去抖 700ms ⇒⇒⇒④                     | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-2` | **同一份文档至多一条待落盘** ⇒⇒ 重排即重置计时 ⇒⇒⇒④       | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-3` | **到点了落的是排队那一刻那一份** ⇒⇒⇒④                     | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-4` | **立刻落 ⇒⇒ 落传入的那一份** ⇒⇒ 不是快照 ⇒⇒⇒④             | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-5` | **撤掉 ⇒⇒ 不落** ⇒⇒⇒④                                     | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-6` | **落盘失败的那份不丢** ⇒⇒ 仍在会话里 ⇒⇒ 下次编辑再排 ⇒⇒⇒④ | `tests/unit/draft-persister.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-DRAFT-7` | **收摊 ⇒⇒ 撤掉还没落的计时** ⇒⇒⇒④                         | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-8` | **有没有待落的** ⇒⇒ 离开页面前的提醒读它 ⇒⇒⇒④             | `tests/unit/draft-persister.test.ts`                                     |

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

## 补充

`version`：

```json
1
```

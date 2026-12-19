# 写回目标状态（2026-12-19）

职责：写回目标的状态 ⇒⇒ 五个封闭状态 ⇒⇒ 跨语言一份事实 ⇒⇒ 原生侧归类、应用侧按状态选处理 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/write-back-status.json](contracts/write-back-status.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：写回目标的状态 ⇒⇒ 五个封闭状态 ⇒⇒ 跨语言一份事实 ⇒⇒ 原生侧归类、应用侧按状态选处理 ⇒⇒
- 不管：只管**状态的名字与含义** ⇒⇒ 那是跨语言的那一份 ⇒⇒⇒④ 检测与处理分开 ⇒⇒ 原生侧一处分类 ⇒⇒ 应用侧一处处理 ⇒⇒⇒④ 写出字节、复核摘要、原子替换那些**机制**不在这里 ⇒⇒ 那是 `files/io.rs` 的事 ⇒⇒⇒④

## 规则清单

| 编号 | 规则 | 强制点 |
| ---- | ---- | ------ |

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

## 补充

`version`：

```json
1
```

`statuses`：

```json
[
  {
    "id": "ready",
    "meaning": "在、还是那一版、可以写",
    "outcome": "写进去了 ⇒⇒ 这一次成了"
  },
  {
    "id": "changed",
    "meaning": "在、但被外部改过",
    "outcome": "交给用户决定 ⇒⇒ 不动它"
  },
  {
    "id": "missing",
    "meaning": "不在了",
    "outcome": "提示是否继续 ⇒⇒ 用户说了继续才创建"
  },
  {
    "id": "unwritable",
    "meaning": "在、但写不进去（没权限 / 被占用）",
    "outcome": "提示是否另存"
  },
  {
    "id": "invalid",
    "meaning": "授权没了（句柄失效）",
    "outcome": "与写不进去同一支 ⇒⇒ 提示是否另存"
  }
]
```

`enforcement`：

```json
{
  "web": "tests/unit/write-back-status.test.ts",
  "native": "src-tauri/src/files/access.rs",
  "note": "两侧各跑一遍同一份名单 ⇒⇒ 一边多一个状态 ⇒⇒ 那边就红 ⇒⇒⇒④ ⇒⇒ 与 `scripts/check-message-vocabulary.ts` 同一手法（两侧对账 ⇒⇒ 不漂）⇒⇒⇒④"
}
```

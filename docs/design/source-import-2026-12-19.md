# 源文件导入（2026-12-19）

职责：导入 ⇒⇒ 一批文件变成工作区里的文档 ⇒⇒ 这件事必须成立的几条 ⇒⇒ 一份事实 ⇒⇒。状态：**现行规则**（2026-12-19 正文从 [docs/design/contracts/source-import.json](contracts/source-import.json) 迁出；该 JSON 骨架已迁至 `docs/design/contracts/`（与正文同目录），仍供 `check:contracts` 门禁校验强制点）。退出条件：长期维护，随规则演进更新。

## 范围与边界

- 管：导入 ⇒⇒ 一批文件变成工作区里的文档 ⇒⇒ 这件事必须成立的几条 ⇒⇒ 一份事实 ⇒⇒
- 不管：只管**导入这一批的结果** ⇒⇒ 打开与聚焦的语义在本地文档支持那份里 ⇒⇒⇒④ 文件读写机制在原生侧 `files/` ⇒⇒⇒④ 浏览器那一份的读法在 `core/platform/web/sourceImport.ts` ⇒⇒⇒④

## 规则清单

| 编号           | 规则                                                                                             | 强制点                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `INV-IMPORT-1` | **一项一条结果** ⇒⇒ 一批里有的成了有的没成 ⇒⇒ 结果的条数与选中的条数一样 ⇒⇒ 批次形状不变         | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-2` | **失败的项不进工作区** ⇒⇒ 不建绑定 ⇒⇒ 工作区里原有的草稿不动 ⇒⇒⇒④ 这是数据安全那一条 ⇒⇒⇒④        | `tests/unit/source-import-save.test.ts`, `tests/e2e/source-import.spec.ts` |
| `INV-IMPORT-3` | **聚焦已有文档时不覆盖它** ⇒⇒ 同一个文件再次选中 ⇒⇒ 聚焦那个文档 ⇒⇒ 导入的内容不覆盖它 ⇒⇒        | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-4` | **没采用的句柄都放掉** ⇒⇒ 原生侧不留无主的凭据 ⇒⇒ 打开成功的那一项不放（它是那个文档的绑定 ✓）⇒⇒ | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-5` | **不按上限截断** ⇒⇒ 超过源文上限或后缀不受支持 ⇒⇒ 拒掉这一项 ⇒⇒ 不放进工作区 ⇒⇒                  | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-6` | **磁盘上的文件变了就说变了** ⇒⇒ 不静默覆盖工作区里的草稿 ⇒⇒ 重新载入由用户决定 ⇒⇒                | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-7` | **写回按打开时那一款行尾** ⇒⇒ CRLF 文件不被改成 LF ⇒⇒ ⇒④                                         | `tests/unit/line-ending.test.ts`, `tests/unit/source-bytes.test.ts`        |
| `INV-IMPORT-8` | **同一个文件只有一个文档** ⇒⇒ **名字按小写找** ⇒⇒ 大小写不敏感的文件系统上也是一份 ⇒⇒ ⇒④         | `tests/unit/source-import-save.test.ts`                                    |

## 补充

**version**：

```json
1
```

规则文字与 JSON 逐字一致；对账以 JSON 为准（骨架迁出前）。

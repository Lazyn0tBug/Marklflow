# 核心不变量规格（Gated Invariants）

本文件汇总全仓由 `scripts/check-contracts.ts`（`bun run check:contracts`）自动校验的全部 **133 条**不变量。每条不变量均须在对应代码或测试的命名位置（测试标题、断言消息或 Rust 函数名）显式引用编号。

> 说明：导出产物规格（`INV-ART-*`）与原生失败码（`INV-NATIVE-1`）分别由 `scripts/check-export-artifacts.ts` 与 `scripts/check-native-failures.ts` 直接在代码中做 TS ↔ Rust 对账，不在此重复。

## 编辑与快捷键（EDIT）

| 编号         | 规则                                                              | 强制点                                                                      |
| ------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `INV-EDIT-1` | **撤销是 Ctrl/Cmd+Z**；撤的是**应用自己那份历史**；不是浏览器那份 | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |
| `INV-EDIT-2` | **按住 Shift 那个键是大写的**；重做照样认                         | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |
| `INV-EDIT-3` | **Windows 上重做也是 Ctrl+Y**；那个键在那儿也要能用               | `tests/unit/editor-shortcuts.test.ts`, `tests/e2e/editor-shortcuts.spec.ts` |

## 命令通道与串行盒（BOX）

| 编号        | 规则                                               | 强制点                                                                    |
| ----------- | -------------------------------------------------- | ------------------------------------------------------------------------- |
| `INV-BOX-1` | **同一时刻一条**；一条执行 ＋ 至多一条在盒子里等   | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-2` | **盒子满了；新来的那一条被丢弃**；盒子里的那条不动 | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-3` | **同名同目标；合并成一条**；不入盒、不占位         | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-channel.spec.ts`     |
| `INV-BOX-4` | **盒子里那一条有时限**；到点丢弃                   | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-box-timeout.spec.ts` |
| `INV-BOX-5` | **等对话框的时间不算在时限里**                     | `tests/unit/flow-runner.test.ts`, `tests/e2e/command-box-timeout.spec.ts` |
| `INV-BOX-6` | **执行超上限；只记诊断、不中止**                   | `tests/unit/flow-runner.test.ts`                                          |
| `INV-BOX-7` | **流程里再进；抛错**                               | `tests/unit/flow-runner.test.ts`                                          |
| `INV-BOX-8` | **被丢掉的那一条要告诉用户**                       | `tests/e2e/command-channel.spec.ts`                                       |

## 工具栏与文本插入（TB）

| 编号       | 规则                                                                                                                                                   | 强制点                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `INV-TB-2` | **插入是替换选区**；没选中放**默认文本**；选中了放**选中的那段**；前后两段原样；光标落在插入那段之后；**工具栏与快捷键共用这一条规则**；不两处各写一遍 | `tests/unit/source-insert.test.ts`, `tests/e2e/toolbar-insertions.spec.ts` |
| `INV-TB-1` | **每个插入动作往源文里放的那一段**；与这份清单一样；没选中时放**默认文本**；走选择器的动作（插入表格）；那是**两跳**；第二跳写在 `then`                | `tests/e2e/toolbar-insertions.spec.ts`                                     |

## 原生文件选择载荷（SELECT）

| 编号           | 规则                                                                                                                                   | 强制点                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `INV-SELECT-1` | **选择载荷的字段两边一致**；key / name / size / reference 页面侧是**严格解析**；原生那边多一个字段；**整条载荷被拒**；导入在真机上坏掉 | `tests/unit/selection-payload.test.ts`, `src-tauri/src/files/access.rs` |

## 文档会话与撤销栈（SESSION）

| 编号            | 规则                                                 | 强制点                                                                       |
| --------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| `INV-SESSION-1` | **每个文档一份会话**；内容、选项、撤销栈、位置都不串 | `tests/unit/document-sessions.test.ts`, `tests/e2e/review-workbench.spec.ts` |
| `INV-SESSION-2` | **编辑之后 redo 清空**                               | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-3` | **修订号单调**；历史有上限                           | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-4` | **输入与快照归会话所有**；不合法的更新**整条拒收**   | `tests/unit/document-sessions.test.ts`                                       |
| `INV-SESSION-5` | **编辑之后选区被夹到新长度**                         | `tests/unit/document-sessions.test.ts`                                       |

## 保存控件状态机（SAVEUI）

| 编号            | 规则                                     | 强制点                            |
| --------------- | ---------------------------------------- | --------------------------------- |
| `INV-SAVEUI-1`  | **没有绑定就是空**                       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-2`  | **读判断答在就是有效**                   | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-3`  | **读判断答不在就是无效**                 | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-4`  | **还没失效过按有效算，它是点时事实**     | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-5`  | **关联有效时两个都可用**                 | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-6`  | **关联为空时保存可用，另存为灰掉**       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-7`  | **关联无效时保存置灰，另存为可用**       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-8`  | **Web 端整组灰掉**                       | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-9`  | **Web 端即便有关联也整组灰掉**           | `tests/unit/save-control.test.ts` |
| `INV-SAVEUI-10` | **那三种状态都传给界面，提示文案据此给** | `tests/unit/save-control.test.ts` |

## 写回与另存为（SAVE）

| 编号          | 规则                                               | 强制点                                   |
| ------------- | -------------------------------------------------- | ---------------------------------------- |
| `INV-SAVE-1`  | **有同步目标；写回那个文件**                       | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-2`  | **写回失败；报「保存失败」**；原文件未动           | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-3`  | **开始时读的是那一份当下的内容**；不是按下时的     | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-4`  | **同名同目标合并；只写一次**                       | `tests/unit/write-back-commands.test.ts` |
| `INV-SAVE-5`  | **写成功就把这一份绑上那个文件**                   | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-6`  | **用户取消；不写也不建立关联**                     | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-7`  | **那个文件已经开着；不抢**                         | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-8`  | **写不进去；不建立关联**                           | `tests/unit/document-save-to.test.ts`    |
| `INV-SAVE-9`  | **跨目录；问一句**；同目录不问                     | `tests/unit/write-back-services.test.ts` |
| `INV-SAVE-10` | **另存成功；新建一个文档绑新文件、初始即已同步**   | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-11` | **另存取消；不新建文档，旧文档一个字不动**         | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-12` | **旧文档继续同步它自己的文件**；两边互不相关       | `tests/unit/document-save-as.test.ts`    |
| `INV-SAVE-13` | **新文档的修订钉在冻结的那一版**；不是宿主给的那个 | `tests/unit/document-save-as.test.ts`    |

## 草稿防抖落盘（DRAFT）

| 编号          | 规则                                             | 强制点                                                                   |
| ------------- | ------------------------------------------------ | ------------------------------------------------------------------------ |
| `INV-DRAFT-1` | **编辑停下来才落**；去抖 700ms                   | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-2` | **同一份文档至多一条待落盘**；重排即重置计时     | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-3` | **到点了落的是排队那一刻那一份**                 | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-4` | **立刻落；落传入的那一份**；不是快照             | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-5` | **撤掉；不落**                                   | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-6` | **落盘失败的那份不丢**；仍在会话里；下次编辑再排 | `tests/unit/draft-persister.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-DRAFT-7` | **收摊；撤掉还没落的计时**                       | `tests/unit/draft-persister.test.ts`                                     |
| `INV-DRAFT-8` | **有没有待落的**；离开页面前的提醒读它           | `tests/unit/draft-persister.test.ts`                                     |

## 关闭标签页与清理（CLOSE）

| 编号          | 规则                                                           | 强制点                                                             |
| ------------- | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `INV-CLOSE-1` | **关掉之前先落草稿**；落不住也**不拦**；关得掉；内容还在工作区 | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-CLOSE-2` | **没要写回的不问**；刚打开未改动的文件不问；没有同步目标也不问 | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-CLOSE-3` | **问的是写回文件那件**；不是草稿那件；草稿自己报它自己         | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-CLOSE-4` | **说否 = 放弃 = 不写回直接关**；两边都不动；不提示第二次       | `tests/unit/close-tab.test.ts`                                     |
| `INV-CLOSE-5` | **写不进去也关**；草稿还在它自己的存放处；标签页不会被困住     | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |
| `INV-CLOSE-6` | **只有一种结果**；没有「关不掉」的状态；关得掉                 | `tests/unit/close-tab.test.ts`, `tests/e2e/workbench-tabs.spec.ts` |

## 本地持久化存储（STORE）

| 编号          | 规则                                             | 强制点                                                                              |
| ------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `INV-STORE-1` | **坏记录隔离**；不静默替换原来的字节             | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-2` | **重复的文档标识；隔离**；不静默丢掉一条         | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-3` | **过期的修订；拒绝写入**；不覆盖较新的那份       | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-4` | **同一修订不同内容；拒绝写入**；幂等重试照样接受 | `tests/unit/review-architecture-storage.test.ts`                                    |
| `INV-STORE-5` | **恢复条目；原始字节还在**；人能下载             | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-6` | **未知的存储版本；拒绝猜着迁移**；不重置它       | `tests/unit/architecture-storage.test.ts`, `tests/e2e/architecture-storage.spec.ts` |
| `INV-STORE-7` | **隔离区写满；不动原件**；临时的备份仍可下载     | `tests/unit/architecture-storage.test.ts`                                           |
| `INV-STORE-8` | **坏的恢复索引；不覆盖它**；两份原始来源仍给得出 | `tests/unit/architecture-storage.test.ts`                                           |

## 源文件导入与编码（IMPORT）

| 编号           | 规则                                                                                     | 强制点                                                                     |
| -------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `INV-IMPORT-1` | **一项一条结果**；一批里有的成了有的没成；结果的条数与选中的条数一样；批次形状不变       | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-2` | **失败的项不进工作区**；不建绑定；工作区里原有的草稿不动 这是数据安全那一条              | `tests/unit/source-import-save.test.ts`, `tests/e2e/source-import.spec.ts` |
| `INV-IMPORT-3` | **聚焦已有文档时不覆盖它**；同一个文件再次选中；聚焦那个文档；导入的内容不覆盖它         | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-4` | **没采用的句柄都放掉**；原生侧不留无主的凭据；打开成功的那一项不放（它是那个文档的绑定） | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-5` | **不按上限截断**；超过源文上限或后缀不受支持；拒掉这一项；不放进工作区                   | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-6` | **磁盘上的文件变了就说变了**；不静默覆盖工作区里的草稿；重新载入由用户决定               | `tests/unit/source-import-save.test.ts`                                    |
| `INV-IMPORT-7` | **写回按打开时那一款行尾**；CRLF 文件不被改成 LF                                         | `tests/unit/line-ending.test.ts`, `tests/unit/source-bytes.test.ts`        |
| `INV-IMPORT-8` | **同一个文件只有一个文档**；**名字按小写找**；大小写不敏感的文件系统上也是一份           | `tests/unit/source-import-save.test.ts`                                    |

## 文档主题与纸张约束（THEME）

| 编号          | 规则                                              | 强制点                            |
| ------------- | ------------------------------------------------- | --------------------------------- |
| `INV-THEME-1` | **值域有界**；字号 9..40；行高 1..3；页边距 0..60 | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-2` | **主色只认 HEX/RGB**                              | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-3` | **字体、纸张主题、纸张尺寸是封闭词表**            | `tests/unit/theme-schema.test.ts` |
| `INV-THEME-4` | **纸张尺寸与那份契约一致**                        | `tests/unit/theme-schema.test.ts` |

## 文件同步状态（SYNC）

| 编号          | 规则                                     | 强制点                                                                           |
| ------------- | ---------------------------------------- | -------------------------------------------------------------------------------- |
| `INV-SYNC-1`  | **刚打开不显示未同步**                   | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-2`  | **目标不在了就说目标不在了，不说已同步** | `tests/unit/document-file-context.test.ts`, `tests/unit/sync-status-row.test.ts` |
| `INV-SYNC-3`  | **写回失败优先于基线**；基线相等也说失败 | `tests/unit/document-file-context.test.ts`, `tests/unit/sync-status-row.test.ts` |
| `INV-SYNC-4`  | **写回成功或反向同步都把失败清掉**       | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-5`  | **没有「改绑」这个动作**                 | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-6`  | **同一个文件再来一次是聚焦，不是新建**   | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-7`  | **关掉文档，句柄跟着放掉**               | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-8`  | **上下文里不留摘要副本**                 | `tests/unit/document-file-context.test.ts`                                       |
| `INV-SYNC-9`  | **没有同步目标时那一行整行不显示**       | `tests/unit/sync-status-row.test.ts`                                             |
| `INV-SYNC-10` | **已同步与未同步各说各的**               | `tests/unit/sync-status-row.test.ts`                                             |

## 大纲折叠与搜索（OUTLINE）

| 编号            | 规则                                                               | 强制点                                                                                                      |
| --------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `INV-OUTLINE-1` | **深度 ≥ 3 的分支默认收起**（根的深度是 0）                        | `tests/unit/outline-state.test.ts`, `tests/unit/outline-tree.test.ts`, `tests/e2e/outline-collapse.spec.ts` |
| `INV-OUTLINE-2` | **收起只隐藏后代**；标题行与折叠按钮保留                           | `tests/unit/outline-state.test.ts`, `tests/unit/outline-tree.test.ts`, `tests/e2e/outline-collapse.spec.ts` |
| `INV-OUTLINE-3` | **搜索期间忽略折叠**；命中的都可见、不渲染折叠按钮                 | `tests/unit/outline-state.test.ts`, `tests/e2e/outline-collapse.spec.ts`                                    |
| `INV-OUTLINE-4` | **换文档；覆盖清零**；搜索词保留                                   | `tests/unit/outline-state.test.ts`, `tests/e2e/outline-collapse.spec.ts`                                    |
| `INV-OUTLINE-5` | **同名标题变歧义；丢弃它的覆盖**；不挪到别处                       | `tests/unit/outline-state.test.ts`, `tests/unit/outline-tree.test.ts`                                       |
| `INV-OUTLINE-6` | **跳到一个标题；把它的祖先写为展开**                               | `tests/unit/outline-state.test.ts`, `tests/e2e/outline-collapse.spec.ts`                                    |
| `INV-OUTLINE-7` | **高亮被收起挡住；给出入口行**；入口是**挡住它的那层祖先**         | `tests/unit/outline-state.test.ts`, `tests/unit/outline-tree.test.ts`, `tests/e2e/outline-collapse.spec.ts` |
| `INV-OUTLINE-8` | **状态属于别的文档；覆盖视为空**；换文档的第一帧不显示旧文档的折叠 | `tests/unit/outline-state.test.ts`                                                                          |

## 预览位置恢复（PREVIEW）

| 编号            | 规则                                                     | 强制点                                                                                |
| --------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `INV-PREVIEW-1` | **排版变了；按事实给的那一行放回**；预览自己放自己       | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-2` | **事实给不出那一行；不放**；同步关着时预览待在自己的地方 | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-3` | **内容变了；不放**；那一行已经不是那一行；由事实重新对齐 | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-4` | **产物还没到（内容身份为空）；那不是内容变了**；放得回去 | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-5` | **读者动了视口；收手**；不跟他抢                         | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-6` | **浏览器锚定的补偿；不算读者动**；与内容同向且不超过它   | `tests/unit/preview-restoration.test.ts`                                              |
| `INV-PREVIEW-7` | **漂了；再放一次**                                       | `tests/unit/preview-restoration.test.ts`, `tests/e2e/workbench-source-scroll.spec.ts` |
| `INV-PREVIEW-8` | **没放过；不再核对**                                     | `tests/unit/preview-restoration.test.ts`                                              |

## 预览缓存与失效（PCACHE）

| 编号           | 规则                                                      | 强制点                                                                                                                          |
| -------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `INV-PCACHE-1` | **缓存的身份；文档 ＋ 模式 ＋ Markdown 哈希 ＋ 配置版本** | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`, `tests/unit/memory-preview-cache.test.ts` |
| `INV-PCACHE-2` | **内容变了；缓存失效**                                    | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`                                            |
| `INV-PCACHE-3` | **配置变了；缓存失效**                                    | `tests/unit/preview-activation.test.ts`, `tests/unit/tasks-preview-identity.test.ts`                                            |
| `INV-PCACHE-4` | **算完了的那份；直接用缓存引用，不重算**                  | `tests/unit/preview-activation.test.ts`, `tests/unit/memory-preview-cache.test.ts`                                              |
| `INV-PCACHE-5` | **切走；还没算完的那条被丢掉**                            | `tests/unit/preview-activation.test.ts`                                                                                         |
| `INV-PCACHE-6` | **容量按字节算；LRU 淘汰**                                | `tests/unit/memory-preview-cache.test.ts`                                                                                       |
| `INV-PCACHE-7` | **认不出的信封、伪造的哈希；拒收**                        | `tests/unit/tasks-preview-identity.test.ts`, `tests/unit/memory-preview-cache.test.ts`                                          |

## A4 分页产物与一致性（PAGE）

| 编号         | 规则                                                                                                   | 强制点                                       |
| ------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| `INV-PAGE-1` | **页数 == 页面里数出来的页数**；`total` 与 `.pagedjs_page` 的个数相等；少一页就是没分完                | `tests/e2e/pagination-shared-dom.spec.ts`    |
| `INV-PAGE-2` | 每一页的**纸张尺寸** == 文档设定的那张纸；与打印宿主同一份尺寸                                         | `tests/e2e/image-capture.spec.ts`            |
| `INV-PAGE-3` | 页里带着**正文与行号映射**；`data-line` 的行号合法且覆盖到最后一行                                     | `tests/e2e/pagination-shared-dom.spec.ts`    |
| `INV-PAGE-4` | 分页**宿主不留残骸**；宿主清空、样式回到基线                                                           | `tests/e2e/pagination-shared-dom.spec.ts`    |
| `INV-PAGE-5` | **预览的页与导出图的页是同一张纸**；两处量出来的宽高相等 三条路（预览 / 导出图 / PDF）因此是同一份分页 | `tests/e2e/paginated-preview-parity.spec.ts` |

## 导出图片质量草稿与提交（QUALITY）

| 编号            | 规则                                                                     | 强制点                                                               |
| --------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `INV-QUALITY-1` | **质量夹在 0..100 并取整**；界面给什么都要夹                             | `tests/unit/document-options.test.ts`                                |
| `INV-QUALITY-2` | **滑块拖动时只改草稿，不进文档**；拖一次经过的那些中间值一个都不写进文档 | `tests/e2e/image-export.spec.ts`                                     |
| `INV-QUALITY-3` | **一次手势提交一次**；拖一次算一次；按一次键算一次                       | `tests/e2e/image-export.spec.ts`                                     |
| `INV-QUALITY-4` | **没变就不提交**                                                         | `tests/e2e/image-export.spec.ts`, `tests/unit/quality-draft.test.ts` |
| `INV-QUALITY-5` | **质量进导出请求**；那一版的质量                                         | `tests/unit/export-service.test.ts`                                  |

## 用户通知与消息词表（NOTIFY）

| 编号           | 规则                                                                                                | 强制点                            |
| -------------- | --------------------------------------------------------------------------------------------------- | --------------------------------- |
| `INV-NOTIFY-1` | **会通知的类别都有可行动的那一句** 没有；用户只看到通用那句；加一个会通知的类别；**必须同时给一句** | `scripts/check-notify-surface.ts` |
| `INV-NOTIFY-2` | **会通知的类别都在词表里** 不在；通知发不出去                                                       | `scripts/check-notify-surface.ts` |

## 日志与可观测性边界（LOG）

| 编号        | 规则                                                                                                                                                                                                                                                                            | 强制点                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `INV-LOG-1` | **Web 端只发射日志、不接触文件系统**；不存在 `open_log_directory` 原生命令与前端日志目录路径端口                                                                                                                                                                                | `scripts/check-command-admission.ts`, `tests/unit/host-platform.test.ts`                    |
| `INV-LOG-2` | **诊断锚点贯通**；受控 `diagnostic_id`（`e-\d+`）进入 `reportPayload` 并被原生 `web_event` 保留，非法值忽略                                                                                                                                                                     | `tests/unit/log-payload.test.ts`, `src-tauri/src/logging/web.rs`                            |
| `INV-LOG-3` | **级别单一真相**；`[log] level` 同时约束原生 `tracing` 与 `web_event`（`off` 全停，`warn` 过滤 `INFO` 事件）                                                                                                                                                                    | `src-tauri/src/logging/web.rs`                                                              |
| `INV-LOG-4` | **无重复原生命令埋点**；`files.ts` / `workspaceStore.ts` 经 `invokeNative` 透传 `callId`，不发重复埋点                                                                                                                                                                          | `tests/unit/tauri-invoke-native.test.ts`                                                    |
| `INV-LOG-5` | **去重有界且可恢复**；`ErrorCapture` 抑制窗口带 TTL 与上限并使用单调时钟，不永久静默整次会话                                                                                                                                                                                    | `tests/unit/capture.test.ts`                                                                |
| `INV-LOG-6` | **每条落盘失败记录必须可定位**；`category` + `source` 同时在场，`source` 只剩种类或缺失 = 管道缺陷：捕获链算不出定位就明写 `locator-absent`（原生侧对缺 `source` 的 `page_error` 补写同一句），拒绝值每种形态都带内容或明说（`名字@帧`、有界字符串前缀、有界 JSON、标量字面量） | `tests/unit/capture.test.ts`, `tests/unit/failures.test.ts`, `src-tauri/src/logging/web.rs` |

## 外来 HTML 净化边界（HTML）

| 编号         | 规则                                                                                                                                                                                                                | 强制点                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `INV-HTML-1` | **URL 只放行那几种**；片段、相对路径、http(s)、mailto；`javascript:`、`data:text/html`、`vbscript:`、`file:`、协议相对 `//host` 一律拒绝；图片才放行 `data:image/*;base64` 与 `blob:https://`；带控制字符的一律拒绝 | `tests/unit/html-boundary.test.ts` |
| `INV-HTML-2` | **样式只留白名单那几条**；白名单外、`!important`、`url()`、`var()`/`env()`/`attr()`/`expression()` 一律去掉；剩下的按原样拼回                                                                                       | `tests/unit/html-boundary.test.ts` |
| `INV-HTML-3` | **颜色只认 HEX/RGB**；具名色、`oklch()`、`rgb(var(--x))` 一律抛错；抛错而不是改写成别的                                                                                                                             | `tests/unit/html-boundary.test.ts` |
| `INV-HTML-4` | **片段引用按新 id 改写**；`href`、`style`/`fill`/`stroke` 里的 `url(#id)`、`aria-labelledby` 都要改；认不出的 id 原样留下；别的属性不动                                                                             | `tests/unit/html-boundary.test.ts` |
| `INV-HTML-5` | **净化之后剩下什么**；脚本、内嵌框架、样式表、事件属性、`javascript:` 链接 一律没有；语义（figcaption）与公式（MathML）与图形（SVG）还在；作者的类名只留注册过的那几个                                              | `tests/unit/html-boundary.test.ts` |

## 界面契约（UI）

| 编号       | 规则                                                                                                                                                    | 强制点                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `INV-UI-1` | **内置主题的反色配对过 3.0:1**（面 `primarySurfaceDeep` × 字 `primaryInkHighlight` ✓ UI 件口径 ✓）；配方消费令牌 ⇒⇒ 配对失调 = 那套主题下反色整体失明 ✗ | `scripts/check-ui-theme-contract.ts`, `tests/unit/ui-theme-contract.test.ts` |

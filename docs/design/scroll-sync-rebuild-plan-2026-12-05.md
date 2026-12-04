# 滚动同步重建计划（2026-12-05）

- 日期：2026-12-05
- 状态：实施中（U0 已定；U1–U3 已写，待本机 `bun run check`）
- 关联：[总体设计 §4.3 视图同步](Markdown编辑器总体设计方案_V0.2.11.md#43-视图同步三栏联动)（前提、规则与 `INV-SYNC-n`，以它为准）/ [上一份落地计划](scroll-sync-model-2026-12-03.md)（已被本计划取代）/ [CI-19](../ci-incidents.md)
- 分支：从 `architecture-refactor` 的 `c11dc9f` 开 `scroll-sync-rebuild`

## 一、摘要

按总体设计 §4.3（2026-12-05 修订）重建滚动同步：顶层输入门限保证单一操作；位置只记在每个 docId 一份的唯一事实里，由上层在触发时测量；位置同步只响应输入视图上的视口变化；内容同步与位置同步各有 ready。新模块先写好并单测，再用**一次提交**接线并删除旧机制。现在做，是因为 12-03 到 12-04 的 25 个提交一直在"判断滚动来源"这个前提上补洞，而且还欠着一个洞。

## 二、问题界定

**现状**：位置同步靠判断滚动事件的来源，叠了五层过滤，每层只挡一部分：

| 过滤 | 位置 | 挡的是 |
| --- | --- | --- |
| `ScrollOwner.originOf` | `src/components/workspace/sourceScroll.ts:67`，Editor/ReadingPreview/PagedPreview 各用一份 | 应用自己刚写的那一下 |
| 内容替换后认领 | `ReadingPreview.tsx:52`、`PagedPreview.tsx:40` | 换内容后浏览器挪的那一下 |
| `directScroll` + `layoutKey` 分支 | `Editor.tsx:80`、`sourceLayout.ts:115` | 编辑器重排 |
| 闸门的拖动分支 | `inputGate.ts:34`、`App.tsx:445` | 拖分隔条期间 |
| 测量值没变就不派 | `positionTruth.ts` 的 `flush` | 程序落位的回环 |

**痛在哪**：

1. **非用户滚动的来源列不完**，每多一种就要多一处认领。上一份计划 §3.2 记的"面板只认领了一半"就是这样来的。
2. **过滤彼此重叠**：上一份计划 §3.2 记录了两处"摘掉仍然绿"。
3. **位置存了六份**：DOM `scrollTop`、模块级 `anchors`（`sourceScroll.ts:31`）、`positionTruth` 里两份、`previewLine`（`App.tsx:402`）、`sessions.position`、`tabEditorGeometry`（`App.tsx:404`）。它们之间靠带容差的比较同步：`sourceScroll.ts:71` 的 `< 1`、`App.tsx:420` 的 `> 1`。
4. **门限实现错了**：设计意图是全局单一操作、并发输入打断用户（上一份计划 §6 写的"全局单一行为：滚动 ✓ 键入 ✓ 拖拽分隔条 ✓"）。实现只覆盖了合成期间的滚动（`inputGate.ts:13`），用的是通知（`App.tsx:469`），打断不了用户。
5. **闭包过期**（读代码得出，未实测）：`handleResizeActive(false)`（`App.tsx:445`）和 `handleCompositionChange(false)`（`App.tsx:455`）交给 rAF 的 `flushTruth`（`App.tsx:901`）是旧闭包，看到的 `resizing`/`composing` 仍为 `true`，直接返回。
6. **前提问题早于这一串提交**：V0.2.10 §4.3 写的就是"程序性滚动加来源标记避免循环"，基线 `2dfbf21` 的 `App.tsx:406` 已有 `isOwnScroll`。

**期望**：单一操作由顶层门限保证；位置只记在唯一事实里（每个 docId 一份，只留必要、有限的信息）；视口的变化来源有限；两栏互不监听。

## 三、需求

| 编号 | 需求（做完之后能观察到什么） |
| --- | --- |
| R1 | 并发输入（任意两路输入交叠，无论落在哪个视图）弹出对话框打断用户 |
| R2 | 拖分隔条、改窗口宽度、用宽度对话框改宽度后，两栏视口顶部的源行不变 |
| R3 | 用户在一栏滚动，另一栏跟到对应源位置（编辑器 → 预览：含该行的块；预览 → 编辑器：块起始行） |
| R4 | 程序放置引起的滚动不会让另一栏移动 |
| R5 | 用户滚动编辑器时，编辑器的视口不被任何程序写入改变（CI-19 缺陷 ①） |
| R6 | 应用放置编辑器后，编辑器自身的几何变化不撤回这次放置（CI-19 缺陷 ②） |
| R7 | 内容同步或位置同步未 ready 时，预览的滚动不带动编辑器；ready 时预览对齐编辑器的当前位置，不追认 |
| R8 | 大纲点击：编辑器与预览都把标题放在视口顶；预览未就绪时，就绪后落到该标题 |
| R9 | 大纲当前章节随编辑器视口中心变化，包括视口高度变化；点击后显示选中项，直到下一次用户输入 |
| R10 | 同步开关关闭时两栏各自独立；打开后预览对齐编辑器 |
| R11 | 切换文档、档位，隐藏再显示面板后，编辑器回到该文档自己的位置，预览对齐编辑器 |
| R12 | 现有滚动端到端用例除第九节列出的、因设计改变而必须改断言的以外，断言不改全部通过 |

## 四、关键决定

**选中**：总体设计 §4.3（2026-12-05 修订）。要点：单一操作由门限保证；唯一事实（docId、line、pixel、block、chapter）由上层测量、取代其他位置副本；位置同步只响应输入视图上的视口变化；两个触发；两个 ready。

**否掉的选项**：

| 选项 | 为什么否掉 |
| --- | --- |
| 沿上一份计划的"可能的形状"，把面板认领推广到重排 | 仍在列不完的来源上逐个认领 |
| 第三方位置值加每栏意图窗口（本轮讨论中先提出过） | 在给一个本可以不存在的状态空间设计规则；有了单一操作前提就不需要 |
| 回退到 `2dfbf21` 或 V0.2.10 的设计 | 两者都以"判断滚动来源"为前提，CI-19 会回来 |
| 逐个 `git revert` | 要保留的部分（`mdHash`、`snapToPixel`、块坐标、按文档存储）和要去掉的 `positionTruth` 同在 `85e3593` 里 |
| 从 HEAD 逐步改，每步保持全绿 | 前提只能二选一，中间态必然两套前提共存，还要为中间态写守卫 |
| 门限用通知、不打断 | 通知打断不了用户，并发状态仍然存在，下游就得为它设计状态 |

**做法：逐模块写，一次切换**。U1–U3 的新代码不接线；U5 用一次提交完成接线和删除。

**退路**：U5 只包含接线和删除，不夹带其他改动。出问题时 `git revert <U5>` 即回到旧模型。回退提交里同时把 U4 中在旧代码上本来就红的用例标为 `test.fixme` 并登记到 `docs/contracts/known-failures.md`，保证主干仍是绿的。U1–U3 是没接线的模块，可以保留。

## 五、总体设计

### 5.1 模块

| 模块 | 职责 | DOM |
| --- | --- | --- |
| `src/application/input/inputGate.ts`（新，取代 `application/sync/inputGate.ts`） | 记录进行中的输入（按键、指针、合成）与输入视图；判定并发 | 无 |
| `src/components/workspace/InputConflictDialog.tsx`（新） | 并发时打断用户的对话框，用共享对话框外壳 | 有 |
| `src/application/sync/viewSync.ts`（新，取代 `positionTruth.ts`） | 每个 docId 一份唯一事实；两个触发、两个 ready、帧末结算；触发时经端口测量、写事实、按事实放置 | 无 |
| `src/application/sync/contentBaseline.ts` | 不变 | 无 |
| `src/core/model/sourceLayout.ts` | 按 `line + pixel` 求放置像素（`pixel` 夹到当前行高以内）；去掉锚点与 `layoutKey` | 无 |
| `src/components/editor/Editor.tsx` | 提供测量（line、pixel、中心行）与放置端口；自身几何变化时按事实重新放置（用户输入期间暂停） | 有 |
| `ReadingPreview.tsx`、`PagedPreview.tsx` | 提供"读当前块起始行""对齐到某行"；`overflow-anchor: none` | 有 |
| `App.tsx` | 只做接线：门限、同步规则、内容基线、大纲派生 | 有 |

### 5.2 接口形状（草案，U1/U2 定稿）

```ts
// application/input/inputGate.ts
export type View = 'editor' | 'preview' | 'outline';
export type GateInput =
  | {type: 'press'; view: View; source: 'key' | 'pointer' | 'composition'}   // 开始按住
  | {type: 'release'; source: 'key' | 'pointer' | 'composition'}
  | {type: 'instant'; view: View};                                           // wheel、touchstart 等没有按住状态的输入
// createInputGate(now?: () => number)：时钟注入，用于判断滚轮是否同一串
export interface InputGate {
  accept(input: GateInput): 'accepted' | 'conflict';   // conflict ⇒ App 弹对话框
  inputView(): View | null;
  clearInputView(): void;                              // 放置写到了输入视图时调用
  reset(): void;                                       // 对话框关闭后
}

// application/sync/viewSync.ts
export interface Truth {
  readonly docId: string;
  readonly line: number;                                    // 编辑器视口顶部所落的源行
  readonly pixel: number;                                   // 该行行盒内的偏移
  readonly block: {readonly start: number; readonly end: number} | null; // 无效时 null
  readonly chapter: string | null;                          // 编辑器视口中心所属章节的标题 id
}
export interface ViewSyncPorts {                            // 视图只提供端口，不提交位置
  measureEditor(): {line: number; pixel: number; chapter: string | null};
  measurePreview(): {start: number; end: number} | null;    // 不可测时 null
  placeEditor(line: number, pixel: number): void;
  alignPreview(line: number): void;
}
export type SyncEvent =                                     // 事件不携带位置
  | {type: 'scrolled'; view: 'editor' | 'preview'}          // 只有输入视图上的才会被送进来
  | {type: 'edited'}                                        // 编辑器内容变了（编辑是编辑器上的输入）
  | {type: 'navigated'}                                     // 大纲点击已放好编辑器
  | {type: 'editor-reshaped'}                               // 编辑器自身几何变了：按事实重新放置、重测 chapter
  | {type: 'content-synced'; synced: boolean}               // false 时 block 置 null
  | {type: 'preview-alignable'}                             // 就绪、显示、档位切换
  | {type: 'sync-enabled'; enabled: boolean}
  | {type: 'document-switched'; docId: string};             // 按该文档的事实放置两栏
export interface ViewSync {
  dispatch(event: SyncEvent): void;
  settle(): {placed: readonly ('editor' | 'preview')[]; chapterChanged: boolean};
                                                            // 帧末调用；placed 含输入视图时 App 清空输入视图
  ready(): boolean;                                         // 内容同步与位置同步都 ready
  truth(docId: string): Truth;                              // 读事实（大纲、会话切换用）
}
```

### 5.3 数据流

```
输入事件 ──▶ 输入门限 ──conflict──▶ 对话框（打断用户）
                │ accepted
                ▼
          输入视图 = X
滚动事件(X) ──▶ viewSync.dispatch('scrolled', X)      滚动事件(非 X) ──▶ 丢弃
                │
           帧末 settle：另一栏按事实跟上一跳 ⇒ 放置写到输入视图时才清空输入视图
```

### 5.4 会话

`EditorPosition`（`src/application/sessions/documentSessions.ts`）里的 `scrollTop`、`sourceAnchor`、`editorLayoutKey` 删除，位置只在 `viewSync` 的事实里；选区与 `scrollLeft` 留在会话；`previewScrollTop` 只在同步关闭时使用，不进事实。会话只在内存，不需要兼容旧形状。

### 5.5 逐提交去留（`2dfbf21..c11dc9f`）

| 提交 | 内容 | 去留 |
| --- | --- | --- |
| `ebbeae4` | CI-19 修法：判据是位置；锚点归模块 | 去（用例 `:190`、`:226` 留作验收） |
| `b8db327` `72dd781` `20383ae` `dd7e108` | scrollCoordinator、面板持有位置 | 去（coordinator 已在 `85e3593` 删除，`ScrollOwner` 仍在） |
| `7db5d24` | 行缝对齐；两段式还原 | 行缝对齐留；两段式还原去 |
| `85e3593` | `positionTruth`、`contentBaseline`、`mdHash`、`snapToPixel`、`previewSourceBlocks`、`layoutKey`、按文档的 Map | `contentBaseline`、`mdHash`、`snapToPixel`、`previewSourceBlocks` 留；`positionTruth`、`layoutKey`、`previewLine` 去 |
| `8c89aac` | 两个槽；预览认领内容替换 | 去 |
| `a43d374` | 合成期间滚动丢弃并通知 | 去（被门限取代）；文案按对话框改写 |
| `84ffb79` | 位置上报收成一处 | 去 |
| `ef4f079` `c25278a` `27606b9` | 拖动闸门；`editorAt` 读数修正；`check:sync` 脚本 | 闸门与 `onResizeActive` 去；读数修正与脚本留 |
| `d3cfd04` | 大纲按中心判章节的用例 | 留 |
| `412fff7` | 先落定再记账 | 去 |

## 六、实施单元

### U0 设计

| 字段 | 内容 |
| --- | --- |
| 目标 | 总体设计 §4.3 按单一操作模型重写；本计划；上一份计划标为已取代；文档导航更新 |
| 改动面 | 总体设计 §4.3 与文首修订说明；本文件；`scroll-sync-model-2026-12-03.md` 状态行；`docs/README.md` |
| 验收 | 你审过；`bun run format:check` 通过 |
| 依赖 | 无 |
| 落点文档 | 总体设计 §4.3 |

### U1 输入门限（不接线）

| 字段 | 内容 |
| --- | --- |
| 目标 | 单一操作的判定成为纯模块；对话框组件写好 |
| 改动面 | 新增 `src/application/input/inputGate.ts`、`tests/unit/input-gate.test.ts`（重写）、`InputConflictDialog.tsx`、`application/messages.ts` 里的对话框文案 |
| 验收 | 单测：按住一路时另一路到来 ⇒ conflict（键 + 指针、合成 + 滚轮、指针 + 键，跨视图与同视图都算）；没有按住时连续输入 ⇒ accepted，输入视图跟着最后一次输入；另一个指针按下 ⇒ conflict；一串滚轮只在开头判冲突、后续不改输入视图；`clearInputView` 之后输入视图为空；`resume` 后状态清零。对应 `INV-SYNC-16`、`INV-SYNC-7` 的门限一侧 |
| 依赖 | U0 |
| 落点文档 | 总体设计 §4.3.1 |

### U2 同步规则（不接线）

| 字段 | 内容 |
| --- | --- |
| 目标 | 唯一事实、两个触发、两个 ready、帧末结算成为纯模块 |
| 改动面 | 新增 `src/application/sync/viewSync.ts`、`tests/unit/view-sync.test.ts` |
| 验收 | 用假端口（记录测量与放置调用）的单测：事实每个 docId 一份、只有五个字段、切换文档后原文档的事实保持不变（1）；视图从不写事实，事实只在触发时经端口测量（15）；`content-synced: false` 把 `block` 置 `null`、`preview-alignable` 后重新测量 `block`；`editor-reshaped` 按事实重新放置编辑器、`line` 不变、只重测 `chapter`（13）；编辑器 `scrolled` ⇒ 预览对齐编辑器行（18）；预览 `scrolled` ⇒ 编辑器放到块起始行（18）；同一帧多次 `scrolled` 只结算一次（6）；内容不同步时不响应，`content-synced: true` 后按编辑器当前行对齐预览、不追认之前的预览滚动（11/17）；欠着放置时位置同步不 ready、预览上的 `scrolled` 不响应（17）；就绪时先量编辑器再对齐预览（10/17）；`preview-alignable` ⇒ 预览对齐编辑器（18）；`navigated` ⇒ 预览对齐编辑器（2/10）；同步关闭时不放置，打开时预览对齐编辑器；`document-switched` ⇒ 原文档的事实保留、两栏按新文档的事实放置 |
| 依赖 | U0 |
| 落点文档 | 总体设计 §4.3.5、§4.3.6 |

### U3 面板的纯函数部分（不接线）

| 字段 | 内容 |
| --- | --- |
| 目标 | 按 `line + pixel` 求放置像素的纯函数；测量 line、pixel 的纯函数 |
| 改动面 | `src/core/model/sourceLayout.ts`：新增 `placementTop(line, pixel, geometry)`（`pixel` 夹到当前行高以内）与 `measureAt(top, geometry)`；锚点与 `layoutKey` 相关函数先保留（U5 删）；`tests/unit/source-scroll.test.ts` 增加对应用例 |
| 验收 | 单测：几何变化后按 `line + pixel` 放置仍落在同一逻辑行；行高变小时 `pixel` 不越过本行；行高不变时放置与原像素一致；`snapToPixel` 与包含判定的用例保持通过 |
| 依赖 | U0 |
| 落点文档 | 总体设计 §4.3.8 |

### U4 先写判别用例，在旧代码上跑

| 字段 | 内容 |
| --- | --- |
| 目标 | 新增用例在**旧代码**上跑一遍并记录红绿，作为切换前后的对照 |
| 改动面 | `tests/e2e/workbench-source-scroll.spec.ts` 新增：(a) 用宽度对话框改编辑器宽度，两栏源行不变（R2，预期红）；(b) 不派任何输入，直接写预览 `scrollTop`，编辑器不动（R4，预期红）；(c) 按住键时在预览里滚轮 ⇒ 出现对话框（R1，预期红）；(d) 合成期间点击大纲 ⇒ 出现对话框（R1，预期红）；(e) 窗口高度变化后大纲当前章节按新中心更新（R9，预期红）；(f) 关闭同步各自滚动、打开后预览对齐编辑器（R10，预期绿，作回归保护） |
| 验收 | 每条在旧代码上的结果写进第九节；预期红而实际绿的，说明用例没有判别力，改用例，不进 U5 |
| 依赖 | 无（可与 U1–U3 并行） |
| 落点文档 | 本计划第九节 |

### U5 切换（一次提交）

| 字段 | 内容 |
| --- | --- |
| 目标 | App 接上门限与同步规则；旧机制全部删除 |
| 改动面 | **接线**：`App.tsx`、`Editor.tsx`、`ReadingPreview.tsx`、`PagedPreview.tsx`、`documentSessions.ts`；输入事件进门限；滚动事件只在输入视图上送进 `viewSync`；帧末 `settle`；对话框。**删除**：`application/sync/positionTruth.ts` 与 `tests/unit/position-truth.test.ts`（事实改由 `viewSync` 持有）；`application/sync/inputGate.ts`；`sourceScroll.ts` 的 `ScrollOwner`、`createScrollOwner`、`anchors` 及其读写、`ScrollPlacement`；`sourceLayout.ts` 的 `SourceAnchor`、`sourceAnchorAt`、`sourceAnchorTop` 与 `layoutKey`；Editor 的 `owner`、`directScroll`、`markScrollIntent`、`handleScroll` 的来源判断；两个预览组件的 `owner`、内容替换认领、`onScroll` 的来源判断；App 的 `previewLine`（同步关闭时的预览位置改用会话的 `previewScrollTop`）、`lastEditorGeometry`、`tabEditorGeometry`、`restorePane`、`resizing`/`handleResizeActive`、`positionSyncAllowedNow`、`reportPosition`、`truths` 一族、`flushTruth`、`previewOwnLine`、`handleEditorScroll`/`handlePreviewScroll` 里的来源判断；`ResizablePanes` 的 `onResizeActive`（确认无其他用途后）。**搬移**（不是删除）：Editor 的几何观察（`ResizeObserver`、`MutationObserver`、`document.fonts`）留在编辑器内，只服务于保持逻辑行。代码注释里的 `INV-SYNC-n` 按新编号对齐 |
| 验收 | `bun run check:sync` 通过；R12；U4 的 6 条在新代码上通过；`grep` 不到 `ScrollOwner`、`originOf`、`notePlacement`、`positionTruth`、`layoutKey`、`dragging` |
| 依赖 | U1、U2、U3、U4 |
| 落点文档 | 总体设计 §4.3.9（强制点列与代码一致） |

### U6 判别复核与收口

| 字段 | 内容 |
| --- | --- |
| 目标 | 每个强制点摘掉都能变红；文档收口 |
| 改动面 | 只临时改代码，复原后不提交；收口改 `CHANGELOG.md`、`docs/ci-incidents.md` 的 CI-19（补"根因在前提"并指向本计划）、本计划状态、`docs/README.md` |
| 验收 | 第九节判别表每一行都实际变红过；复原后全绿；全量端到端连续两次通过；滚动 spec 重复 20 次全过 |
| 依赖 | U5 |
| 落点文档 | 本计划第九节；CHANGELOG |

**顺序**：U0 → U1、U2、U3（三者互不依赖）→ U5 → U6；U4 可与 U1–U3 并行，但必须在 U5 之前。

## 七、范围边界

**本轮做**：U0–U6。

**延后做**：
- 第 452 行"内容实际宽度为面板宽度和最大宽度的较小值"与 §4.3.4"拖动宽度不改变视口"的文字是否需要统一：按设计讨论结论，以 §4.3.4 为准；若实现里预览在窄面板下会重排，在 U5 按设计修实现，第 452 行的措辞收口时一并复核。
- `PagedPreview` 与 `ReadingPreview` 与滚动无关的重复。
- 上一份计划正文的瘦身（按文档生命周期指南，收口后处理）。

**明确不做**：
- 不改共享坐标、像素网格、内容基线判据、大纲读编辑器中心。
- 不引入状态库。
- 不改导出与预览产物的内容契约。
- 不放松端到端断言（第九节列出的、因设计改变而改断言的除外，每条写明原因）。

## 八、风险与依赖

| 风险 | 触发条件 / 迹象 | 应对 |
| --- | --- | --- |
| 合成线程先滚动，主线程晚一帧才知道输入视图 | 用户刚开始滚预览的第一下，预览随即被拉回 | 两栏的 `wheel`、`touchstart` 监听注册为 `passive: false`（不调用 `preventDefault`），保证输入事件先于滚动被处理 |
| 拖滚动条可能也在合成线程 | 拖预览滚动条时编辑器不跟 | U4 补一条用真实鼠标拖滚动条的用例；不行再看 `pointerdown` 的时序 |
| 端到端辅助函数的合成事件 | `editorAt`/`previewAt` 派 `pointerdown` 但不派 `pointerup`，门限会认为指针一直按着 | 辅助函数补派 `pointerup`；这是测试驱动方式的修正，不改断言 |
| 用例只写 `scrollTop`、不派输入，却断言另一栏跟随 | U4 盘点时发现 | 这类用例测的是旧前提，按新规则改成派输入，并在 U5 提交说明里逐条列出 |
| `:611` 断言的是通知 | 设计改为对话框 | 断言改为对话框出现，属于设计改变，在第九节列出 |
| `:226` 可能落在位置同步未 ready 的那一帧里 | U5 后 `:226` 红 | 先确认用例的预览滚动是否发生在放置那一帧内；是的话属于设计改变（不 ready 不追认），否则是实现问题 |
| 一边主动滚动一边开始打字不被拦下 | 一串滚轮只在开头判冲突 | 这是有意的取舍：它与惯性滚动在事件上分不开，拦下它就会把惯性滚动后的打字也误判成冲突（设计 §4.3.1） |
| 执行环境 | 这次会话不能在本机跑 `bun` 与 Playwright | U0–U3 在这里写；U4–U6 在本机跑 |

## 九、验证

**命令**：

- 每个单元：`bun run typecheck`、`bun run lint`、`bun run format:check`、`bun run test:unit`
- U4、U5：`bun run check:sync`
- U6：`bun run test:e2e` 连续两次；`bunx playwright test tests/e2e/workbench-source-scroll.spec.ts --repeat-each=20`

**判定**：全部退出码为 0；U4 在旧代码上的结果与预期一致。

**U4 在旧代码上的结果**：待填。

**因设计改变而改断言的用例**：`:611`（通知 → 对话框）。其余如有，U5 时补在这里并写明原因。

**判别表**（U6 逐条摘、只摘一处、摘完复原）：

| 强制点 | 摘掉的方式 | 必须变红的 |
| --- | --- | --- |
| 门限打断（16） | 冲突时不弹对话框 | U4(c)、U4(d) |
| 只响应输入视图（7） | 非输入视图的滚动也送进同步 | U4(b) |
| 放置写到输入视图时清空（7） | 不清空 | `:226`（预期） |
| 两个 ready（17） | 位置同步不设 ready | `:251` |
| 基线（11） | 基线不成立也同步 | `:251` |
| 预览可对齐时对齐（18） | 去掉 `preview-alignable` | `:713`、`:802` |
| 编辑器按事实重新放置（13/19） | 编辑器几何变化不按事实放置 | U4(a)、`:571`、`:591` |
| 事实按文档保有（1） | 切换文档时丢弃原文档的事实 | `:656` |
| 大纲随视口重算（9） | 只在滚动时重算 | U4(e) |
| 大纲按中心（9） | 按视口顶判章节 | `:162` |

**未验项**：macOS 上 `passive: false` 与 `scrollend` 的行为（U6 手动验证一次）。

**需求-验证对照**：

| 需求 | 由哪条验证证明 | 证据落点 |
| --- | --- | --- |
| R1 | U4(c)(d)、U1 单测 | U5 提交说明 + 本节 |
| R2 | U4(a)、`:571`、`:591`、`:713` | 同上 |
| R3 | `:99`、`:151` | 同上 |
| R4 | U4(b)、U2 单测 | 同上 |
| R5 | `:190`、`:317` | 同上 |
| R6 | `:190` | 同上 |
| R7 | `:251`、`:290`、U2 单测 | 同上 |
| R8 | `:802`、U2 单测 | 同上 |
| R9 | `:99`、`:162`、U4(e) | 同上 |
| R10 | U4(f)、U2 单测 | 同上 |
| R11 | `:656`、`:713` | 同上 |
| R12 | 全量端到端 | U6 记录 |

## 十、资料与来源

- 总体设计 §4.3（2026-12-05 修订）；V0.2.10 §4.3（对照）。
- 提交历史 `2dfbf21..c11dc9f`（从本机仓库的 pack 只读读取）。
- [CI-19](../ci-incidents.md)。
- 外部：[`passive` 事件监听](https://developer.mozilla.org/docs/Web/API/EventTarget/addEventListener#passive)、[CSS `overflow-anchor`](https://developer.mozilla.org/docs/Web/CSS/overflow-anchor)。

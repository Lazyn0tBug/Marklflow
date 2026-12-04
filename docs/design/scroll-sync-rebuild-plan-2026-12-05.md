# 滚动同步重建计划（2026-12-05）

- 日期：2026-12-05
- 状态：计划中（U0 设计已写，待审）
- 关联：[总体设计 §4.3 视图同步](Markdown编辑器总体设计方案_V0.2.11.md#43-视图同步三栏联动)（规则与 `INV-SYNC-n`，以它为准）/ [上一份落地计划](scroll-sync-model-2026-12-03.md)（已被本计划取代）/ [CI-19](../ci-incidents.md)
- 分支：从 `architecture-refactor` 的 `c11dc9f` 开 `scroll-sync-rebuild`

## 一、摘要

把滚动同步的前提从"滚动事件是读者的动作，除非证明是应用造成的"换成"读者位置是源坐标里的一个值 `P`，只有读者的输入能改它；编辑器与预览是它的投影"。新模块先在旁边写好并单测，再用**一次提交**接线、删掉旧机制。现在做，是因为 12-03 到 12-04 的 25 个提交一直在旧前提上补洞，而且还欠着一个洞（改宽度时两栏错位）。

## 二、问题界定

**现状**：位置同步靠滚动事件反推"这一下是谁造成的"，叠了 5 层过滤，每层只挡一部分：

| 过滤 | 位置 | 挡的是 |
| --- | --- | --- |
| `ScrollOwner.originOf` | `src/components/workspace/sourceScroll.ts:67`，在 Editor/ReadingPreview/PagedPreview 各用一份 | 应用自己刚写的那一下 |
| 内容替换后认领 | `ReadingPreview.tsx:52`、`PagedPreview.tsx:40` | 换内容后浏览器挪的那一下 |
| `directScroll` + `layoutKey` 分支 | `Editor.tsx:80`、`sourceLayout.ts:115` | 编辑器重排 |
| 闸门的拖动分支 | `inputGate.ts:34`、`App.tsx:445` | 拖分隔条期间 |
| 测量值没变就不派 | `positionTruth.ts` 的 `flush` | 程序落位的回环 |

**痛在哪**（都有证据）：

1. **非用户滚动的来源是开放集合**：内容替换、宽度重排、字体、图片、侧栏过渡、浏览器滚动锚定（两个面板都没设 `overflow-anchor`）。每多一种就要多一处认领。上一份计划 §3.2 记的"面板只认领了一半"就是这样来的：改宽度 → 预览重排 → 被判为 `origin=user` → 编辑器被拉走 → 两栏停在不同源行。
2. **过滤彼此重叠**：上一份计划 §3.2 记录了两处"摘掉仍然绿"。
3. **位置存了 6 份**：DOM 的 `scrollTop`、模块级 `anchors`（`sourceScroll.ts:31`）、`positionTruth` 里的两份、`previewLine`（`App.tsx:402`）、`sessions.position`、`tabEditorGeometry`（`App.tsx:404`）。它们之间靠带容差的比较同步：`sourceScroll.ts:71` 的 `< 1`、`App.tsx:420` 的 `> 1`。
4. **闭包过期**（读代码得出，未实测）：`handleResizeActive(false)`（`App.tsx:445`）和 `handleCompositionChange(false)`（`App.tsx:455`）交给 rAF 的 `flushTruth`（`App.tsx:901`）是旧闭包，看到的 `resizing`/`composing` 仍为 `true`，直接返回。所以拖完、输入完之后的对齐会推迟到下一次用户滚动。
5. **错误前提早于这一串提交**：基线 `2dfbf21` 的 `App.tsx:406` 已经有 `isOwnScroll`（位置等值判断身份）。

**期望**：读者位置一份；几何变化不跨栏；程序落位天然不是意图；不需要逐个认领。

## 三、需求

| 编号 | 需求（做完之后能观察到什么） |
| --- | --- |
| R1 | 用宽度对话框、拖分隔条、改窗口、侧栏展开改变面板宽度后，两栏仍停在改变前的源位置 |
| R2 | 预览停在块中间时改宽度，预览回到同一块的同一比例处（不跳到块顶） |
| R3 | 读者在一栏滚动，另一栏跟到对应源位置（编辑器 → 预览：含该行的块；预览 → 编辑器：块起始行） |
| R4 | 读者的滚动在任何时序下都不会被应用的落位吞掉（CI-19 缺陷 ①） |
| R5 | 应用的落位不会被同帧的布局变化撤回（CI-19 缺陷 ②） |
| R6 | 没有读者输入的滚动（程序写入、浏览器自己挪）不会让另一栏移动 |
| R7 | 内容未同步时预览不被投影、预览滚动不带动编辑器；同步后按当时位置对齐，不追认 |
| R8 | IME 合成期间不同步，期间的预览滚动被丢弃并提示；合成结束后对齐 |
| R9 | 大纲点击：编辑器与预览都把标题放在视口顶；预览未就绪时，就绪后落到该标题 |
| R10 | 大纲当前章节随编辑器视口中心变化；点击后显示选中项，直到下一次读者输入 |
| R11 | 同步开关关闭时两栏各自独立；打开后预览跟到编辑器 |
| R12 | 切换文档、A4/阅读档位切换、隐藏再显示面板后回到各自文档的源位置 |
| R13 | 现有 19 条滚动端到端用例在不改断言的前提下全部通过 |

## 四、关键决定

**选中：位置是值，意图来自输入，面板是投影**（规则见总体设计 §4.3）。

**否掉的选项**：

| 选项 | 为什么否掉 |
| --- | --- |
| 沿上一份计划的"可能的形状"，把 §4.3.7 的认领推广到重排 | 仍是在开放集合上逐个认领；修完重排还有字体、图片、滚动锚定，这些一样在旧前提里 |
| 回退到 `2dfbf21`（这一串开始之前） | 那里已经有 `isOwnScroll`，是同一个错误前提加上更少的修补；CI-19 会回来 |
| 逐个 `git revert` | 要保留的部分（`mdHash`、`snapToPixel`、块坐标、按文档存储）和要去掉的 `positionTruth` 同在 `85e3593` 里，撤销会一起撤掉 |
| 从 HEAD 逐步改，每步保持全绿 | 前提只能二选一。中间态必然新旧两套前提共存，还得为每个中间态写守卫，最后再删掉，这就是补丁形态 |
| 用序号区分"应用的落位"和"读者的滚动" | 已经试过（`scrollCoordinator.ts` 的意图序号，`85e3593` 已删）；仍然是从滚动事件反推身份 |
| 只在帧回调里结算 | `ResizeObserver` 在帧回调之后、绘制之前触发，再排到下一帧就会闪一帧错位。决定让布局观察回调也作为结算点（§4.3.5） |

**做法：逐模块写，一次切换**。U1–U3 新模块不接线（"暗"着放），主干每一步都是绿的；U5 用一次提交完成接线和删除，前提一次换完。

**以哪份为准**：规则以总体设计 §4.3 为准；本计划只写实施。上一份落地计划状态改为"已被本计划取代"，正文保留。

## 五、总体设计

### 5.1 模块

| 模块 | 职责 | DOM | 依赖 |
| --- | --- | --- | --- |
| `src/core/model/readerPosition.ts` | `P` 的类型；读数（像素 → `P`）与投影（`P` → 像素）规则；文首文尾 | 无 | `sourceLayout.ts` 的 `snapToPixel`、`sourceLineIndexAt` |
| `src/application/sync/scrollSync.ts` | 状态机：每份文档的 `P`、意图窗口、需要重新投影的标记、合成、基线、开关；`settle()` | 无 | `readerPosition`、`inputGate` |
| `src/application/sync/inputGate.ts` | 只留合成：放不放行、要不要提示 | 无 | 无 |
| `src/application/sync/contentBaseline.ts` | 不变 | 无 | 无 |
| `src/components/workspace/scrollPane.ts` | 唯一的面板适配器：监听输入与 `scrollend`、观察几何、`read`/`show`、设 `overflow-anchor: none`；几何提供者分编辑器（行盒表）与预览（块表） | 有 | `readerPosition`、`sourceScroll.ts` 的几何函数 |
| `src/components/workspace/useScrollSync.ts` | 接线：建状态机、挂两个面板、帧回调与布局回调里调 `settle`、把基线/开关/合成/文档切换喂进去、把大纲行交回 App | 有 | 以上全部 |

### 5.2 接口形状（草案，U1/U2 定稿）

```ts
// readerPosition.ts
export type ReaderPosition =
  | {readonly kind: 'line'; readonly line: number; readonly frac: number}
  | {readonly kind: 'block'; readonly start: number; readonly end: number; readonly frac: number};
export function readLines(top: number, lineTops: readonly number[]): ReaderPosition;
export function readBlocks(top: number, blocks: readonly SourceBlock[]): ReaderPosition;
export function projectLines(p: ReaderPosition, lineTops: readonly number[]): number; // 目标 scrollTop
export function projectBlocks(p: ReaderPosition, blocks: readonly SourceBlock[]): number;

// scrollSync.ts
export type Pane = 'editor' | 'preview';
export type SyncInput =
  | {type: 'input'; pane: Pane; holding: boolean}   // 打开/续上意图窗口
  | {type: 'pointer-outside'}                         // 带头栏之外按下指针
  | {type: 'pointer-release'}
  | {type: 'scroll'; pane: Pane}
  | {type: 'scroll-end'; pane: Pane}
  | {type: 'layout'; pane: Pane}                      // 几何或内容变了
  | {type: 'visibility'; pane: Pane; visible: boolean}
  | {type: 'editor-content'}                          // 编辑器内容变了（任何来源）
  | {type: 'preview-replaced'}
  | {type: 'baseline'; synced: boolean}
  | {type: 'composition'; active: boolean}
  | {type: 'navigate'; line: number}
  | {type: 'sync-enabled'; enabled: boolean}
  | {type: 'document'; id: string};
export interface SyncPorts {
  read(pane: Pane): ReaderPosition | null;   // 不可见或无法测量时为 null
  show(pane: Pane, p: ReaderPosition): void;
  editorCenterLine(): number | null;
  now(): number;                             // 空闲兜底用；单测注入假时钟
}
export interface SettleResult {
  readonly outlineLine?: number;             // 有读者输入或导航时给出
  readonly dropped?: 'scroll-while-composing';
}
export interface ScrollSync {
  dispatch(input: SyncInput): void;
  settle(): SettleResult;
  position(docId: string): ReaderPosition;   // 会话保存用
}
```

### 5.3 数据流

```
输入事件 ─┐
scrollend ─┼─▶ scrollPane ─▶ dispatch ─▶ scrollSync（只记标记，不写位置）
几何变化 ─┘                                   │
                                  帧回调 / 布局回调
                                              ▼
                              settle：读带头栏 → 写 P → show 其余栏 → 大纲行
```

滚动事件只用来续上意图窗口和判断空闲，永远不直接写 `P`。

### 5.4 会话

`EditorPosition`（`src/application/sessions/documentSessions.ts`）里的 `scrollTop`、`previewScrollTop`、`sourceAnchor`、`editorLayoutKey` 换成 `reader: {editor: ReaderPosition; preview?: ReaderPosition}`（`preview` 只在同步关闭时有值）。选区与 `scrollLeft` 不变。会话只在内存，不需要兼容旧形状。

### 5.5 逐提交去留（`2dfbf21..c11dc9f`）

| 提交 | 内容 | 去留 |
| --- | --- | --- |
| `ebbeae4` | CI-19 修法：判据是位置；锚点归模块 | 去（用例 `:190`、`:226` 留作验收） |
| `b8db327` `72dd781` `20383ae` `dd7e108` | scrollCoordinator、面板持有位置 | 去（`85e3593` 已删 coordinator，`ScrollOwner` 仍在） |
| `7db5d24` | 行缝对齐；两段式还原 | 行缝对齐的思想留（进 `readerPosition`）；两段式还原去 |
| `85e3593` | `positionTruth`、`contentBaseline`、`mdHash`、`snapToPixel`、`previewSourceBlocks`、`layoutKey`、按文档的 Map、V0.2.11 正文 | `contentBaseline`、`mdHash`、`snapToPixel`、`previewSourceBlocks`、按文档存储留；`positionTruth`、`layoutKey`、`previewLine` 去 |
| `8c89aac` | 两个槽；预览认领内容替换 | 去 |
| `a43d374` | IME 合成闸门与提示 | 留 |
| `84ffb79` | 位置上报收成一处 | 去（被 `settle` 取代） |
| `ef4f079` `c25278a` `27606b9` | 拖动闸门；`editorAt` 读数修正；`check:sync` 脚本 | 闸门与 `ResizablePanes` 的 `onResizeActive` 去；测试读数修正与脚本留 |
| `d3cfd04` | 大纲按中心判章节的用例 | 留 |
| `412fff7` | 先落定再记账 | 去 |

## 六、实施单元

### U0 设计

| 字段 | 内容 |
| --- | --- |
| 目标 | 总体设计 §4.3 换成新模型；本计划；上一份计划标为已取代；文档导航更新 |
| 改动面 | `docs/design/Markdown编辑器总体设计方案_V0.2.11.md` §4.3 与文首修订说明；本文件；`docs/design/scroll-sync-model-2026-12-03.md` 状态行；`docs/README.md` 滚动同步那一行 |
| 验收 | 你审过；`bun run format:check` 通过 |
| 依赖 | 无 |
| 落点文档 | 总体设计 §4.3 |

### U1 `readerPosition.ts`（不接线）

| 字段 | 内容 |
| --- | --- |
| 目标 | `P` 的读数与投影规则成为纯函数 |
| 改动面 | 新增 `src/core/model/readerPosition.ts`、`tests/unit/reader-position.test.ts` |
| 验收 | 单测覆盖：包含判定（行首、行中、末行之后）；块跨度到下一块顶（块间留白、页间空白归前一块）；投给自己无损（几何变化后同一 `frac` 回到同一处）；跨栏规则（编辑器 ← block 取 `start` 行首；预览 ← line 取含该行的块，没有取之前最近，再没有取第一块）；预览 ← block 找不到同一 `[start,end]` 时按 `start` 投影；文首 → 0；`frac` 范围 `[0,1)`；`snapToPixel` 后往返一致。对应 `INV-SYNC-3/5/13/14/19` |
| 依赖 | U0 |
| 落点文档 | 总体设计 §4.3.2、§4.3.3 |

### U2 `scrollSync.ts` 状态机（不接线）

| 字段 | 内容 |
| --- | --- |
| 目标 | 意图窗口、`P` 的三个写入点、结算顺序、基线、合成、开关、文档切换成为纯状态机 |
| 改动面 | 新增 `src/application/sync/scrollSync.ts`、`tests/unit/scroll-sync.test.ts`；`inputGate.ts` 去掉 `dragging`，相应改 `tests/unit/input-gate.test.ts` |
| 验收 | 用假面板（记录 `show` 调用）加假时钟的单测，每条对应一个不变量：窗口外的 `scroll` 不写 `P`（7）；带头栏在窗口内不被 `show`（18）；后到接管（16）；`scroll-end`、空闲 150ms、带头栏外按下指针、导航、切换文档关闭窗口；`buttons=0` 的按下不算按住（16）；`layout` 只让那一栏重新投影，`P` 不变（13）；`editor-content` 写 `P` 为编辑器读数（15）；基线不成立时预览不被 `show`、预览读数不写 `P`，基线成立后补投（11）；导航写 `P`、两栏都投、不记目标（2/10）；合成期间不结算、预览输入给出 `dropped`、合成结束按编辑器读数对齐（21）；`outlineLine` 只在有输入或导航的结算里给出（9）；开关关闭时各自一份、打开时预览采编辑器的（22）；同一结算里重复 `show` 结果相同（6） |
| 依赖 | U1 |
| 落点文档 | 总体设计 §4.3.4–§4.3.6 |

### U3 `scrollPane.ts` 与 `useScrollSync.ts`（不接线）

| 字段 | 内容 |
| --- | --- |
| 目标 | 唯一的面板适配器和接线 hook 写好，但 App 还不用 |
| 改动面 | 新增 `src/components/workspace/scrollPane.ts`、`src/components/workspace/useScrollSync.ts`；单测只覆盖能脱离布局的部分（事件 → `dispatch` 的翻译、`overflow-anchor` 已设、块表按布局版本缓存） |
| 验收 | `bun run typecheck`、`bun run lint`、`bun run test:unit` 通过；`scripts/check-module-boundaries.ts` 通过（`application/sync/` 仍是纯模块） |
| 依赖 | U2 |
| 落点文档 | 总体设计 §4.3.7 |

### U4 先写判别用例，在旧代码上跑

| 字段 | 内容 |
| --- | --- |
| 目标 | 新增 5 条用例，在**旧代码**上跑一遍并记录红绿，作为切换前后的对照 |
| 改动面 | `tests/e2e/workbench-source-scroll.spec.ts` 新增：(a) 用宽度对话框改编辑器宽度，断言两栏源行不变（R1，预期旧代码红）；(b) 预览停在块中间，改宽度后回到同一块同一比例（R2，预期旧代码红）；(c) 不派任何输入，直接写预览 `scrollTop`，断言编辑器不动（R6，旧代码预期红：会被判为 `origin=user`）；(d) 读者在编辑器滚动的同时侧栏在过渡，断言读者的位置保留（R4/R5，加强版 `:190`）；(e) 关闭同步后两栏各自滚动互不带动，再打开时预览跟到编辑器（R11，旧代码预期绿，作为回归保护） |
| 验收 | 每条在旧代码上的结果写进本计划第九节；预期红而实际绿的，说明用例没有判别力，改用例，不进 U5 |
| 依赖 | 无（可与 U1–U3 并行） |
| 落点文档 | 本计划第九节 |

### U5 切换（一次提交）

| 字段 | 内容 |
| --- | --- |
| 目标 | App 改用 `useScrollSync`；旧机制全部删除 |
| 改动面 | **接线**：`App.tsx`、`Editor.tsx`、`ReadingPreview.tsx`、`PagedPreview.tsx`、`documentSessions.ts`。**删除**：`positionTruth.ts` 与 `tests/unit/position-truth.test.ts`；`sourceScroll.ts` 里的 `ScrollOwner`、`createScrollOwner`、`ScrollHandle`、`anchors` 及其读写、`ScrollPlacement`；`sourceLayout.ts` 里的 `SourceAnchor`、`sourceAnchorAt`、`sourceAnchorTop`、`layoutKey`；`tests/unit/source-scroll.test.ts` 里对应的用例（`snapToPixel` 与包含判定的留下）；Editor 的 `owner`、`directScroll`、`markScrollIntent`、布局效果里的锚点还原、`handleScroll` 的身份判断、`handleRef`；两个预览组件的 `owner`、内容替换认领、`useImperativeHandle`、`onScroll` 的身份判断；App 的 `previewLine`、`lastEditorGeometry`、`tabEditorGeometry`、`restorePane`、`placeEditor`、`positionPreview`、`resizing`/`handleResizeActive`、`positionSyncAllowedNow`、`reportPosition`、`truths`/`truthImpl`/`truthPorts`/`truthFor`、`flushTruth`、`scheduleTruthFlush`、`previewOwnLine`、重新对齐的 `useLayoutEffect`、`handleEditorScroll`、`handlePreviewScroll`，以及 `handleScrollToHeading`、`changePreviewMode`、`capturePosition` 里的位置部分；`ResizablePanes` 的 `onResizeActive`（确认没有别的用途后再删）。**代码注释**里的 `INV-SYNC-n` 按新编号对齐 |
| 验收 | `bun run check:sync` 通过；19 条旧用例断言不改全部通过（R13）；U4 的 5 条在新代码上通过；`grep` 不到 `ScrollOwner`、`originOf`、`notePlacement`、`positionTruth`、`layoutKey`、`previewLine`、`dragging` |
| 依赖 | U1、U2、U3、U4 |
| 落点文档 | 总体设计 §4.3.8（强制点列与代码一致） |

### U6 判别复核与收口

| 字段 | 内容 |
| --- | --- |
| 目标 | 每个强制点摘掉都能变红；文档收口 |
| 改动面 | 只临时改代码，复原后不提交；收口改 `CHANGELOG.md`、`docs/ci-incidents.md` 的 CI-19（补"根因在前提"一句并指向本计划）、本计划状态、`docs/README.md` |
| 验收 | 第九节判别表每一行都实际变红过；复原后全绿；全量端到端连续跑两次通过；滚动 spec 重复 20 次全过（CI-19 的规则） |
| 依赖 | U5 |
| 落点文档 | 本计划第九节；CHANGELOG |

**顺序**：U0 → U1 → U2 → U3 → U5 → U6；U4 可以与 U1–U3 并行，但必须在 U5 之前。

## 七、范围边界

**本轮做**：U0–U6；`inputGate` 去掉拖动；会话位置换形状。

**延后做**：
- 键盘焦点导航（Tab 让元素滚进视口）算不算意图：本轮按"预览有焦点时的 keydown 打开窗口"处理，Tab 落进预览会被这条规则覆盖；Tab 落进编辑器同理。别的非手势跳转（例如以后加页内查找）到时候再定。
- `PagedPreview` 与 `ReadingPreview` 的其余重复（与滚动无关的部分）。
- 上一份计划正文的瘦身（按文档生命周期指南，收口后再处理）。

**明确不做**：
- 不改共享坐标（块起始源行）、像素网格、内容基线的判据、大纲读编辑器中心：这些是对的。
- 不引入状态库；状态机是纯模块。
- 不改导出与预览产物的内容契约。
- 不放松端到端断言。

## 八、风险与依赖

| 风险 | 触发条件 / 迹象 | 应对 |
| --- | --- | --- |
| macOS WKWebView 不支持 `scrollend` | 在 macOS 上窗口靠空闲兜底才关，尾部惯性可能多算或少算一帧 | 兜底 150ms 已在设计里；U6 在 macOS 实测一次，记入验收 |
| 端到端辅助函数的合成事件 | `editorAt`/`previewAt` 派 `buttons=0` 的 `pointerdown`、不派 `pointerup` | 设计已规定 `buttons=0` 不算按住；仍不行就让辅助函数补一个 `pointerup`，**不改断言** |
| 没有输入的程序滚动在用例里被当成读者 | 有用例只写 `scrollTop`、不派任何输入，却断言另一栏跟随 | U4 先盘点；这类用例测的就是旧前提，按新规则改成派输入，并在提交说明里逐条列出 |
| 在布局回调里写 `scrollTop` 引起观察循环 | 控制台出现 ResizeObserver loop 警告 | 写滚动位置不改变盒尺寸，理论上不会循环；出现就把那一次投影推迟到下一帧 |
| 编辑器键入时光标跟随滚动 | 键入后预览不跟 | `input`/`keydown` 都打开编辑器的窗口，且 `editor-content` 本身写 `P`；U5 用现有键入相关用例覆盖 |
| 预览块表读取成本 | 手势期间每帧 `querySelectorAll` | 块表按布局版本缓存，`layout` 事件时作废 |
| 执行环境 | 这次会话不能在本机跑 `bun` 与 Playwright | U0–U3 在这里写；U4–U6 在本机跑（本机的 Claude Code，或我写、你跑并贴结果） |

## 九、验证

**命令**：

- 每个单元：`bun run typecheck`、`bun run lint`、`bun run format:check`、`bun run test:unit`
- U4、U5：`bun run check:sync`（含滚动端到端）
- U6：`bun run test:e2e` 连续两次；`bunx playwright test tests/e2e/workbench-source-scroll.spec.ts --repeat-each=20`

**判定**：全部退出码为 0；U4 的旧代码结果与预期一致（不一致时先改用例）。

**判别表**（U6 逐条摘、只摘一处、摘完复原）：

| 强制点 | 摘掉的方式 | 必须变红的 |
| --- | --- | --- |
| 带头栏不被落位（18） | 结算时也 `show` 带头栏 | `:226`、U4(d) |
| 意图只来自输入（7） | 窗口外的 `scroll` 也写 `P` | U4(c)、U4(a) |
| 几何变化只重投那一栏（13） | 不响应 `layout` | `:571`、`:591`、U4(a) |
| 投给自己无损（19） | 自投影丢掉 `frac` | U4(b) |
| 基线（11） | 基线不成立也投影预览 | `:251` |
| 合成（21） | 合成期间照常结算 | `:611` |
| 大纲按中心（9） | 按视口顶判章节 | `:162` |
| 导航写 `P`（2/10） | 导航只写编辑器 | `:802` |
| 滚动锚定关闭（20） | 去掉 `overflow-anchor: none` | U4(b)（预期；不红就记为冗余，并说明为什么） |

**未验项**：macOS 上的 `scrollend` 行为（U6 补一次手动验证）；A4 七种面板组合由 `:713` 覆盖，其余平台差异本轮不验。

**需求-验证对照**：

| 需求 | 由哪条验证证明 | 证据落点 |
| --- | --- | --- |
| R1 | U4(a)、`:571`、`:591`、`:713` | U5 提交说明 + 本节 |
| R2 | U4(b)、U1 单测 | 同上 |
| R3 | `:99`、`:151` | 同上 |
| R4 | `:226`、U4(d)、U2 单测（18） | 同上 |
| R5 | `:190`、U4(d) | 同上 |
| R6 | U4(c)、U2 单测（7） | 同上 |
| R7 | `:251`、`:290`、U2 单测（11） | 同上 |
| R8 | `:518`、`:611`、U2 单测（21） | 同上 |
| R9 | `:802`、U2 单测（2/10） | 同上 |
| R10 | `:99`、`:162`、U2 单测（9） | 同上 |
| R11 | U4(e)、U2 单测（22） | 同上 |
| R12 | `:656`、`:713` | 同上 |
| R13 | 全量端到端 | U6 记录 |

## 十、资料与来源

- 总体设计 §4.3（本次改写）。
- 提交历史 `2dfbf21..c11dc9f`（从本机仓库的 pack 只读读取）。
- [CI-19](../ci-incidents.md)。
- 外部：[`scrollend` 事件](https://developer.mozilla.org/docs/Web/API/Element/scrollend_event)、[CSS `overflow-anchor`](https://developer.mozilla.org/docs/Web/CSS/overflow-anchor)、[`ResizeObserver` 的触发时机](https://www.w3.org/TR/resize-observer/)。

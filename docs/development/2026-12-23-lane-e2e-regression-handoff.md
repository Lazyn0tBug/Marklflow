# 2026-12-23 lane:e2e 回归分析与修复思路（跨机交接）

> 状态：分析与簇 A 修复进行到一半，**工作区改动未跑过任何验证**。
> 本文写给下一台宿主机：先读 §2 工作区状态，再按 §6 验证。

---

## 1. 背景：跑了什么，结果是什么

分支 `architecture-refactor`（领先 main 987 提交）。本轮要求验证 lane:e2e 与 lane:native：

- **lane:native（Cargo）全绿**：toolchain 1.94.0 ✓、`format:check:rust` ✓、cargo test 默认 145 passed / 0 failed ✓、`--all-features` 149 passed / 0 failed ✓、clippy 两轮 `-D warnings` ✓。
- **lane:e2e（Chromium）14 failed / 267 passed / 1 skipped**（8.1 分钟，构建本身成功）。
- 改动的 `tests/unit/verification-gates.test.ts` 单跑 13/13 通过。

另有未提交的 `package.json` + `tests/unit/verification-gates.test.ts`（format:rust 接线，详见 §2），
已审查：脚本 / 测试 / CI（三个原生 job 都调 `lane:native`）三方一致，`check-gate-parity` 的
`INLINED_GATE_COMMANDS` 管 workflow 文件、不管 package.json，契约未被绕开。

跑之前经确认删除了 `tests/e2e/zz-temp-probe.spec.ts`（上一个会话遗留的调试探针，
它查的正是本文簇 A 的问题——同一份测试文档、查 data-line 覆盖）。

## 2. 工作区当前状态（git status）

```
 M package.json                                 ← 之前就有（format:rust 接线，已审查）
 M src/components/preview/PagedPreview.tsx     ← 本轮簇 A：容器加 data-md-hash
 M src/components/preview/ReadingPreview.tsx   ← 本轮簇 A：article 加 data-md-hash
 M tests/e2e/workbench-source-scroll.spec.ts   ← 本轮簇 A：boot/previewAt 改轮询内容身份
 M tests/unit/verification-gates.test.ts       ← 之前就有
?? tests/e2e/preview.ts                        ← 本轮新增：预览测试对象（markdownSha256 + previewShows）
```

**未验证**。尤其 `tests/e2e/preview.ts` 与两个组件改动，需先过 `bun run lane:static`（typecheck）。

## 3. 失败簇诊断（证据 → 根因 → 定责）

### 簇 A：防抖窗口内预览显示旧文档且 state=ready（9 个滚动 + 1 个 PNG，共 10 个）

**证据链：**

1. 失败形态：6 个 `Missing source node 191/197/201/225`（测试侧辅助抛出，
   `workbench-source-scroll.spec.ts:93/357/391/426` 处 `querySelector('[data-line="N"]')` 找不到），
   3 个几何断言（期望 scrollHeight>10000 得 4190；期望行差<1.1 得 2；期望预览顶块 105 得 201）。
2. **engine 无罪**：`parseMarkdownToHtml` 纯函数直跑同一文档（308 行），
   data-line 覆盖 max=307、尾部段落都在；缺口只有空白行（设计：空行不产节点）
   与代码块内部行（设计：整块带 `data-line`+`data-source-end`）。
3. **探针实锤**（临时 spec，已删）：fill 后**立刻** `state=ready`、
   `.mf-view` 里是 74693 字符的**内置欢迎文档**（`engine/src/model/document.ts`，
   结尾"0.9 候选基线…1.0 正式验证与验收流程"，data-line 只到 140）；约 520ms 后（300ms 防抖窗口过完）
   才换成测试文档（max=307）。**此前所有失败用例都在欢迎文档上行动**：
   191/197/225 超出欢迎文档的映射范围（max=140），4190 是欢迎文档的高度，201 是欢迎文档的行。
4. **设计早有预判**：`src/App.tsx:598-604` 注释原文——
   "为什么不能只看 state：编辑之后、产物切换之前还有一帧，那时 state 仍是 ready 而内容已经变了。"
   应用内部判"同一份内容"用 `previewContentSynced()`（`state==='ready' && mdHash===editorContentHash`）；
   `PreviewView.mdHash` 契约（`src/application/rendering/contracts.ts:22-26`）明说
   "显示侧据此判断编辑区与预览区是否对应同一份内容"；同步层也正确消费它
   （`src/presentation/workbench/usePositionTriggers.ts:80` 依赖 mdHash）。

**根因**：`35624f7`（V1 尾沿防抖）把"一帧的 stale-ready 窗口"拉宽到 300ms。
防抖本身是文档化的预期设计（§8B V1，避免打字闪烁），**不该改**；
错在 e2e 测试仍轮询应用自己注释里明说"不能只看"的弱信号（裸 `data-render-state=ready`）。

**定责**：应用行为正确，可观测面（DOM 契约）缺内容身份；测试用了弱信号。两侧各补一点。

**修法（设计结论，不加新耦合）**：把**已有的** `view.mdHash` 放到 DOM 契约面——
渲染 `data-render-state` 的同一元素补 `data-md-hash`。量法是标准的（md 的 SHA-256，
与应用 `markdownSha256` 同值，无归一化）；含义是应用已有的；不从编辑器往预览组件穿新 props；
也不让视图在防抖窗口假装 pending（那会改掉 state 的语义并引入闪烁）。
测试侧等待改为"**预览的 data-md-hash == 编辑器当前全文的 SHA-256，且状态属性 ready**"。

**已改（未验证）：**
- `src/components/preview/ReadingPreview.tsx`：article 上 `data-md-hash={view.mdHash}`（契约注释在此）。
- `src/components/preview/PagedPreview.tsx`：容器上 `data-md-hash={view.mdHash}`
  （注意：JSX 属性位置不能写 `{/** */}` 注释容器，会编译错——所以说明统一放 ReadingPreview）。
- `tests/e2e/preview.ts`（新）：`markdownSha256`（测试侧镜像，改一处要改另一处）+
  `previewShows(page, markdown)`（轮询 data-md-hash 匹配 + data-render-state/data-pagination-state ready）。
- `tests/e2e/workbench-source-scroll.spec.ts`：`boot()` 第二次等待改为 `previewShows(page, source)`；
  `previewAt()` 改为 `previewShows(page, await sourceEditor(page).text())`
  ——取编辑器当前全文做身份，调用方填的可能是 `source` 或其变体（423/460/792/1110 行是 `source+后缀`）。

**没改的（刻意）**：其余 32 个用弱 ready 信号的 spec——它们没被 staleness 咬到，控制爆炸半径。

**待补（簇 A 收尾）：**
- `tests/e2e/image-export.spec.ts` 约 126 行：`fill('# IMAGE_SOURCE…')` 之后的
  `expect([data-render-state]).toHaveAttribute('ready')` 改为
  `previewShows(page, document)`（把文档串提成变量）+ 顶部 `import {previewShows} from './preview'`。
  **这个 Edit 当时因文件未读失败，实际没改。**

### 簇 B：主题按钮消失（2 个）——测试走旧路，实现无责

`876d45f`/T3 把界面主题切换搬进 TopBar"界面主题"popover（`src/components/header/ThemeMenuButton.tsx`，
trigger `aria-label="界面主题"`、`aria-haspopup="menu"`，展开后 `role=menu`）。
旧直连按钮"切换浅色模式"按设计移除，`src/components` 里已无此名。

- `tests/e2e/message-region.spec.ts:339` 与 `tests/e2e/html-compatibility.spec.ts:52`
  的 `getByRole('button', {name:/切换…模式/}).click()` 需改为新路径：
  点"界面主题"trigger → 在 role=menu 里点浅色项。
  **菜单项的可访问名没核实**（MODE_OPTIONS 渲染到 `ThemeMenuButton.tsx:110` 之后），
  改前先读该文件确认（可能是 menuitemradio + 文本"浅色/深色/跟随系统"）。
- 两个用例的契约本身（调色板隔离、消息区跟随主题）仍成立，只改交互路径。

### 簇 C：save-control 选择器失焦（1 个）——实现正确，测试定位收窄

失败原文（strict mode violation）显示 `button[aria-haspopup="menu"]` 解析到两个元素，
第二个就是 `<button disabled title="写回文件" …>`——**保存箭头确实灰着**，
派生链 `saveControlView`（`src/application/workspace/saveControl.ts:65-78`，menuEnabled）
→ `SaveSplitButton.tsx:77 disabled={!view.menuEnabled}` 完全符合"Web 端整组灰掉"（§8.2）。
只因 `ThemeMenuButton` 也有 `aria-haspopup="menu"`，裸选择器不再唯一。

修法：`tests/e2e/save-control.spec.ts:37` 改为
`page.getByRole('button', {name: '写回文件'})`（title 即可访问名，strict violation 的 aka 已给出）。

### 簇 D：整篇 PNG 墨迹越界（1 个）——未定责，先探针

`image-export.spec.ts:124` INV-ART-PNG-1：`inkBox.minX` 期望 ≥40 得 0；
`opaqueRatio>0.2` 与 `height>1300` 都过了。

已排除的假设：
- 不是"暗纸当墨迹"：纸张默认归一化为浅色 `clean-white`（`engine/src/model/paperThemes.ts:21`）。
- 不是"截到欢迎文档"：导出内核从文档修订重备 HTML，明示 **no preview/cache dependency**
  （`src/application/exports/exportService.ts:76`），不吃预览缓存。
- 不是"完全无样式捕获"：无样式时 opaqueRatio≈0.01，过不了 0.2 的前置断言。

**下一步**：临时探针复现该流程，把 PNG 经 `info.outputPath()` 落盘，
同时记录导出瞬间预览的 `data-md-hash` 与文档身份，量墨迹分布后再定责
（候选：文档呈现主题/调色板把全宽元素带进捕获；或簇 A 同族的时机问题从别的门进来）。
探针用完即删。

### 簇 E：workbench-tabs 缓存代数漂移（1 个）——疑似真回归，调查停在半路

`workbench-tabs.spec.ts:122`"restores cache **without generation**"：
切 Beta 再切回 Alpha，`data-preview-reference` 期望 `preview-cache-2` 得 `preview-cache-4`
——回切没有复用缓存，新开了一代。这正是用例名钉住的不变量。

已确认的机制：
- `memoryPreviewCache.ts:68-72`：`put()` 对已有键**返回既有引用**（sequence 只对新键递增）
  → 得 4 说明回切时 `lookup(key)` 未命中（键变了或条目被标无效）。
- 缓存键四元组 `{documentId, previewKind, mdHash, renderConfigVersion}`
  （`src/application/tasks/previewIdentity.ts`）；`samePreviewCacheKey` 逐一比对。
- `configVersionOf`（`previewRuntime.ts:99-112`）按文档算（theme/options/assets），
  切 Tab 不应动它。
- `cache.invalidate()` 会标无效，但调用方只有 `clear()`（`previewRuntime.ts:319`），不在切 Tab 路径。

**未排除的候选**：`RenderConfigVersion.update` 的递增语义（什么才算"配置变了"）；
`create(page,'Beta')` 是否动了 Alpha 的会话/文档；LRU 淘汰边界（`taskBudget.memory` 的 entries/bytes）。

**下一步**：写一个 `tests/unit` 级的 PreviewActivation/MemoryPreviewCache 用例
（或临时探针）把"切走前"与"切回时"两个 cacheKey 打出来比对四元组，锁定哪一项变了。
**注意**：这簇与簇 A 的观测面修复无关，别混在一个修复里。

## 4. 失败 → 簇 映射（lane:e2e 输出的 14 个）

| # | spec | 簇 |
|---|---|---|
| 1 | html-compatibility:46 | B |
| 2 | image-export:124 | A（弱等待）+ D（墨迹，待探针） |
| 3 | message-region:332 | B |
| 4 | save-control:29 | C |
| 5-13 | workbench-source-scroll:177/198/260/334/375/403/442/758/1229 | A |
| 14 | workbench-tabs:122 | E |

## 5. 任务清单状态（本会话任务列表）

1. 簇 A —— **in_progress**：组件 + preview.ts + scroll spec 已改；image-export 待补；全部未验证。
2. 簇 B —— pending（先读 ThemeMenuButton 菜单项可访问名）。
3. 簇 C —— pending（一行改动）。
4. 簇 D —— pending（探针定责）。
5. 整档验证 —— pending（四簇后 lane:e2e 全档）。

## 6. 在新宿主机上的验证步骤（只走仓库脚本）

```bash
# 0) 环境：bun、Cargo 1.94.0（rust-toolchain.toml 钉住，Homebrew 版本一致即可）、
#    Playwright Chromium（缓存缺失时：bunx playwright install chromium）
bun install

# 1) 簇 A 改了 src → 先过静态门（typecheck + format:check[含 cargo fmt] + lint 全链）
bun run lane:static

# 2) 簇 A 收尾：补 image-export.spec.ts 的 previewShows 改动（§3 簇 A"待补"）

# 3) 单簇验证（构建前置由脚本自带；过滤参数直接附加即可）
bun run test:e2e workbench-source-scroll   # 簇 A 主战场：9 个此前失败
bun run test:e2e image-export              # 簇 A/D：INV-ART-PNG-1 若仍红 → 做簇 D 探针
bun run test:e2e message-region html-compatibility   # 簇 B（先完成 B 的路径改动）
bun run test:e2e save-control              # 簇 C（先完成一行定位改动）
bun run test:e2e workbench-tabs            # 簇 E：预期仍红，按 §3 簇 E 下一步去查

# 4) 单元（改了 verification-gates 与新增 preview.ts 后回归）
bun run test:unit tests/unit/verification-gates.test.ts

# 5) 整档
bun run lane:e2e
bun run lane:native                        # 本轮没动 Rust，跑一遍确认基线即可
```

## 7. 风险与注意

- **markdownSha256 双侧镜像**：`tests/e2e/preview.ts` 的实现抄自
  `src/application/tasks/previewIdentity.ts:19`（SHA-256 UTF-8，无归一化）。改一处改另一处。
- INV-PREVIEW-2/7（spec 397/436 行）靠"按住 worker postMessage 再 fill"制造 pending：
  防抖让 fill 后的提交晚 ~300ms，`toHaveAttribute(…'pending')` 默认 5s 超时够用，不必改。
- 簇 E 若查实是缓存键/失效的真回归，修在 `PreviewActivation`/cache 一层，
  不要为它动簇 A 的 DOM 契约。
- 工作区的 `package.json` + `verification-gates.test.ts`（format:rust 接线）是另一件事，
  已审查一致、单测 13/13；别和本轮簇修复混在一个提交里。

# 交付文档结构与内容纲要（R7 替代计划，2026-12-20，v2 定稿待批）

## 0. 方法（用户定的反序）

先构建交付的文档结构与内容纲要，再据槽位筛选内容：有槽位的迁入并改指，无槽位的删除（git 历史可回溯）。本档是唯一计划档；用户批准后按槽位迁填。原「R7 合并轮」由本计划替代。五域摘要（ol-g1…g5，37 份档）已回流的判决并入本稿。

硬约束（用户已定）：设计部分 ≤ 2 份（架构说明 + 两册，另含一份原则档判别点见 §1）；review 只留未结问题；开发类保留未来规划；测试类完成即删；纪律归 CLAUDE.md/AGENTS.md；契约 JSON 终态 = 有效设计类契约内容归设计册后删 JSON、consumer 同批改造。

## 1. 目标文档集

| 文档 | 处置 | 内容 |
| --- | --- | --- |
| README.md | 保留改写 | 交付入口 + 文档地图（:248 "尚未迁移编辑器"过期句随改写修正） |
| CHANGELOG.md | 保留 | 版本史（引用 INV-CHROME 的两行随迁核对） |
| AGENTS.md / CLAUDE.md | 保留 | 协作/会话纪律（R6b-1 已收；AGENTS:380/743 落点随册改指） |
| docs/README.md | 保留改写 | 按读者任务的索引（契约索引行 R34-R79 全部随册改指） |
| docs/ci.md / ci-incidents.md | 保留 | CI 配置与故障档案（CI-25 等引用的档名随册改指） |
| docs/design/architecture-2026-12.md | 保留扩展 | 分层/模块/端口 + AR01-13 + **不变量总索引**（§4 扩）+ **未来规划汇总**（§8 扩）+ rust 模块图与归属（rust-module-organization 并入）+ HTML-001 决策行 + cm6 D04 决定（cm6 §0） |
| docs/design/workbench-and-document-2026-12-20.md | **新建（册A）** | 工作台与文档（§2 七章） |
| docs/design/output-delivery-observability-2026-12-20.md | **新建（册B）** | 输出交付与可观测（§3 六章） |
| docs/design/design-principles.md | **保留自档（判别点交用户）** | 十一条核心观点 + 决策索引——原则/判定依据非设计内容，其 §0 自我约束"长成设计文档就变味"；AGENTS.md:620 与各档头部引用它。备选：并入 AGENTS.md 或架构说明 |
| docs/contracts/ 契约区 | 保留并扩 | html-capabilities.md、known-failures.md + 新增 4 份跨域硬契约单页：workbench-spacing-contract、runtime-config、tauri-migration-m0-contract、export-filename-contract（取值/断言/token 唯一出处/冻结表性质，代码与测试直接引用文件级路径） |
| docs/acceptance/*（13 份） | 保留 | open-items + 5 未执行手册 + 证据档 |
| docs/development/rust-feature-criteria.md | 保留 | Rust 判据（R6c 已判） |
| docs/reviews/* | R8 退役 | audit 与本纲要随执行完成退出 |
| docs/design/ 其余 39 份 | **拆除** | 活内容按槽位迁入，档体删除 |

## 2. 册A「工作台与文档」章节骨架与槽位（执行时 A3 拆为两章、后续顺延，现为八章）

| 章 | 槽位 | 来源档 |
| --- | --- | --- |
| A1 编辑器 | 编辑器基座、快捷键、命令盒（与 A3 模型档 §11.2 定一处事实）、工具栏插入、选区载荷、UI 原语层（压成门清单+token 表） | editor-shortcuts / command-box / toolbar-insertions / selection-payload / ui-primitive-layer |
| A2 会话与保存契约族 | 会话、保存控件、写回保存族、草稿持久化、关标签、存储恢复、来源导入、文档主题（强制点表：编号/规则/强制点 三列同构） | document-session / save-control / save-family / draft-persist / close-tab / storage-recovery / source-import / document-theme |
| A3 模型与状态 | 状态四分类与主人清单（document-state §2.1-§5 并入，INV-WB-1..6 原号）、工作台骨架（workbench-model §1-§15 压缩）、写回状态五封闭态（A3.11）、同步状态判定十条（A3.12）、**§16 INV-SYNC 1-20 视图同步整节原样迁（A3.13）** | workbench-model / workbench-document-state / write-back-status / sync-status |
| A4 文档绑定与同步 | localdoc §0-§17 活规则（§号不漂移；§7 M6 存根指向 A7） | local-document-support |
| A5 大纲折叠 | 决策摘要、折叠语义、数据+视图+响应（含 INV-OUTLINE 契约节）、交互规格、搜索/高亮/批量、不做清单 | outline-collapse |
| A6 界面·布局·预览 | UI 行为规格（含"§4 增补"锚随迁保真）、测量层（layout-layer §1-§10）、窗口外框（INV-CHROME-1..5）、启动链、预览位置（INV-PREVIEW-1..8）、预览缓存（INV-PCACHE-1..7） | workbench-ui-design / layout-layer / window-chrome / startup-loading / preview-placement / preview-cache |
| A7 本地资源 | M6 图片授权与缓存（§0/§1.3/§5/§6/§7/§8.1/§10/§13/§16，M6 验收编号保） | local-resource-support |
| A8 桌面壳与路线 | 迁移路线 §1-§8+§10（M4-M11 前向计划+验收准则）、CM6 迁移接缝指路 | tauri-migration-plan（cm6-vim §0 主段归架构） |

## 3. 册B「输出交付与可观测」章节骨架与槽位

| 章 | 槽位 | 来源档 |
| --- | --- | --- |
| B1 输出方案 | 目标/约束、组合根、交付端口与回执（D2 已落地措辞）、三平台静默 PDF、格式路径、会话失效、DOCX 公式、剩余路线（D2-D9+Future）、Q 决策权威条目、INV-IMG 家 | export-outputs |
| B2 分页与产物契约章 | 分页产物（INV-PAGE-1..5）、图片质量（INV-QUALITY-1..5）、导出文件名规则与 MIME 表（正文摘要入册，单页契约留 contracts/） | paginated-pages / image-quality（+export-filename-contract 指路） |
| B3 HTML 能力 | H0/H1 契约语义与验证规则（正文留 contracts/ 区，本节指路+现状 unverified 边界） | html-capabilities.md（+adr-html-001 决策归架构） |
| B4 消息与通知 | 三条去向语义与词表接法（app-messaging §2-§3）、通知面行为规格（message-surface §5-§10）、INV-NOTIFY 契约节（与 notify-surface.json 四点配对逐字迁） | app-messaging-plan / message-surface |
| B5 日志基座 | L1/L2 规则、span/记录契约、类别与产物词表、INV-LOG 家、日志目录契约、取信规则 | log-base-plan（+log-directory JSON 配对） |
| B6 PDF 探针 | 能力结论 §1.1-§1.6、当前能力边界 §3、冻结样本指针 §4（docs/acceptance/pdf-probe/ 路径不动）、待复核 §5 | pdf-probe-capability |

## 4. 契约 JSON 终态与消费者改造

- **docs/design/contracts/ 22 份骨架 JSON**：正文已迁 19 微档 + 3 已并大档。**22 份全删**（2026-12-20 主会话复核修正：access.rs:456/:494 两处 `include_str!` 均在 `#[test]` 内，是测试对账非生产读取——按 A 类 parity 终态处理，期望值内联进 Rust 测试体）。consumer 同批改造——`scripts/check-contracts.ts` 改读两册契约章强制点表（编号/规则/强制点 同构列）；`toolbar-insertions.spec.ts:2` 的运行时 import 改内联；`access.rs` 两个对账测试内联期望；check-notify-surface.ts 改读册B B4 契约节；各测试头注释改指册槽位。
- **docs/contracts/ 根区**：html-capabilities.json 与 md 配对去留在改造批判别；B 类 4 份 validator 直读 → 期望内联进校验器；A 类 parity（paper-sizes、layout-readings、tauri-migration-m0-baseline）→ 期望内联进测试；frozen 3 + pdf-probe 取证 meta **不动**。
- 全程 `check:gate-parity` 必须绿。

## 5. 锚点预留表（迁填时逐条改指，缺一不可）

| 锚 | 现指 | 迁后 |
| --- | --- | --- |
| `tests/unit/layout-readings.test.ts:66` | **真读 layout-layer 文档路径** | 改读册A A5 槽位（文件名变必同步） |
| workbench-model 14 处 basename 引用（10 代码模块头 + 4 测试头：flowRunner/flowEntry/draftPersister/writeBackServices/importServices/documentOptions/layout/store/preferences/state/commands.ts + 4 test） | 按档名引 | 改指册A A3 |
| `flowRunner.ts:251,364`、`startup.ts:8,34,40`、`commands/*`、`check-module-boundaries.ts:57,256`、`check-layout-readings.ts:5,209`、`App.tsx:190,197`、`usePreviewPlacement.ts:74` 等 | INV-WB-7..21 按号 | 编号不动，落点改指册A |
| `logging/mod.rs:3`、`web.rs:166`、`messages.ts:6,29`、`messageCategories.ts:11`、`files.ts:41`、`pdf-probe-check.ts:3` | 日志基座 §3/§5/§5.2 | 册B B5（编号不动） |
| `source_guard.rs:8`、`check-native-isolation.ts:8,36` | D0-3/Q 权威 | 册B B1 |
| INV-IMG 6 处（ExportModal/exportService/imageExport×2/imageCapture/e2e） | export-outputs §11 | 册B B1（编号不动） |
| `chrome.rs:5,42,71,165`、`lib.rs:82,169`、`windowChrome.ts`、`WindowControls.tsx:7`、`FrameBar.tsx`、`tauri-capability.test.ts:10`、CHANGELOG:30/31 | INV-CHROME-1..5 / window-chrome §3-§5 | 册A A5（编号不动） |
| `StatusBar.tsx:92`、`web-directory-grant.spec.ts:92` | wbui §4 增补 | 册A A5（"§4 增补"表述随迁保真） |
| `files.ts:42`、`messages.ts:5` | localdoc §9 机器码表 | 册A A3 |
| AGENTS.md:215 / m5-b4 验收档:4,150 | localdoc §17.2/§17.3 | 册A A3 |
| `layout-layer` 与 wbui §6 互指（layout-layer:327/333） | 双向 | 同册 A5 后变节内互指 |
| design-principles:172/181 → wbui §2/§7 | 原则表落点 | 随原则档保留改指册A |
| `index.css:182`、`ui-primitive-layer:5`（随并改）、design-principles:179 | spacing 契约 | docs/contracts/ 单页新路径 |
| `config.rs:1,42`、`app_root.rs:18`、`ipc.rs:412`、`files.ts:210`、`WindowControls.tsx:17`、conf/markflow.toml | runtime-config §2/§4/§5 | docs/contracts/ 单页新路径 |
| taurimig:15、export-outputs:13、rust-module-organization:152、M0 基线 JSON 配对 | m0-contract | docs/contracts/ 单页新路径 |
| `access.rs:456,494`（两个 #[test] include_str 对账） | selection-payload / write-back-status JSON | 期望内联进测试体，JSON 删；注释里的"设计正文"指路改册A |
| `engine/src/model/sourceInsert.ts:12`、`source-insert.test.ts:11`、`toolbar-insertions.spec.ts:2` | toolbar-insertions JSON INV-TB | 册A A1 契约表 + spec 内联 |
| `notices.ts:78`、`messages.ts:63`、`check-notify-surface.ts:17` | notify-surface.json | 册B B4 契约节 |
| AGENTS.md:190（INV-LOG/INV-IMG 落点行）、AGENTS.md:380（消息）、AGENTS.md:743（架构/M0 契约落点） | 现档 | 随册改指 |
| `documentAssets.ts:168`、`localResource.ts:2`、`documentSchema.ts:20`、`resource.rs:1`、`App.tsx:1289`、`web.rs:63`、`conf/markflow.toml:43` | local-resource §5/§7/§8.1/§9 | 册A A6（§号不动） |
| `qualityDraft.ts:9`、document-options/quality-draft/export-service 三测试 | image-quality JSON | 册B B2 契约表 |
| pagination-shared-dom/paginated-preview-parity/image-capture 三 e2e | paginated-pages JSON INV-PAGE | 册B B2 契约表 |
| preview-restoration 八单测 + source-scroll e2e | preview-placement JSON INV-PREVIEW | 册A A5 契约表 |
| preview-activation/memory-preview-cache/tasks-preview-identity 三测试 | preview-cache JSON INV-PCACHE | 册A A5 契约表 |
| editor-shortcuts.test.ts:9、close-tab.test.ts:16、theme-schema.test.ts:12、line-ending.test.ts:9 等 | 各微档 JSON 出处注释 | 改指册A A1/A2 槽位 |
| README.md:248（"尚未迁移编辑器"） | 过期句 | 改写为 cm6 §0 已决定状态 |

## 6. 迁填执行序（批准后，每批单独提交）

1. **册A 迁填**（最大批）：按 §2 槽位提取成文 → 来源档删除 → §5 表册A部分逐条改指 → gate。
2. **册B 迁填**：同上 → gate。
3. **架构说明扩展**：不变量总索引（INV 全族+AR+定义源/引用源之分）+ 未来规划汇总（§8 22 条 + preview V1/V2 + cm6 第2-5步 + Mac/Linux PDF + H2-H4 + EPUB + localdoc M5-b4 + open-items 对齐）+ rust 模块图 + HTML-001 决策行 + cm6 §0 → gate。
4. **契约区归位与 JSON 改造**：4 份单页契约移入 contracts/ 并改指 → check-contracts 读册表 → validator/parity 内联 → 删 20 JSON + 19 微档壳 → gate-parity 绿。
5. **门面收尾**：README/CLAUDE/docs-README 改写 → audit R8 退役 → 复扫 + `check:full` → push 前状态。

## 7. 无槽位内容（删除面）

- 各来源档迁填后余下的叙述部分：实施流水、修订史、已收口验证记录、时点快照（各域代理已逐节标过 KEEP/CUT 口径）。
- 19 份微档壳与 20 份骨架 JSON：正文入册后整档删除。
- cm6-vim §1-§8 旧可行性讨论（迁移完成后压成决定记录；当前先只迁 §0）。
- export-outputs 的 F0/F1 进度叙事、filename-replacement-f0-f1 吸收件残留指针。
- 存疑逐条列此等裁决：（暂无——五域判决一致）。

## 8. 域摘要判决索引（ol-g1…g5，2026-12-20）

- **g1 编辑器命令域（7 份）**：全归册A A1；selection-payload JSON 运行时直读（硬保护例外）；toolbar-insertions JSON e2e import；adr-html-001 归架构；cm6 §0 归架构 D04；ui-primitive-layer 压缩收编；command-box 与 workbench-model §11.2 同题双写定一处。
- **g2 会话保存域（10 份）**：全归册A A2；write-back-status JSON 双读点硬保护例外；跨册引用保 save-family→export-artifacts、document-theme→paper-sizes；强制点表三列同构。
- **g3 预览输出域（9 份）**：paginated-pages/image-quality 归册B B2；preview-cache/placement 归册A A5；preview-optimization 归册A（未来优化并入架构 §8）；export-filename/runtime-config 归 contracts 单页；startup-loading/window-chrome 归册A A5（两者交叉迁并一起搬）；window-chrome 现状经 grep 复核成立。
- **g4 架构原则域（5 份）**：architecture 保留扩展（总索引 §4、未来规划 §8）；design-principles 保留自档（判别点）；workbench-model 并入册A A3（§16 保护、14 处 basename 引用随迁）；document-state 并入 workbench-model；spacing 归 contracts 单页。
- **g5 域档契约（7 份）**：local-resource 归册A A6（§号不能漂移）；layout-layer 归册A A5（单测真读路径）；app-messaging=规则/message-surface=行为规格，合并 B4；pdf-probe 归册B B6（冻结证据路径不动）；rust-module-organization 并入架构（模块图+归属+两检查规则）；m0-contract 归 contracts 单页（受保护命令快照按 lib.rs:138-155 修正）。

## 9. 批次执行记录

### 批1：册A 迁填（2026-12-20 完成）

- 册A `docs/design/workbench-and-document-2026-12-20.md` 成文 3276 行、八章（执行时 A3 拆为「模型与状态」+「文档绑定与同步」两章，后续章顺延至 A8——§2 表已同步）。五个起草代理分区产出（chA12 448 / chA3a 710 / chA3b 877 / chA45 885 / chA67 331），主会话组装：§16 整节降一级标题（只动标记不动内容）、A6 补 §1.3 不变量与 §6 预算两节、章号重排（逐标题行改，纸张 A4/A3 字样未误伤）、outline §4.1/§6 悬空「§1 约束表」引用与 §13 Future 搜索大纲待批3收进架构 §8。
- 删除 27 份源档；引用面清账：册内自指 20 处改本册章号、AGENTS 2、docs/README 32、根 README 1、ci-incidents 1、幸存档 12、audit 自身 2（R4 记录死链）；**代码与测试面 34 处 32 文件** basename 改指册A 路径（含 layout-readings.test.ts:66 真读路径、config.rs）。复扫 md 与代码双零残留。
- 死链审计：7 处中 5 处已知伪报、2 处已修；全仓 43 份 md。

### 批2：册B 迁填（2026-12-20 完成）

- 册B `docs/design/output-delivery-observability-2026-12-20.md` 成文 924 行、六章。四代理分章（chB1 215 与源 1:1 仅 21 行差、§11/§4.2 逐字节 PASS；chB24 107；chB4 272；chB5 310 词表脚本比对原样）+ B3 主会话直写。删除 7 份源档；引用面 76 处（md 68 + 代码 8）；dB24 根相对链接 10 处改文件相对形式；死链收敛至 5 处已知伪报。全仓 36 份 md。

### 批3：架构说明扩展（2026-12-20 完成）

- architecture-2026-12.md 130→258 行：§4A 不变量总索引（24 族行，定义源/引用源之分，INV-SYNC 两族分列）、5A 原生侧模块组织（rust-module-organization 活结论）、§6 末 HTML-001 决策行、§8 追加 8A 编辑器迁移（cm6 §0：D1-D5+带出规则+五步顺序）/ 8B 预览优化（V1/V2+启动门槛）/ 8C 多平台输出 / 8D 文档与桌面待办。
- 删除 4 份源档（rust-module-organization / adr-html-001 / cm6-vim / preview-optimization）；引用面 14 处改指（含 README:248 陈旧句改写为已决定状态、CLAUDE.md:51 措辞更新、rust-feature-criteria:128）；dArch 误贴的插入点 HTML 注释 3 处转为文字出处行。全仓 32 份 md。

### 批4：契约区归位与 JSON consumer 改造（2026-12-20 完成）

- **口径修正（对 §4 第二条的偏离，已核）**：docs/contracts/ 根区 JSON 由「内联」改为**保留**——清点证伪了「B 类 4 份 validator」前提：architecture 预算、file-read、export-artifacts、paper-sizes 等被生产代码（engine 模型、Rust pdf.rs/image_encode.rs/io.rs）按编译/构建期消费，且 check-contracts.ts:29 自记批次 C 边界「配置与矩阵留在 docs/contracts/」。它们是数据矩阵非设计叙述；内联需动生产面、零收益高风险。22 份设计类骨架 JSON 全删（正文已入册），与用户终态一致。
- **check-contracts.ts 改读册表**：新增 tableRequirements 解析（编号必须在第一格 + 恰好三格 + 路径须 exists 可解析 + 族白名单 20 族 + 「契约门：不纳」豁免标记）；docs/design/contracts/ 从扫描集移除；§16.11 验收清单加豁免标记（其引用列是带行号证据非强制点）。补 5 个门测试（tests/unit/check-contracts.test.ts）——其中一个用例抓出并修正了 cells.length 语义 bug。
- **消费者改造**：3 处运行时 import 内联（selection-payload.test / write-back-status.test / toolbar-insertions.spec，保留 contract 变量名测试体零改动）；access.rs 两个 include_str 对账测试期望值内联（include_str 归零）；25 处注释级出处改指册表；两册与 html-capabilities 的「骨架仍供门禁」口径句更新为删除态。
- **契约区归位**：spacing / runtime-config / m0-contract / export-filename 四份单页 git mv 至 docs/contracts/，入链 12+5 处改指（含 workbench-padding.spec、ipc.rs）；docs/README 的 16 行死 JSON 链改指册表。
- **验证**：check:contracts 绿（册表为唯一设计契约事实源）；gate-parity 绿（6 lane）；Rust 对账测试 4 passed；死链仅剩已知伪报。
